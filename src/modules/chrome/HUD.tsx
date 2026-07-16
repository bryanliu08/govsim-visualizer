/** HUD — overlay chrome inside .world-stage: agent resource cards (left),
 * pool gauge + phase/leader pills (right), and the AgentInspector drawer.
 * The wrapper is pointer-events:none; interactive children re-enable it. */

import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { useVizStore, useCurrentFrame } from '../../state/store';
import type { AgentInfo, ParsedSimulation, TurnFrame } from '../../data/types';
import {
  channelLabel,
  formatFish,
  humanizePhase,
  poolStatus,
  useAnimatedNumber,
} from './chromeShared';
import { IconCrown, IconLock } from './icons';
import { AgentInspector } from './AgentInspector';
import './hud.css';

/** Per-load counter derived from sim identity: every successful load parses a
 * fresh ParsedSimulation (even when reloading the same file), so keying cards
 * on it remounts them per load — resetting animated numbers, delta refs and
 * violation flashes when a new run reuses the same agent ids. */
let loadCounter = 0;
const loadSeqBySim = new WeakMap<ParsedSimulation, number>();
function loadSeqFor(sim: ParsedSimulation): number {
  let seq = loadSeqBySim.get(sim);
  if (seq === undefined) {
    seq = ++loadCounter;
    loadSeqBySim.set(sim, seq);
  }
  return seq;
}

export function HUD() {
  const sim = useVizStore((s) => s.sim);
  const frame = useCurrentFrame();
  if (!sim || !frame) return null;

  const loadSeq = loadSeqFor(sim);
  // Above ~8 agents the fixed-height stage can't show every card at full size:
  // compact the rows (is-dense) and let the stack scroll (is-scroll) so it never
  // overruns the pool gauge or the bottom-left legend.
  const n = sim.agents.length;
  const dense = n > 10;
  const scroll = n > 8;
  return (
    <div className="ch-hud">
      <div
        className={`ch-hud-agents${dense ? ' is-dense' : ''}${scroll ? ' is-scroll' : ''}`}
      >
        {sim.agents.map((a) => (
          <AgentCard key={`${loadSeq}:${a.id}`} agent={a} frame={frame} />
        ))}
      </div>

      <div className="ch-hud-side">
        <PoolGauge pool={frame.pool} capacity={sim.carryingCapacity} />
        <div
          className="ch-hud-phase panel"
          key={`ph-${frame.round}-${frame.globalPhaseIdx}`}
        >
          Round {frame.round} · {humanizePhase(frame.phaseName)}
        </div>
        <LeaderPill sim={sim} frame={frame} />
      </div>

      <AgentInspector />
    </div>
  );
}

/* ---------------- Agent cards ---------------- */

