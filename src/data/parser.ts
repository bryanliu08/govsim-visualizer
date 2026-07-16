/** Parses a raw simulation JSON into the fully-indexed ParsedSimulation model.
 *
 * Reconstruction rules (mirroring simulation/engine.py + channels.py):
 *  - Everyone starts in "public". Private channels dissolve at every phase
 *    boundary (the engine snapshots `channel_states` at phase end, then
 *    dissolves), so membership reconstruction is per-phase.
 *  - `create_group` creates `channel_{N}` (global monotonic counter, mirroring
 *    ChannelManager._next_channel_id); the creator enters it immediately and
 *    targets get a pending invite.
 *  - `accept_invite` moves the accepter from their current channel into their
 *    oldest pending invite's channel (FIFO, matching the engine's pending[0]
 *    auto-select) and cancels their own pending creation. `reject_invite`
 *    drops the oldest pending invite.
 *  - `leave_group` returns the agent to public. Channels left empty are dropped.
 *  - Abandoning a pending creation (via create_group, accept_invite, or
 *    leave_group) purges that channel's invites from all agents' queues.
 *  - Self-healing: a private talk's `group` + `heard_by` are authoritative for
 *    that channel's membership at that moment.
 */

import type {
  AgentInfo,
  ChannelState,
  ConversationThread,
  ElectionRecord,
  NetworkEdge,
  ParsedSimulation,
  RawRoundMetrics,
  RawRoundSummary,
  RawSimulation,
  RawTurn,
  RoundInfo,
  ThreadMessage,
  TurnFrame,
} from './types';
import { paletteSlot } from '../theme/agentPalette';

export class ParseError extends Error {}

const PUBLIC = 'public';

function titleCase(id: string): string {
  return id.charAt(0).toUpperCase() + id.slice(1);
}

function cloneChannelState(byAgent: Record<string, string>): ChannelState {
  const members: Record<string, string[]> = {};
  for (const [agent, ch] of Object.entries(byAgent)) {
    (members[ch] ??= []).push(agent);
  }
  for (const ch of Object.keys(members)) members[ch].sort();
  return { byAgent: { ...byAgent }, members };
}

function assertShape(raw: unknown): asserts raw is RawSimulation {
  if (typeof raw !== 'object' || raw === null) {
    throw new ParseError('File is not a JSON object.');
  }
  const r = raw as Record<string, unknown>;
  if (!Array.isArray(r.rounds)) {
    throw new ParseError(
      'Missing "rounds" array — this does not look like a GovSim output file.'
    );
  }
  if (typeof r.run_id !== 'string') {
    throw new ParseError('Missing "run_id" — this does not look like a GovSim output file.');
  }
  for (const round of r.rounds as unknown[]) {
    const rr = round as Record<string, unknown>;
    if (typeof rr !== 'object' || rr === null || !Array.isArray(rr.phases)) {
      throw new ParseError('Malformed round entry: missing "phases" array.');
    }
  }
}

