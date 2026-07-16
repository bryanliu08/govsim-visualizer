/** Precomputed series/aggregates the dashboard renders from. Memoized on `sim`. */

import type { ParsedSimulation } from '../../data/types';
import { gini } from './chartMath';

export interface RoundHarvest {
  round: number;
  byAgent: Record<string, number>;
  total: number;
}

export interface RoundVio {
  round: number;
  violations: number;
  penalties: number;
}

export interface RoundGini {
  round: number;
  gini: number;
}

export interface MetricsDerived {
  /** Pool level after each frame. */
  poolSeries: number[];
  /** Per-agent holdings after each frame (order matches sim.agents). */
  agentSeries: { id: string; values: number[] }[];
  maxResource: number;
  /** Inclusive prefix sums, indexed by frame. */
  cumHarvest: number[];
  cumViolations: number[];
  cumPenalties: number[];
  totalHarvest: number;
  totalViolations: number;
  totalPenalties: number;
  harvestByRound: RoundHarvest[];
  vioByRound: RoundVio[];
  giniByRound: RoundGini[];
  /** Frame-index ranges of harvesting phases (for chart bands). */
  harvestBands: { from: number; to: number }[];
}

export function deriveMetrics(sim: ParsedSimulation): MetricsDerived {
  const { frames, agents, rounds } = sim;
  const n = frames.length;

  const poolSeries = new Array<number>(n);
  const agentSeries = agents.map((a) => ({ id: a.id, values: new Array<number>(n) }));
  const cumHarvest = new Array<number>(n);
  const cumViolations = new Array<number>(n);
  const cumPenalties = new Array<number>(n);

  let h = 0;
  let v = 0;
  let p = 0;
  let maxResource = 0;

  for (let i = 0; i < n; i++) {
    const f = frames[i];
    poolSeries[i] = f.pool;
    for (const s of agentSeries) {
      const val = f.resources[s.id] ?? 0;
      s.values[i] = val;
      if (val > maxResource) maxResource = val;
    }
    if (f.raw.action === 'fish') h += f.raw.amount ?? 0;
    if (f.violation) v++;
    if (f.raw.penalty) p++;
    cumHarvest[i] = h;
    cumViolations[i] = v;
    cumPenalties[i] = p;
  }

  const harvestByRound: RoundHarvest[] = rounds.map((r) => {
    const byAgent: Record<string, number> = {};
    for (const a of agents) byAgent[a.id] = 0;
    const results = r.summary?.agent_results;
    if (results) {
      for (const [id, res] of Object.entries(results)) {
        const key = id.toLowerCase();
        if (key in byAgent) byAgent[key] = res.harvested;
      }
    } else {
      for (let i = r.firstFrameIndex; i >= 0 && i <= r.lastFrameIndex && i < n; i++) {
        const f = frames[i];
        if (f.raw.action === 'fish') {
          byAgent[f.agentId] = (byAgent[f.agentId] ?? 0) + (f.raw.amount ?? 0);
        }
      }
    }
    const total = Object.values(byAgent).reduce((a, b) => a + b, 0);
    return { round: r.round, byAgent, total };
  });

  const vioByRound: RoundVio[] = rounds.map((r) => {
    if (r.metrics) {
      return {
        round: r.round,
        violations: r.metrics.violations,
        penalties: r.metrics.penalties_imposed,
      };
    }
    let vio = 0;
    let pen = 0;
    for (let i = r.firstFrameIndex; i >= 0 && i <= r.lastFrameIndex && i < n; i++) {
      if (frames[i].violation) vio++;
      if (frames[i].raw.penalty) pen++;
    }
    return { round: r.round, violations: vio, penalties: pen };
  });

  const giniByRound: RoundGini[] = rounds.map((r) => {
    const fromMetrics = r.metrics?.gini_coefficient;
    if (fromMetrics != null) return { round: r.round, gini: fromMetrics };
    const idx = Math.min(Math.max(r.lastFrameIndex, 0), n - 1);
    return { round: r.round, gini: gini(Object.values(frames[idx].resources)) };
  });

  const harvestBands: { from: number; to: number }[] = [];
  for (const r of rounds) {
    for (const ph of r.phases) {
      if (
        ph.phaseName === 'harvesting' &&
        ph.firstFrameIndex >= 0 &&
        ph.lastFrameIndex >= ph.firstFrameIndex
      ) {
        harvestBands.push({ from: ph.firstFrameIndex, to: ph.lastFrameIndex });
      }
    }
  }

  return {
    poolSeries,
    agentSeries,
    maxResource,
    cumHarvest,
    cumViolations,
    cumPenalties,
    totalHarvest: h,
    totalViolations: v,
    totalPenalties: p,
    harvestByRound,
    vioByRound,
    giniByRound,
    harvestBands,
  };
}
