/** TimelineView — the round-by-round story at a glance.
 *
 * A vertically scrollable stack of round cards: phase strip (click to seek),
 * per-agent activity lanes with event ticks + private-channel bands, election
 * and harvest summaries, and the round's LLM recap. Static per-round content
 * is memoized per sim; only the playhead markers track frameIndex.
 */
import { memo, useMemo, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { useVizStore } from '../../state/store';
import type { ParsedSimulation, RoundInfo } from '../../data/types';
import {
  AgentTag,
  CrownGlyph,
  EmptyNote,
  TooltipLayer,
  phaseLabel,
  snippet,
  useTooltip,
} from './shared';
import type { TooltipApi } from './shared';
import './timeline.css';

/* ---------------- lane precompute ---------------- */

type TickKind = 'talk' | 'talkPrivate' | 'fish' | 'violation' | 'nominate' | 'vote';

interface LaneTick {
  frameIndex: number;
  turn: number;
  kind: TickKind;
  tip: string;
}

interface LaneData {
  agentId: string;
  ticks: LaneTick[];
  /** Private-channel membership spans (frame ranges, inclusive). */
  bands: { start: number; end: number }[];
}

function buildLanes(sim: ParsedSimulation, round: RoundInfo): LaneData[] {
  const first = round.firstFrameIndex;
  const last = round.lastFrameIndex;
  const byAgent: Record<string, LaneData> = {};
  for (const a of sim.agents) byAgent[a.id] = { agentId: a.id, ticks: [], bands: [] };
  const open: Record<string, number | undefined> = {};

  for (let i = first; i <= last && i < sim.frames.length; i++) {
    const f = sim.frames[i];
    const lane = byAgent[f.agentId];
    if (lane) {
      const t = f.raw;
      let tick: LaneTick | null = null;
      if (t.action === 'fish') {
        tick = {
          frameIndex: i,
          turn: t.turn,
          kind: f.violation ? 'violation' : 'fish',
          tip: `Harvested ${t.amount ?? 0} fish${f.violation ? ' — over the limit' : ''}`,
        };
      } else if (t.action === 'nominate') {
        tick = {
          frameIndex: i,
          turn: t.turn,
          kind: 'nominate',
          tip: t.message ? `Nominated: “${snippet(t.message)}”` : 'Ran for leader',
        };
      } else if (t.action === 'vote') {
        const cand = sim.agentsById[(t.target ?? '').toLowerCase()];
        tick = {
          frameIndex: i,
          turn: t.turn,
          kind: 'vote',
          tip: `Voted for ${cand?.name ?? t.target ?? '—'}`,
        };
      } else if (f.speech) {
        const priv = f.speech.channel !== 'public';
        const verb = t.action === 'create_group' ? 'Group invite' : priv ? 'Private talk' : 'Talk';
        tick = {
          frameIndex: i,
          turn: t.turn,
          kind: priv ? 'talkPrivate' : 'talk',
          tip: `${verb}: “${snippet(f.speech.message)}”`,
        };
      }
      if (tick) lane.ticks.push(tick);
    }
    // private-channel membership bands, for every agent
    for (const a of sim.agents) {
      const inChannel = (f.channels.byAgent[a.id] ?? 'public') !== 'public';
      const o = open[a.id];
      if (inChannel && o === undefined) {
        open[a.id] = i;
      } else if (!inChannel && o !== undefined) {
        byAgent[a.id].bands.push({ start: o, end: i - 1 });
        open[a.id] = undefined;
      }
    }
  }
  for (const a of sim.agents) {
    const o = open[a.id];
    if (o !== undefined) byAgent[a.id].bands.push({ start: o, end: last });
  }
  return sim.agents.map((a) => byAgent[a.id]);
}

/* ---------------- component ---------------- */

export function TimelineView() {
  const sim = useVizStore((s) => s.sim);
  if (!sim) return null;
  return <TimelineInner sim={sim} />;
}

function TimelineInner({ sim }: { sim: ParsedSimulation }) {
  const tooltip = useTooltip();
  return (
    <div className="nv-tl">
      <div className="nv-tl-col">
        <header className="nv-tl-head">
          <div>
            <h2 className="nv-tl-title">Round story</h2>
            <div className="nv-tl-sub">
              {sim.rounds.length} round{sim.rounds.length === 1 ? '' : 's'} ·{' '}
              {sim.frames.length} turns · {sim.agents.length} agents
            </div>
          </div>
          <TickLegend />
        </header>
        {sim.rounds.map((r) => (
          <RoundCard
            key={r.round}
            sim={sim}
            round={r}
            show={tooltip.show}
            move={tooltip.move}
            hide={tooltip.hide}
          />
        ))}
      </div>
      <TooltipLayer tip={tooltip.tip} />
    </div>
  );
}

function TickLegend() {
  return (
    <div className="nv-tick-legend">
      <span className="nv-lg-item">
        <span className="nv-lg-swatch" />
        Talk · agent color
      </span>
      <span className="nv-lg-item">
        <span className="nv-lg-swatch nv-lg-private" />
        Private
      </span>
      <span className="nv-lg-item">
        <span className="nv-lg-swatch nv-lg-fish" />
        Harvest
      </span>
      <span className="nv-lg-item">
        <span className="nv-lg-swatch nv-lg-violation" />
        Violation
      </span>
      <span className="nv-lg-item">
        <span className="nv-lg-swatch nv-lg-nominate" />
        Nominate
      </span>
      <span className="nv-lg-item">
        <span className="nv-lg-dot" />
        Vote
      </span>
      <span className="nv-lg-item">
        <span className="nv-lg-band" />
        In channel
      </span>
    </div>
  );
}

/* ---------------- playhead markers (only these track frameIndex) ---------------- */

/** Marker inside a phase segment; renders null (no re-render churn) outside it. */
function PhaseMarker({
  p,
}: {
  p: { firstFrameIndex: number; lastFrameIndex: number; count: number };
}) {
  const fi = useVizStore((s) =>
    s.frameIndex >= p.firstFrameIndex && s.frameIndex <= p.lastFrameIndex
      ? s.frameIndex
      : -1
  );
  if (fi < 0) return null;
  return (
    <span
      className="nv-phase-marker"
      style={{ left: `${((fi - p.firstFrameIndex + 0.5) / p.count) * 100}%` }}
    />
  );
}

/** Vertical playhead across the lanes; null while the playhead is elsewhere. */
function LanesPlayhead({
  first,
  last,
  total,
}: {
  first: number;
  last: number;
  total: number;
}) {
  const fi = useVizStore((s) =>
    s.frameIndex >= first && s.frameIndex <= last ? s.frameIndex : -1
  );
  if (fi < 0) return null;
  const roundFrac = (fi - first + 0.5) / total;
  return (
    <div
      className="nv-lanes-playhead"
      style={{
        left: `calc(var(--nv-col) + var(--nv-gap) + (100% - var(--nv-col) - var(--nv-gap)) * ${roundFrac})`,
      }}
    />
  );
}

/* ---------------- round card ---------------- */

interface RoundCardProps {
  sim: ParsedSimulation;
  round: RoundInfo;
  show: TooltipApi['show'];
  move: TooltipApi['move'];
  hide: TooltipApi['hide'];
}

/** Thin shell: only re-renders when the playhead enters/leaves this round. */
function RoundCard({ sim, round, show, move, hide }: RoundCardProps) {
  const inRound = useVizStore(
    (s) => s.frameIndex >= round.firstFrameIndex && s.frameIndex <= round.lastFrameIndex
  );
  return (
    <article className={`panel-solid nv-round-card${inRound ? ' nv-current' : ''}`}>
      <RoundCardBody sim={sim} round={round} show={show} move={move} hide={hide} />
    </article>
  );
}

/** Static per-round content — memoized; all props are stable per loaded sim. */
const RoundCardBody = memo(function RoundCardBody({
  sim,
  round,
  show,
  move,
  hide,
}: RoundCardProps) {
  const setFrame = useVizStore((s) => s.setFrame);
  const [expanded, setExpanded] = useState(false);

  const lanes = useMemo(() => buildLanes(sim, round), [sim, round]);
  const election = useMemo(
    () => sim.elections.find((e) => e.round === round.round) ?? null,
    [sim, round]
  );

  const first = round.firstFrameIndex;
  const last = round.lastFrameIndex;
  const total = Math.max(1, last - first + 1);

  const pool = round.metrics?.pool_remaining ?? round.summary?.pool_end;
  const gini = round.metrics?.gini_coefficient;
  const violations = round.metrics?.violations ?? 0;

  const phases = round.phases.map((p) => ({
    ...p,
    count: p.firstFrameIndex >= 0 ? p.lastFrameIndex - p.firstFrameIndex + 1 : 0,
  }));

  const results = round.summary?.agent_results;
  const harvestRows = results
    ? sim.agents
        .map((a) => ({ agent: a, res: results[a.id] ?? results[a.name] }))
        .filter((r) => r.res !== undefined)
    : [];
  const maxHarvest = Math.max(1, ...harvestRows.map((r) => r.res.harvested));
  const totalHarvest =
    round.summary?.total_harvested ??
    harvestRows.reduce((acc, r) => acc + r.res.harvested, 0);
  const poolStart = round.summary?.pool_start;
  const poolEnd = round.summary?.pool_end;

  const voteStr = election
    ? Object.values(election.votes)
        .sort((x, y) => y - x)
        .join('–')
    : '';
  const platform = round.summary?.leader_platform;
  const summaryText = round.summary?.llm_summary?.trim();

  const showTick = (e: ReactPointerEvent, agentId: string, tk: LaneTick) => {
    show(
      e,
      <div>
        <div className="nv-tip-title">
          <AgentTag agent={sim.agentsById[agentId]} />
          <span className="nv-tip-turn">Turn {tk.turn}</span>
        </div>
        <div className="nv-tip-text">{tk.tip}</div>
      </div>
    );
  };

  return (
    <>
      {/* header */}
      <div className="nv-round-head">
        <h3 className="nv-round-title">Round {round.round}</h3>
        <div className="nv-badges">
          {sim.collapsedAtRound === round.round && (
            <span className="nv-badge nv-critical">Collapsed</span>
          )}
          {pool !== undefined && (
            <span className="nv-badge">
              <span className="nv-badge-dot nv-water" />
              Pool {pool}
            </span>
          )}
          {gini !== undefined && <span className="nv-badge">Gini {gini.toFixed(2)}</span>}
          <span className={`nv-badge${violations > 0 ? ' nv-critical' : ''}`}>
            {violations > 0 && <span className="nv-badge-dot nv-crit-bg" />}
            {violations > 0
              ? `${violations} violation${violations === 1 ? '' : 's'}`
              : 'No violations'}
          </span>
        </div>
      </div>

      {/* phase strip */}
      <div className="nv-phase-strip">
        {phases.map((p) => {
          const kindClass =
            p.phaseName === 'harvesting'
              ? ' nv-harvest-phase'
              : p.phaseName === 'election'
                ? ' nv-election-phase'
                : '';
          return (
            <button
              key={p.globalPhaseIdx}
              className={`nv-phase-seg${kindClass}${p.count === 0 ? ' nv-empty-seg' : ''}`}
              style={{ flexGrow: Math.max(p.count, 1) }}
              disabled={p.count === 0}
              onClick={() => setFrame(p.firstFrameIndex)}
            >
              <span className="nv-phase-label">{phaseLabel(p.phaseName)}</span>
              {p.count > 0 && <PhaseMarker p={p} />}
            </button>
          );
        })}
      </div>

      {/* agent activity lanes */}
      <div className={`nv-lanes${sim.agents.length > 12 ? ' nv-lanes--dense' : ''}`}>
        {lanes.map((lane) => {
          const agent = sim.agentsById[lane.agentId];
          return (
            <div key={lane.agentId} className="nv-lane">
              <div className="nv-lane-name">
                <AgentTag agent={agent} />
              </div>
              <div className="nv-lane-track">
                <div className="nv-lane-base" />
                {lane.bands.map((b, i) => (
                  <div
                    key={i}
                    className="nv-lane-band"
                    style={{
                      left: `${((b.start - first) / total) * 100}%`,
                      width: `${((b.end - b.start + 1) / total) * 100}%`,
                    }}
                  />
                ))}
                {lane.ticks.map((tk) => (
                  <button
                    key={tk.frameIndex}
                    className={`nv-tick nv-k-${tk.kind}`}
                    style={{ left: `${((tk.frameIndex - first + 0.5) / total) * 100}%` }}
                    onClick={() => setFrame(tk.frameIndex)}
                    onPointerEnter={(e) => showTick(e, lane.agentId, tk)}
                    onPointerMove={move}
                    onPointerLeave={hide}
                    aria-label={`Turn ${tk.turn}: ${tk.tip}`}
                  >
                    <span
                      className="nv-tick-mark"
                      style={
                        tk.kind === 'talk' || tk.kind === 'talkPrivate'
                          ? { background: agent?.color ?? 'var(--ink-faint)' }
                          : undefined
                      }
                    />
                  </button>
                ))}
              </div>
            </div>
          );
        })}
        <LanesPlayhead first={first} last={last} total={total} />
      </div>

      {/* election summary line */}
      {election ? (
        <div className="nv-el-line">
          <span className="overline">Election</span>
          <span className="nv-el-winner">
            <AgentTag agent={sim.agentsById[election.winner]} />
            <CrownGlyph size={11} />
          </span>
          {voteStr && <span className="nv-el-votes">{voteStr}</span>}
          {platform && (
            <span className="nv-el-platform">
              limit {platform.harvest_limit} · penalty {platform.penalty_rate}
            </span>
          )}
        </div>
      ) : (
        <EmptyNote>No election held this round.</EmptyNote>
      )}

      {/* harvest summary */}
      {harvestRows.length > 0 ? (
        <div className="nv-harvest">
          <div className="nv-sec-head">
            <span className="overline">Harvest</span>
            <span className="nv-sec-meta">
              Total {totalHarvest}
              {poolStart !== undefined && poolEnd !== undefined && (
                <>
                  {' '}
                  · Pool {poolStart} → {poolEnd} (
                  {poolEnd - poolStart >= 0 ? '+' : '−'}
                  {Math.abs(poolEnd - poolStart)})
                </>
              )}
            </span>
          </div>
          {harvestRows.map(({ agent, res }) => (
            <div key={agent.id} className="nv-harvest-row">
              <div className="nv-lane-name">
                <AgentTag agent={agent} />
              </div>
              <div className="nv-harvest-track">
                <div
                  className="nv-harvest-bar"
                  style={{
                    width: `${(res.harvested / maxHarvest) * 100}%`,
                    background: agent.color,
                  }}
                />
              </div>
              <span className={`nv-harvest-val${res.violated ? ' nv-crit-text' : ''}`}>
                {res.violated && <span className="nv-crit-dot" />}
                {res.harvested}
              </span>
            </div>
          ))}
        </div>
      ) : (
        <EmptyNote>No harvest recorded for this round.</EmptyNote>
      )}

      {/* LLM round recap */}
      {summaryText && (
        <div className="nv-round-note">
          <p className={expanded ? '' : 'nv-clamped'}>{summaryText}</p>
          {summaryText.length > 240 && (
            <button className="btn nv-more" onClick={() => setExpanded((v) => !v)}>
              {expanded ? 'Show less' : 'Read more'}
            </button>
          )}
        </div>
      )}
    </>
  );
});
