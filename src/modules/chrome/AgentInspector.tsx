/** AgentInspector — right-side drawer opened by selecting an agent.
 * Personality, live stats, per-round harvest mini-bars, memories. */

import { useState } from 'react';
import type { CSSProperties } from 'react';
import { useVizStore, useCurrentFrame } from '../../state/store';
import type { AgentInfo, ParsedSimulation, RawMemory, TurnFrame } from '../../data/types';
import { formatFish } from './chromeShared';
import { IconClose, IconCrown, IconEmpty } from './icons';
import './hud.css';

export function AgentInspector() {
  const sim = useVizStore((s) => s.sim);
  const selectedId = useVizStore((s) => s.selectedAgentId);
  const frame = useCurrentFrame();
  if (!sim || !selectedId || !frame) return null;
  const agent = sim.agentsById[selectedId];
  if (!agent) return null;
  return <InspectorPanel key={agent.id} sim={sim} agent={agent} frame={frame} />;
}

function InspectorPanel({
  sim,
  agent,
  frame,
}: {
  sim: ParsedSimulation;
  agent: AgentInfo;
  frame: TurnFrame;
}) {
  const close = () => useVizStore.getState().selectAgent(null);

  const fish = frame.resources[agent.id] ?? 0;
  const isLeader = frame.leaderId === agent.id;

  const harvests = sim.rounds.map((r) => ({
    round: r.round,
    res: r.summary?.agent_results?.[agent.id] ?? null,
  }));
  const hasHarvestData = harvests.some((h) => h.res !== null);
  const maxHarvest = Math.max(1, ...harvests.map((h) => h.res?.harvested ?? 0));

  const summaryViolations = harvests.filter((h) => h.res?.violated).length;
  const frameViolations = sim.frames.filter((f) => f.agentId === agent.id && f.violation).length;
  const violations = hasHarvestData ? summaryViolations : frameViolations;

  const electionsWon = sim.elections.filter((e) => e.winner === agent.id).length;
  const memories: RawMemory[] = sim.raw.agent_memories?.[agent.id] ?? [];

  return (
    <>
      <div className="ch-insp-scrim" onClick={close} />
      <aside
        className="ch-insp"
        style={{ '--ch-agent': agent.color, '--ch-agent-glow': agent.glow } as CSSProperties}
        role="dialog"
        aria-label={`${agent.name} inspector`}
      >
        <header className="ch-insp-head">
          <span className="ch-insp-dot" />
          <h2 className="ch-insp-name">{agent.name}</h2>
          {isLeader && (
            <span className="ch-insp-leader" title="Current leader">
              <IconCrown size={10} />
              Leader
            </span>
          )}
          <button className="btn icon ch-insp-close" onClick={close} title="Close (click out)">
            <IconClose size={14} />
          </button>
        </header>

        <div className="ch-insp-body">
          <section className="ch-insp-section">
            <span className="overline">Personality</span>
            {agent.personality ? (
              <p className="ch-insp-personality">{agent.personality}</p>
            ) : (
              <EmptyNote text="No personality on record." />
            )}
          </section>

          <section className="ch-insp-section">
            <span className="overline">Standing</span>
            <div className="ch-insp-stats">
              <div className="ch-insp-stat">
                <span className="ch-insp-stat-num">{formatFish(fish)}</span>
                <span className="ch-insp-stat-label">Fish now</span>
              </div>
              <div className={`ch-insp-stat ${violations > 0 ? 'is-bad' : ''}`}>
                <span className="ch-insp-stat-num">{violations}</span>
                <span className="ch-insp-stat-label">Violations</span>
              </div>
              <div className="ch-insp-stat">
                <span className="ch-insp-stat-num">{electionsWon}</span>
                <span className="ch-insp-stat-label">Elections won</span>
              </div>
            </div>
          </section>

          <section className="ch-insp-section">
            <span className="overline">Harvest by round</span>
            {hasHarvestData ? (
              <div className="ch-insp-bars">
                {harvests.map((h) => (
                  <div
                    key={h.round}
                    className="ch-insp-bar-col"
                    title={
                      h.res
                        ? `Round ${h.round} — harvested ${formatFish(h.res.harvested)}${
                            h.res.violated ? ' · violated the limit' : ''
                          }${h.res.penalty ? ` · penalty ${formatFish(h.res.penalty)}` : ''}`
                        : `Round ${h.round} — no result`
                    }
                  >
                    <div className="ch-insp-bar-slot">
                      {h.res ? (
                        <div
                          className={`ch-insp-bar ${h.res.violated ? 'is-violated' : ''}`}
                          style={{
                            height: `${Math.max((h.res.harvested / maxHarvest) * 100, 3)}%`,
                          }}
                        />
                      ) : (
                        <div className="ch-insp-bar is-missing" />
                      )}
                    </div>
                    <span className="ch-insp-bar-val">
                      {h.res ? formatFish(h.res.harvested) : '—'}
                    </span>
                    <span className="ch-insp-bar-label">R{h.round}</span>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyNote text="No round results yet." />
            )}
          </section>

          <section className="ch-insp-section">
            <span className="overline">Memories</span>
            {memories.length > 0 ? (
              <div className="ch-insp-mems">
                {memories.map((m, i) => (
                  <MemoryItem key={i} memory={m} />
                ))}
              </div>
            ) : (
              <EmptyNote text="No memories recorded." />
            )}
          </section>
        </div>
      </aside>
    </>
  );
}

function MemoryItem({ memory }: { memory: RawMemory }) {
  const [expanded, setExpanded] = useState(false);
  const long = memory.content.length > 180;
  return (
    <div className="ch-insp-mem">
      <div className="ch-insp-mem-head">
        <span className="ch-insp-mem-type">{memory.type.replace(/_/g, ' ')}</span>
        <span className="ch-insp-mem-turn">turn {memory.turn}</span>
      </div>
      <p className={`ch-insp-mem-body ${long && !expanded ? 'is-clamped' : ''}`}>
        {memory.content}
      </p>
      {long && (
        <button className="ch-insp-mem-more" onClick={() => setExpanded(!expanded)}>
          {expanded ? 'Show less' : 'Show more'}
        </button>
      )}
    </div>
  );
}

function EmptyNote({ text }: { text: string }) {
  return (
    <div className="ch-insp-empty">
      <IconEmpty size={14} />
      <span>{text}</span>
    </div>
  );
}
