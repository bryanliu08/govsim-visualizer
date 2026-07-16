import { memo, useMemo, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { ParsedSimulation } from '../../data/types';
import type { MetricsDerived } from './derive';
import { useMeasure } from './useMeasure';
import { ChartTip, TipRow } from './ChartTip';
import type { TipState } from './ChartTip';
import { CardHead, EmptyNote, Legend, YAxis } from './ChartBits';
import { barPath, clamp, fmtInt, fmtNum, niceTicks, svgPoint } from './chartMath';

const H = 216;
const PAD = { t: 18, r: 12, b: 24, l: 44 };
const GAP = 2; // surface gap between adjacent bars

interface Bar {
  roundIdx: number;
  round: number;
  agentId: string;
  value: number;
  x: number;
  yTop: number;
  cx: number;
}

/** Per-agent grouped bars, one group per round. */
export const HarvestChart = memo(function HarvestChart({
  sim,
  derived,
}: {
  sim: ParsedSimulation;
  derived: MetricsDerived;
}) {
  const [wrapRef, width] = useMeasure<HTMLDivElement>();
  const [hover, setHover] = useState<string | null>(null);
  const [tip, setTip] = useState<TipState | null>(null);

  const data = derived.harvestByRound;
  const agents = sim.agents;
  const allZero = data.every((d) => d.total === 0);

  const geom = useMemo(() => {
    if (width <= 0 || data.length === 0 || allZero) return null;
    const availPlotW = Math.max(10, width - PAD.l - PAD.r);
    // Guarantee each group can show every agent's bar at ≥2px with 2px gaps.
    // If that needs more room than the card has, widen the plot and let the
    // surface scroll horizontally rather than overlapping groups.
    const nA = Math.max(1, agents.length);
    const minGroupW = nA * 2 + (nA - 1) * GAP;
    const minBandW = minGroupW + 20;
    const plotW = Math.max(availPlotW, data.length * minBandW);
    const contentW = plotW + PAD.l + PAD.r;
    const plotH = H - PAD.t - PAD.b;
    const maxV = Math.max(1, ...data.flatMap((d) => Object.values(d.byAgent)));
    const ticks = niceTicks(maxV, 4);
    const yMax = ticks[ticks.length - 1] || 1;
    const y = (v: number) => PAD.t + (1 - v / yMax) * plotH;
    const bandW = plotW / data.length;
    const barW = clamp((bandW * 0.72 - GAP * (nA - 1)) / nA, 2, 24);
    const groupW = nA * barW + (nA - 1) * GAP;
    const bars: Bar[] = [];
    data.forEach((d, ri) => {
      const center = PAD.l + bandW * (ri + 0.5);
      const x0 = center - groupW / 2;
      agents.forEach((a, ai) => {
        const v = d.byAgent[a.id] ?? 0;
        const x = x0 + ai * (barW + GAP);
        bars.push({
          roundIdx: ri,
          round: d.round,
          agentId: a.id,
          value: v,
          x,
          yTop: y(v),
          cx: x + barW / 2,
        });
      });
    });
    // Direct-label the single extreme only.
    let maxBar: Bar | null = null;
    for (const b of bars) if (!maxBar || b.value > maxBar.value) maxBar = b;
    return { plotW, plotH, contentW, ticks, yMax, y, bandW, barW, bars, maxBar };
  }, [width, data, agents, allZero]);

  const contentW = geom?.contentW ?? width;
  const scrollX = geom != null && contentW > width + 0.5;

  const onBarMove = (b: Bar) => (e: ReactPointerEvent<SVGRectElement>) => {
    const p = svgPoint(e);
    const agent = sim.agentsById[b.agentId];
    const res =
      sim.rounds[b.roundIdx]?.summary?.agent_results?.[b.agentId] ??
      sim.rounds[b.roundIdx]?.summary?.agent_results?.[agent?.name ?? ''];
    setHover(`${b.roundIdx}:${b.agentId}`);
    setTip({
      x: clamp(p.x, 0, width),
      y: clamp(p.y, 0, H),
      body: (
        <>
          <div className="mv-tip-head">Round {b.round}</div>
          <TipRow
            color={agent?.color}
            kind="rect"
            label={agent?.name ?? b.agentId}
            value={fmtInt(b.value)}
          />
          {res?.violated && (
            <div className="mv-tip-flag">
              <span className="mv-flag-dot" />
              over limit
            </div>
          )}
        </>
      ),
    });
  };
  const onBarLeave = () => {
    setHover(null);
    setTip(null);
  };

  return (
    <section className="panel mv-card">
      <CardHead
        title="Harvest by round"
        sub="Fish taken per agent"
        right={<Legend items={agents.map((a) => ({ color: a.color, label: a.name }))} />}
      />
      <div
        ref={wrapRef}
        className={`mv-chart${scrollX ? ' mv-chart--wide' : ''}`}
        style={{ height: H }}
      >
        {width > 0 &&
          (allZero ? (
            <EmptyNote
              title="No fish harvested"
              sub="No agent took anything from the lake in this run."
              height={H}
            />
          ) : (
            geom && (
              <>
                <svg width={contentW} height={H} viewBox={`0 0 ${contentW} ${H}`} role="img" aria-label="Harvest by round, per agent">
                  <YAxis
                    ticks={geom.ticks}
                    y={geom.y}
                    x0={PAD.l}
                    x1={contentW - PAD.r}
                    format={fmtNum}
                  />
                  {geom.bars.map((b) => {
                    const h = H - PAD.b - b.yTop;
                    const agent = sim.agentsById[b.agentId];
                    const key = `${b.roundIdx}:${b.agentId}`;
                    return (
                      <g key={key}>
                        {h > 0.5 && (
                          <path
                            className={`mv-bar${hover === key ? ' mv-bar--hot' : ''}`}
                            d={barPath(b.x, b.yTop, geom.barW, h)}
                            fill={agent?.color ?? 'var(--ink-faint)'}
                          />
                        )}
                        <rect
                          x={b.x - GAP / 2 - 1}
                          y={PAD.t}
                          width={geom.barW + GAP + 2}
                          height={geom.plotH}
                          fill="transparent"
                          onPointerMove={onBarMove(b)}
                          onPointerLeave={onBarLeave}
                        />
                      </g>
                    );
                  })}
                  {/* Direct label on the extreme only (ink, never series color) */}
                  {geom.maxBar && geom.maxBar.value > 0 && (
                    <text
                      className="mv-cap-val"
                      x={geom.maxBar.cx}
                      y={geom.maxBar.yTop - 6}
                      textAnchor="middle"
                    >
                      {fmtInt(geom.maxBar.value)}
                    </text>
                  )}
                  {data.map((d, ri) => (
                    <text
                      key={d.round}
                      className="mv-tick"
                      x={PAD.l + geom.bandW * (ri + 0.5)}
                      y={H - 8}
                      textAnchor="middle"
                    >
                      {geom.bandW > 84 ? `Round ${d.round}` : `R${d.round}`}
                    </text>
                  ))}
                </svg>
                <ChartTip tip={tip} width={width} height={H} />
              </>
            )
          ))}
      </div>
    </section>
  );
});
