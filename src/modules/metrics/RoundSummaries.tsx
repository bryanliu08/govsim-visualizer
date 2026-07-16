import { memo, useLayoutEffect, useRef, useState } from 'react';
import type { ParsedSimulation, RoundInfo } from '../../data/types';
import type { MetricsDerived } from './derive';
import { fmtInt, fmtNum } from './chartMath';

/** Per-round summary cards: leader, platform, pool delta, per-agent harvest
 * mini-bars (violations flagged), and the LLM narrative (clamped, expandable). */
export const RoundSummaries = memo(function RoundSummaries({
  sim,
  derived,
}: {
  sim: ParsedSimulation;
  derived: MetricsDerived;
}) {
  // One shared scale across all rounds so cards compare against each other.
  const maxHarvest = Math.max(
    1,
    ...derived.harvestByRound.flatMap((h) => Object.values(h.byAgent))
  );

  return (
    <section className="mv-section">
      <span className="overline mv-section-title">Round summaries</span>
      <div className="mv-rounds">
        {sim.rounds.map((r) => (
          <RoundCard key={r.round} sim={sim} derived={derived} round={r} maxHarvest={maxHarvest} />
        ))}
      </div>
    </section>
  );
});

function RoundCard({
  sim,
  derived,
  round: r,
  maxHarvest,
}: {
  sim: ParsedSimulation;
  derived: MetricsDerived;
  round: RoundInfo;
  maxHarvest: number;
}) {
  const s = r.summary;
  const leader = s?.leader ? sim.agentsById[s.leader.toLowerCase()] : undefined;
  const platform = s?.leader_platform;

  const lastIdx = Math.min(Math.max(r.lastFrameIndex, 0), sim.frames.length - 1);
  const poolStart =
    s?.pool_start ??
    (r.firstFrameIndex > 0 ? sim.frames[r.firstFrameIndex - 1].pool : sim.carryingCapacity);
  const poolEnd = s?.pool_end ?? sim.frames[lastIdx]?.pool ?? poolStart;
  const delta = poolEnd - poolStart;
  const deltaTone = delta < 0 ? 'down' : delta > 0 ? 'up' : 'flat';
  const deltaText = delta === 0 ? '±0' : `${delta > 0 ? '+' : '−'}${fmtInt(Math.abs(delta))}`;

  const harvest = derived.harvestByRound.find((h) => h.round === r.round);

  return (
    <article className="panel mv-round-card">
      <header className="mv-round-head">
        <span className="overline">Round {r.round}</span>
        {leader ? (
          <span className="mv-leader">
            <span className="overline mv-leader-lab">Leader</span>
            <span className="dot" style={{ background: leader.color }} />
            {leader.name}
          </span>
        ) : (
          <span className="mv-leader mv-leader--none">No leader elected</span>
        )}
      </header>

      <div className="mv-round-meta">
        <span className="mv-pool">
          {fmtInt(poolStart)}
          <span className="mv-pool-arrow" aria-hidden="true">
            &rarr;
          </span>
          {fmtInt(poolEnd)}
          <span className={`mv-pool-delta mv-pool-delta--${deltaTone}`}>{deltaText}</span>
        </span>
        {platform && (
          <span className="mv-plat">
            <span className="mv-static-chip">Limit {fmtNum(platform.harvest_limit)}</span>
            <span className="mv-static-chip">Penalty &times;{fmtNum(platform.penalty_rate)}</span>
          </span>
        )}
      </div>

      <div className="mv-minibars">
        {sim.agents.map((a) => {
          const value = harvest?.byAgent[a.id] ?? 0;
          const res = s?.agent_results?.[a.id];
          const violated = res?.violated ?? false;
          const penalty = res?.penalty ?? 0;
          return (
            <div key={a.id} className="mv-minibar-row">
              <span className="mv-minibar-name">
                <span className="dot" style={{ background: a.color }} />
                {a.name}
              </span>
              <span className="mv-minibar-track">
                {value > 0 && (
                  <span
                    className="mv-minibar-fill"
                    style={{
                      width: `${Math.min(100, (value / maxHarvest) * 100)}%`,
                      background: a.color,
                    }}
                  />
                )}
              </span>
              <span className="mv-minibar-val">
                {fmtInt(value)}
                {violated && (
                  <span className="mv-flag">
                    <span className="mv-flag-dot" />
                    over limit{penalty > 0 ? ` · −${fmtNum(penalty)}` : ''}
                  </span>
                )}
              </span>
            </div>
          );
        })}
      </div>

      <Narrative text={s?.llm_summary} />
    </article>
  );
}

/** LLM round narrative, clamped to 4 lines with an expand toggle. */
function Narrative({ text }: { text?: string }) {
  const [open, setOpen] = useState(false);
  const [clipped, setClipped] = useState(false);
  const ref = useRef<HTMLParagraphElement>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || open) return;
    setClipped(el.scrollHeight > el.clientHeight + 1);
  }, [text, open]);

  if (!text) {
    return <p className="mv-sum mv-sum--none">No summary recorded for this round.</p>;
  }
  return (
    <div className="mv-sum-wrap">
      <p ref={ref} className={`mv-sum${open ? ' mv-sum--open' : ''}`}>
        {text}
      </p>
      {(clipped || open) && (
        <button type="button" className="mv-sum-more" onClick={() => setOpen((o) => !o)}>
          {open ? 'Show less' : 'Show more'}
        </button>
      )}
    </div>
  );
}
