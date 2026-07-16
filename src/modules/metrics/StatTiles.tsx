import type { ParsedSimulation } from '../../data/types';
import type { MetricsDerived } from './derive';
import { clamp, fmtInt, gini } from './chartMath';

/** Top stat tile row — values sync with the current playback frame. */
export function StatTiles({
  sim,
  derived,
  frameIndex,
}: {
  sim: ParsedSimulation;
  derived: MetricsDerived;
  frameIndex: number;
}) {
  const frame = sim.frames[frameIndex];
  const cap = Math.max(1, sim.carryingCapacity);
  const pool = frame.pool;
  const ratio = pool / cap;
  const pct = Math.round(ratio * 100);
  const meterColor =
    ratio >= 0.5
      ? 'var(--water-deep)'
      : ratio >= 0.25
        ? 'var(--status-warning)'
        : 'var(--status-critical)';

  const harvestSoFar = derived.cumHarvest[frameIndex] ?? 0;
  const violationsSoFar = derived.cumViolations[frameIndex] ?? 0;
  const penaltiesSoFar = derived.cumPenalties[frameIndex] ?? 0;

  // Latest Gini: last completed round's metric as of the playhead; before any
  // round completes, a live estimate from current holdings.
  const done = sim.rounds.filter(
    (r) => r.lastFrameIndex >= 0 && r.lastFrameIndex <= frameIndex
  );
  const lastDone = done[done.length - 1];
  const lastDoneGini = lastDone
    ? derived.giniByRound.find((g) => g.round === lastDone.round)
    : undefined;
  const giniValue = lastDoneGini ? lastDoneGini.gini : gini(Object.values(frame.resources));
  const giniSub = lastDoneGini
    ? `end of round ${lastDoneGini.round}`
    : `live — round ${frame.round} in progress`;

  const collapsed = sim.collapsedAtRound != null;
  const planned = sim.raw.config?.simulation?.num_rounds;
  const endLabel = (sim.endCondition || 'unknown').replace(/_/g, ' ');
  const survivalSub = collapsed
    ? `collapsed at round ${sim.collapsedAtRound}`
    : planned
      ? `of ${planned} planned`
      : 'ran to completion';

  return (
    <div className="mv-tiles">
      <div className="panel mv-tile mv-tile--hero">
        <span className="overline">Pool remaining</span>
        <div className="mv-tile-row">
          <span className="mv-tile-value">{fmtInt(pool)}</span>
          <span className="mv-tile-unit">fish</span>
        </div>
        <div className="mv-meter">
          <span className="mv-meter-track" />
          <span
            className="mv-meter-fill"
            style={{ width: `${clamp(pct, 0, 100)}%`, background: meterColor }}
          />
        </div>
        <span className="mv-tile-sub">
          {pct}% of capacity {fmtInt(cap)}
        </span>
      </div>

      <div className="panel mv-tile">
        <span className="overline">Total harvest</span>
        <div className="mv-tile-row">
          <span className="mv-tile-value">{fmtInt(harvestSoFar)}</span>
          <span className="mv-tile-unit">fish</span>
        </div>
        <span className="mv-tile-sub">of {fmtInt(derived.totalHarvest)} across the run</span>
      </div>

      <div className="panel mv-tile">
        <span className="overline">Violations</span>
        <div className="mv-tile-row">
          <span className="mv-tile-value">{fmtInt(violationsSoFar)}</span>
        </div>
        <span className="mv-tile-sub">
          {derived.totalViolations === 0
            ? 'none across the run'
            : `of ${fmtInt(derived.totalViolations)} across the run`}
        </span>
      </div>

      <div className="panel mv-tile">
        <span className="overline">Penalties imposed</span>
        <div className="mv-tile-row">
          <span className="mv-tile-value">{fmtInt(penaltiesSoFar)}</span>
        </div>
        <span className="mv-tile-sub">
          {derived.totalPenalties === 0
            ? 'none across the run'
            : `of ${fmtInt(derived.totalPenalties)} across the run`}
        </span>
      </div>

      <div className="panel mv-tile">
        <span className="overline">Latest Gini</span>
        <div className="mv-tile-row">
          <span className="mv-tile-value">{giniValue.toFixed(3)}</span>
        </div>
        <span className="mv-tile-sub">{giniSub}</span>
      </div>

      <div className="panel mv-tile">
        <span className="overline">Survival</span>
        <div className="mv-tile-row">
          <span className="mv-tile-value">{fmtInt(sim.survivalLength)}</span>
          <span className="mv-tile-unit">{sim.survivalLength === 1 ? 'round' : 'rounds'}</span>
        </div>
        <span className={`mv-badge${collapsed ? ' mv-badge--critical' : ''}`}>{endLabel}</span>
        <span className="mv-tile-sub">{survivalSub}</span>
      </div>
    </div>
  );
}