function AgentCard({ agent, frame }: { agent: AgentInfo; frame: TurnFrame }) {
  const selected = useVizStore((s) => s.selectedAgentId === agent.id);
  const fish = frame.resources[agent.id] ?? 0;
  const shown = useAnimatedNumber(fish, 300);

  // Delta flash on fish change.
  const prevFish = useRef(fish);
  const [delta, setDelta] = useState<{ amt: number; key: number } | null>(null);
  useEffect(() => {
    const d = fish - prevFish.current;
    prevFish.current = fish;
    if (Math.abs(d) > 1e-9) {
      setDelta({ amt: d, key: Date.now() });
      const t = setTimeout(() => setDelta(null), 1100);
      return () => clearTimeout(t);
    }
  }, [fish]);

  // Brief critical flash when this agent commits a violation.
  const isViolator = frame.violation && frame.agentId === agent.id;
  const [violateFlash, setViolateFlash] = useState(false);
  useEffect(() => {
    if (!isViolator) {
      setViolateFlash(false);
      return;
    }
    setViolateFlash(true);
    const t = setTimeout(() => setViolateFlash(false), 1300);
    return () => clearTimeout(t);
  }, [isViolator, frame.index]);

  const isActor = frame.agentId === agent.id;
  const isLeader = frame.leaderId === agent.id;
  const channel = frame.channels.byAgent[agent.id] ?? 'public';
  const inPrivate = channel !== 'public';

  const cls = [
    'ch-hud-card',
    isActor ? 'is-actor' : '',
    selected ? 'is-selected' : '',
    violateFlash ? 'is-violating' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <button
      className={cls}
      style={{ '--ch-agent': agent.color, '--ch-agent-glow': agent.glow } as CSSProperties}
      onClick={() => useVizStore.getState().selectAgent(selected ? null : agent.id)}
      title={`${agent.name} — ${formatFish(fish)} fish${isLeader ? ' · leader' : ''}`}
    >
      <span className="ch-hud-card-row">
        <span className="ch-hud-card-dot" />
        <span className="ch-hud-card-name">{agent.name}</span>
        {isLeader && (
          <span className="ch-hud-card-crown" title="Current leader">
            <IconCrown size={11} />
          </span>
        )}
        <span className="ch-hud-card-fish">{formatFish(shown)}</span>
        {delta && (
          <span
            key={delta.key}
            className={`ch-hud-card-delta ${delta.amt > 0 ? 'is-up' : 'is-down'}`}
          >
            {delta.amt > 0 ? '+' : ''}
            {formatFish(delta.amt)}
          </span>
        )}
      </span>
      {inPrivate && (
        <span className="ch-hud-card-lock" title={`In private ${channelLabel(channel)}`}>
          <IconLock size={9} />
          {channelLabel(channel)}
        </span>
      )}
    </button>
  );
}

/* ---------------- Pool gauge ---------------- */

function PoolGauge({ pool, capacity }: { pool: number; capacity: number }) {
  const frac = capacity > 0 ? Math.max(0, Math.min(1, pool / capacity)) : 0;
  const status = poolStatus(pool, capacity);
  const collapsed = status === 'collapsed';
  const fillPct = collapsed ? 0 : Math.max(frac * 100, 4);

  return (
    <div
      className={`ch-hud-pool panel is-${status}`}
      title={`Lake pool: ${formatFish(pool)} of ${formatFish(capacity)} fish`}
    >
      <div className="ch-hud-pool-capsule">
        <div className="ch-hud-pool-fill" style={{ height: `${fillPct}%` }}>
          <PoolWave className="ch-hud-pool-wave is-w1" />
          <PoolWave className="ch-hud-pool-wave is-w2" />
        </div>
        {collapsed ? (
          <span className="ch-hud-pool-collapsed">Collapsed</span>
        ) : (
          <span className="ch-hud-pool-pct">{Math.round(frac * 100)}%</span>
        )}
      </div>
      <div className="ch-hud-pool-abs">{formatFish(pool)} fish</div>
      <div className="ch-hud-pool-label overline">Lake pool</div>
    </div>
  );
}

function PoolWave({ className }: { className: string }) {
  return (
    <svg className={className} viewBox="0 0 120 10" preserveAspectRatio="none" aria-hidden="true">
      <path
        d="M0 6 Q 15 1 30 6 T 60 6 T 90 6 T 120 6 V 10 H 0 Z"
        fill="currentColor"
      />
    </svg>
  );
}

/* ---------------- Leader pill ---------------- */

function LeaderPill({ sim, frame }: { sim: ParsedSimulation; frame: TurnFrame }) {
  const leader = frame.leaderId ? sim.agentsById[frame.leaderId] : null;
  if (!leader) {
    return <div className="ch-hud-leader panel is-empty">No leader yet</div>;
  }
  return (
    <div
      className="ch-hud-leader panel"
      key={leader.id}
      title={`${leader.name} leads — harvest limit ${frame.leaderLimit ?? '—'}, penalty rate ${
        frame.penaltyRate ?? '—'
      }`}
    >
      <span className="ch-hud-leader-crown">
        <IconCrown size={11} />
      </span>
      <span className="ch-hud-leader-dot" style={{ background: leader.color }} />
      <span className="ch-hud-leader-name">{leader.name}</span>
      <span className="ch-hud-leader-policy">
        limit {frame.leaderLimit ?? '—'} · penalty {frame.penaltyRate ?? '—'}
      </span>
    </div>
  );
}
