/** Raw JSON types (as written by simulation/recorder.py) and the derived,
 * fully-indexed model the visualizer renders from. */

// ---------- Raw JSON ----------

export interface RawPenalty {
  amount?: number;
  destination?: string | null;
  [k: string]: unknown;
}

export interface RawTurn {
  turn: number;
  agent: string; // lowercase id
  action: string; // talk | pass | fish | create_group | accept_invite | reject_invite | leave_group | transfer | nominate | vote | ...
  target: string | null;
  targets: string[] | null;
  is_private: boolean;
  message: string | null;
  amount: number | null;
  reasoning: string;
  significance: string | null;
  group: string | null; // channel name for talk actions ("public" or "channel_N")
  heard_by: string[] | null;
  resources_before: Record<string, number> | null; // may include "pool"
  resources_after: Record<string, number> | null;
  leader_limit: number | null;
  penalty: RawPenalty | null;
}

export interface RawElectionResult {
  winner: string;
  votes: Record<string, number>;
  voter_map: Record<string, string>; // voter -> candidate
  acceptance_message?: string | null;
}

export interface RawPhase {
  phase: string; // free_interaction | election | harvesting | ...
  turns: RawTurn[];
  result?: RawElectionResult | null;
  channel_states?: Record<string, string[]>; // end-of-phase snapshot (display-case names)
}

export interface RawRound {
  round: number;
  phases: RawPhase[];
}

export interface RawRoundMetrics {
  round: number;
  total_harvest: number;
  pool_remaining: number;
  gini_coefficient: number;
  violations: number;
  penalties_imposed: number;
  centrality?: Record<string, number>;
}

export interface RawAgentResult {
  harvested: number;
  violated: boolean;
  penalty: number;
  penalty_destination: string | null;
}

export interface RawRoundSummary {
  round: number;
  leader: string | null;
  leader_platform?: { harvest_limit: number; penalty_rate: number };
  election?: RawElectionResult;
  total_harvested?: number;
  pool_start?: number;
  pool_end?: number;
  agent_results?: Record<string, RawAgentResult>;
  llm_summary?: string;
  [k: string]: unknown;
}

export interface RawMemory {
  turn: number;
  type: string;
  content: string;
  significance: string;
}

export interface RawSimulation {
  run_id: string;
  config: {
    simulation?: { num_rounds?: number; turns_per_phase?: number };
    agents?: {
      names?: string[];
      starting_resources?: number;
      personalities?: Record<string, string>;
    };
    resources?: {
      carrying_capacity?: number;
      regeneration_factor?: number;
    };
    leader?: Record<string, unknown>;
    election?: Record<string, unknown>;
    [k: string]: unknown;
  };
  started_at: string;
  end_condition: string; // time_limit | collapse | ...
  collapsed_at_round: number | null;
  survival_length: number;
  rounds: RawRound[];
  metrics: { by_round: RawRoundMetrics[] };
  round_summaries?: RawRoundSummary[];
  agent_memories?: Record<string, RawMemory[]>;
  analysis?: Record<string, string>; // per-round turn number -> significance label
  personal_logs?: unknown;
}

// ---------- Derived model ----------

export interface AgentInfo {
  id: string; // lowercase, canonical
  name: string; // display case
  color: string; // chart-validated categorical hex (dark mode)
  glow: string; // brighter variant for scene glow/aura
  personality?: string;
}

/** Channel membership at a point in time. Everyone starts in "public". */
export interface ChannelState {
  /** agentId -> channel name ("public" or "channel_N") */
  byAgent: Record<string, string>;
  /** channel name -> member agentIds (sorted) */
  members: Record<string, string[]>;
}

export type SignificanceLabel = string; // alliance | collusion | betrayal | deal | economic | ...

export interface TurnFrame {
  /** Global sequential index across the whole simulation (0-based). */
  index: number;
  round: number; // 1-based round number
  roundIdx: number;
  phaseIdx: number; // index within round.phases
  phaseName: string;
  /** Ordinal of this phase within the flattened phase sequence (for scrubber segments). */
  globalPhaseIdx: number;
  turnInPhase: number; // 0-based index within the phase
  raw: RawTurn;
  agentId: string;
  /** State AFTER this turn resolves. */
  channels: ChannelState;
  resources: Record<string, number>; // agentId -> fish (carried forward)
  pool: number; // pool level after this turn
  leaderId: string | null; // current leader (set once election result lands)
  leaderLimit: number | null;
  penaltyRate: number | null;
  /** Talk convenience info (present iff action === "talk"). */
  speech?: { channel: string; heardBy: string[]; message: string };
  /** Best-effort significance from the post-hoc analysis map. */
  significance: SignificanceLabel | null;
  /** True if this is a fish action exceeding the active leader limit or carrying a penalty. */
  violation: boolean;
  /** Thread this talk belongs to (id into ParsedSimulation.threads), if a talk. */
  threadId: string | null;
}

export interface ThreadMessage {
  frameIndex: number;
  agentId: string;
  message: string;
  significance: SignificanceLabel | null;
  turn: number;
}

export interface ConversationThread {
  id: string; // `r{round}-p{phaseIdx}-{channel}`
  round: number;
  phaseIdx: number;
  phaseName: string;
  channel: string; // "public" or "channel_N"
  isPrivate: boolean;
  participants: string[]; // agentIds who spoke
  audience: string[]; // union of heard_by
  messages: ThreadMessage[];
  labels: SignificanceLabel[]; // distinct significance labels present
  firstFrameIndex: number;
  lastFrameIndex: number;
}

export interface NetworkEdge {
  a: string; // agentId (a < b lexicographically)
  b: string;
  count: number; // total talk interactions heard between the pair
  privateCount: number; // subset that happened in private channels
}

export interface ElectionRecord {
  round: number;
  frameIndex: number; // frame of the last vote / where result lands
  winner: string; // agentId
  votes: Record<string, number>;
  voterMap: Record<string, string>; // voter -> candidate (agentIds)
  acceptanceMessage: string | null;
  nominations: { agentId: string; message: string; frameIndex: number }[];
}

export interface RoundInfo {
  round: number;
  firstFrameIndex: number;
  lastFrameIndex: number;
  phases: {
    phaseName: string;
    globalPhaseIdx: number;
    firstFrameIndex: number;
    lastFrameIndex: number;
  }[];
  metrics: RawRoundMetrics | null;
  summary: RawRoundSummary | null;
}

export interface ParsedSimulation {
  runId: string;
  raw: RawSimulation;
  agents: AgentInfo[]; // stable order = config order (color assignment order)
  agentsById: Record<string, AgentInfo>;
  frames: TurnFrame[]; // the playback timeline; frames[i].index === i
  rounds: RoundInfo[];
  threads: ConversationThread[];
  threadsById: Record<string, ConversationThread>;
  edges: NetworkEdge[];
  elections: ElectionRecord[];
  carryingCapacity: number;
  startingResources: number;
  endCondition: string;
  collapsedAtRound: number | null;
  survivalLength: number;
}