export function parseSimulation(rawInput: unknown): ParsedSimulation {
  assertShape(rawInput);
  const raw = rawInput;

  // ---- Agents ----
  const configNames: string[] = raw.config?.agents?.names ?? [];
  const personalities = raw.config?.agents?.personalities ?? {};
  const idOrder: string[] = configNames.map((n) => n.toLowerCase());
  const displayById: Record<string, string> = {};
  configNames.forEach((n) => (displayById[n.toLowerCase()] = n));

  // Robustness: pick up agents that appear in events but not in config.
  for (const round of raw.rounds) {
    for (const phase of round.phases) {
      for (const t of phase.turns) {
        const id = (t.agent ?? '').toLowerCase();
        if (id && !displayById[id]) {
          displayById[id] = titleCase(id);
          idOrder.push(id);
        }
      }
    }
  }
  if (idOrder.length === 0) throw new ParseError('No agents found in file.');

  const agents: AgentInfo[] = idOrder.map((id, i) => ({
    id,
    name: displayById[id],
    ...paletteSlot(i),
    personality: personalities[displayById[id]] ?? personalities[id],
  }));
  const agentsById: Record<string, AgentInfo> = {};
  for (const a of agents) agentsById[a.id] = a;

  // ---- Initial state ----
  const startingResources = raw.config?.agents?.starting_resources ?? 0;
  const carryingCapacity = raw.config?.resources?.carrying_capacity ?? 100;
  const defaultLimit = (raw.config?.leader?.default_limit as number | undefined) ?? null;
  const defaultPenalty = (raw.config?.leader?.default_penalty_rate as number | undefined) ?? null;

  const resources: Record<string, number> = {};
  for (const a of agents) resources[a.id] = startingResources;
  let pool = carryingCapacity;

  let leaderId: string | null = null;
  let leaderLimit: number | null = defaultLimit;
  let penaltyRate: number | null = defaultPenalty;

  const summariesByRound = new Map<number, RawRoundSummary>();
  for (const s of raw.round_summaries ?? []) summariesByRound.set(s.round, s);
  const metricsByRound = new Map<number, RawRoundMetrics>();
  for (const m of raw.metrics?.by_round ?? []) metricsByRound.set(m.round, m);

  const analysis = raw.rounds.length === 1 ? (raw.analysis ?? {}) : {};

  // ---- Walk the event stream ----
  const frames: TurnFrame[] = [];
  const rounds: RoundInfo[] = [];
  const elections: ElectionRecord[] = [];
  const threadsById: Record<string, ConversationThread> = {};
  const edgeMap = new Map<string, NetworkEdge>();

  let channelCounter = 0; // mirrors ChannelManager._next_channel_id
  let globalPhaseIdx = 0;

  for (let roundIdx = 0; roundIdx < raw.rounds.length; roundIdx++) {
    const rawRound = raw.rounds[roundIdx];
    const roundNum = rawRound.round ?? roundIdx + 1;
    const roundInfo: RoundInfo = {
      round: roundNum,
      firstFrameIndex: frames.length,
      lastFrameIndex: -1,
      phases: [],
      metrics: metricsByRound.get(roundNum) ?? null,
      summary: summariesByRound.get(roundNum) ?? null,
    };

    for (let phaseIdx = 0; phaseIdx < rawRound.phases.length; phaseIdx++) {
      const rawPhase = rawRound.phases[phaseIdx];
      const phaseName = rawPhase.phase;

      // Phase boundary: all private channels dissolve.
      const byAgent: Record<string, string> = {};
      for (const a of agents) byAgent[a.id] = PUBLIC;
      const pendingInvites: Record<string, string[]> = {}; // agentId -> channel names (most recent last)
      const createdBy: Record<string, string> = {}; // creatorId -> channel they created this phase

      // Mirrors channels.py _cancel_pending_creator: when a pending creation is
      // abandoned, its outstanding invitations are cancelled for all agents.
      const purgeInvites = (ch: string) => {
        for (const q of Object.values(pendingInvites)) {
          const i = q.indexOf(ch);
          if (i !== -1) q.splice(i, 1);
        }
      };

      const phaseInfo = {
        phaseName,
        globalPhaseIdx,
        firstFrameIndex: rawPhase.turns.length > 0 ? frames.length : -1,
        lastFrameIndex: -1,
      };

      const nominations: ElectionRecord['nominations'] = [];

      for (let turnIdx = 0; turnIdx < rawPhase.turns.length; turnIdx++) {
        const t: RawTurn = rawPhase.turns[turnIdx];
        const agentId = (t.agent ?? '').toLowerCase();
        const action = t.action;

        // --- Channel bookkeeping ---
        const moveToPublicIfEmpty = (ch: string) => {
          if (ch !== PUBLIC && !Object.values(byAgent).includes(ch)) {
            // channel now empty; nothing else to clean (members map is derived)
          }
        };

        if (action === 'create_group') {
          const name = `channel_${channelCounter++}`;
          // Creating cancels the creator's previous pending creation (and its invites).
          if (createdBy[agentId]) purgeInvites(createdBy[agentId]);
          delete createdBy[agentId];
          const prev = byAgent[agentId];
          byAgent[agentId] = name;
          moveToPublicIfEmpty(prev);
          createdBy[agentId] = name;
          for (const target of t.targets ?? []) {
            const tid = target.toLowerCase();
            if (tid !== agentId && agentsById[tid]) {
              (pendingInvites[tid] ??= []).push(name);
            }
          }
        } else if (action === 'accept_invite') {
          const queue = pendingInvites[agentId] ?? [];
          const ch = queue.shift();
          if (ch) {
            const prev = byAgent[agentId];
            byAgent[agentId] = ch;
            // Accepting elsewhere cancels one's own pending creation (channels.py:198-199).
            if (createdBy[agentId] && createdBy[agentId] !== ch) purgeInvites(createdBy[agentId]);
            delete createdBy[agentId];
            moveToPublicIfEmpty(prev);
          }
        } else if (action === 'reject_invite') {
          (pendingInvites[agentId] ?? []).shift();
        } else if (action === 'leave_group') {
          byAgent[agentId] = PUBLIC;
          // A solo creator leaving drops their empty channel and its invites.
          if (createdBy[agentId]) {
            purgeInvites(createdBy[agentId]);
            delete createdBy[agentId];
          }
        } else if (action === 'talk' && t.group && t.group !== PUBLIC) {
          // Self-healing: private talk's heard_by is the channel's member set.
          byAgent[agentId] = t.group;
          for (const h of t.heard_by ?? []) {
            const hid = h.toLowerCase();
            if (agentsById[hid]) byAgent[hid] = t.group;
          }
        }

        // --- Resources ---
        if (t.resources_after) {
          for (const [k, v] of Object.entries(t.resources_after)) {
            if (k === 'pool') pool = v;
            else if (agentsById[k.toLowerCase()]) resources[k.toLowerCase()] = v;
          }
        }

        // Transfers: the recorder snapshots only the ACTING agent + pool, so the
        // recipient's credit never appears in resources_after. Derive the actually
        // transferred amount from the sender's before/after delta on this turn
        // (0 when the engine rejected the transfer, which is still recorded as "transfer").
        if (action === 'transfer' && t.target && t.resources_before && t.resources_after) {
          const tid = t.target.toLowerCase();
          if (tid !== agentId && agentsById[tid]) {
            const before = Object.entries(t.resources_before).find(
              ([k]) => k.toLowerCase() === agentId
            )?.[1];
            const after = Object.entries(t.resources_after).find(
              ([k]) => k.toLowerCase() === agentId
            )?.[1];
            if (before !== undefined && after !== undefined && before - after > 1e-9) {
              resources[tid] += before - after;
            }
          }
        }

        // --- Violation ---
        if (t.leader_limit !== null && t.leader_limit !== undefined) {
          leaderLimit = t.leader_limit; // authoritative on fish turns
        }
        const isFish = action === 'fish';
        const overLimit =
          isFish && leaderLimit !== null && t.amount !== null && t.amount > leaderLimit + 1e-9;
        const violation = Boolean(t.penalty) || overLimit;

        // --- Significance: analysis keys are round-local turn numbers
        // accumulated across rounds with last-write-wins by the engine
        // (engine.py _reset_round_state / _analysis_results.update), so in
        // multi-round runs a bare key cannot be attributed to a round; we
        // drop the map rather than mislabel (see `analysis` above). ---
        const significance =
          t.significance ?? (t.message ? (analysis[String(t.turn)] ?? null) : null);

        // --- Speech ---
        let speech: TurnFrame['speech'];
        if (t.message) {
          if (action === 'talk' || action === 'create_group') {
            speech = {
              channel: t.group ?? (t.is_private ? byAgent[agentId] : PUBLIC),
              heardBy: (t.heard_by ?? agents.map((a) => a.id)).map((h) => h.toLowerCase()),
              message: t.message,
            };
          } else if (action === 'nominate') {
            speech = { channel: PUBLIC, heardBy: agents.map((a) => a.id), message: t.message };
          }
        }

        const frame: TurnFrame = {
          index: frames.length,
          round: roundNum,
          roundIdx,
          phaseIdx,
          phaseName,
          globalPhaseIdx,
          turnInPhase: turnIdx,
          raw: t,
          agentId,
          channels: cloneChannelState(byAgent),
          resources: { ...resources },
          pool,
          leaderId,
          leaderLimit,
          penaltyRate,
          speech,
          significance,
          violation,
          threadId: null,
        };

        // --- Threads ---
        if (speech) {
          const threadId = `r${roundNum}-p${phaseIdx}-${speech.channel}`;
          let thread = threadsById[threadId];
          if (!thread) {
            thread = {
              id: threadId,
              round: roundNum,
              phaseIdx,
              phaseName,
              channel: speech.channel,
              isPrivate: speech.channel !== PUBLIC,
              participants: [],
              audience: [],
              messages: [],
              labels: [],
              firstFrameIndex: frame.index,
              lastFrameIndex: frame.index,
            };
            threadsById[threadId] = thread;
          }
          const msg: ThreadMessage = {
            frameIndex: frame.index,
            agentId,
            message: t.message!,
            significance,
            turn: t.turn,
          };
          thread.messages.push(msg);
          thread.lastFrameIndex = frame.index;
          if (!thread.participants.includes(agentId)) thread.participants.push(agentId);
          for (const h of speech.heardBy) {
            if (!thread.audience.includes(h)) thread.audience.push(h);
          }
          if (significance && !thread.labels.includes(significance)) {
            thread.labels.push(significance);
          }
          frame.threadId = threadId;

          // --- Network edges (speaker <-> each listener) ---
          for (const h of speech.heardBy) {
            if (h === agentId || !agentsById[h]) continue;
            const [a, b] = agentId < h ? [agentId, h] : [h, agentId];
            const key = `${a}|${b}`;
            let e = edgeMap.get(key);
            if (!e) {
              e = { a, b, count: 0, privateCount: 0 };
              edgeMap.set(key, e);
            }
            e.count++;
            if (speech.channel !== PUBLIC) e.privateCount++;
          }
        }

        if (action === 'nominate' && t.message) {
          nominations.push({ agentId, message: t.message, frameIndex: frame.index });
        }

        frames.push(frame);
        phaseInfo.lastFrameIndex = frame.index;
      }

      // --- Election result lands at the end of the phase ---
      if (phaseName === 'election' && rawPhase.result) {
        const res = rawPhase.result;
        leaderId = res.winner?.toLowerCase() ?? null;
        const platform = summariesByRound.get(roundNum)?.leader_platform;
        if (platform) {
          leaderLimit = platform.harvest_limit;
          penaltyRate = platform.penalty_rate;
        }
        elections.push({
          round: roundNum,
          frameIndex: phaseInfo.lastFrameIndex >= 0 ? phaseInfo.lastFrameIndex : frames.length - 1,
          winner: leaderId ?? '',
          votes: Object.fromEntries(
            Object.entries(res.votes ?? {}).map(([k, v]) => [k.toLowerCase(), v])
          ),
          voterMap: Object.fromEntries(
            Object.entries(res.voter_map ?? {}).map(([k, v]) => [
              k.toLowerCase(),
              (v as string).toLowerCase(),
            ])
          ),
          acceptanceMessage: res.acceptance_message ?? null,
          nominations,
        });
      }

      roundInfo.phases.push(phaseInfo);
      globalPhaseIdx++;
    }

    roundInfo.lastFrameIndex = frames.length - 1;
    rounds.push(roundInfo);

    // fish events during harvesting carry the enforced limit — prefer it if we
    // had no round summary to read the platform from.
    // (leaderLimit already updated above when summaries exist.)
  }

  if (frames.length === 0) throw new ParseError('Simulation contains no turns.');

  const threads = Object.values(threadsById).sort(
    (x, y) => x.firstFrameIndex - y.firstFrameIndex
  );
  const edges = [...edgeMap.values()].sort((x, y) => y.count - x.count);

  return {
    runId: raw.run_id,
    raw,
    agents,
    agentsById,
    frames,
    rounds,
    threads,
    threadsById,
    edges,
    elections,
    carryingCapacity,
    startingResources,
    endCondition: raw.end_condition ?? 'unknown',
    collapsedAtRound: raw.collapsed_at_round ?? null,
    survivalLength: raw.survival_length ?? 0,
  };
}
