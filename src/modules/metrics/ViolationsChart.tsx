import { memo, useMemo, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { MetricsDerived } from './derive';
import { useMeasure } from './useMeasure';
import { ChartTip, TipRow } from './ChartTip';
import type { TipState } from './ChartTip';
import { CardHead, EmptyNote, Legend, YAxis } from './ChartBits';
import { barPath, clamp, fmtInt, niceTicks, svgPoint } from './chartMath';

const H = 264; // matches ResourcesChart, its row partner
const PAD = { t: 18, r: 12, b: 24, l: 44 };
const GAP = 2; // surface gap between adjacent bars

// Status hues — violations are rule-breaks (warning), penalties are the
// sanction landing (critical). Never agent identity colors.
const SERIES = [
  { key: 'violations' as const, label: 'Violations', color: 'var(--status-warning)' },
  { key: 'penalties' as const, label: 'Penalties imposed', color: 'var(--status-critical)' },
];

interface Bar {
  roundIdx: number;
  round: number;
  seriesIdx: number;
  value: number;
  x: number;
  yTop: number;
  cx: number;
}

/** Violations & penalties per round — grouped status-hue bars. */
export const ViolationsChart = memo(function ViolationsChart({
  derived,
}: {
  derived: MetricsDerived;
}) {
  const [wrapRef, width] = useMeasure<HTMLDivElement>();
  const [hover, setHover] = useState<string | null>(null);
  const [tip, setTip] = useState<TipState | null>(null);

  const data = derived.vioByRound;
  const allZero = data.every((d) => d.violations === 0 && d.penalties === 0);

  const geom = useMemo(() => {
    if (width <= 0 || data.length === 0 || allZero) return null;
    const plotW = Math.max(10, width - PAD.l - PAD.r);
    const plotH = H - PAD.t - PAD.b;
    const maxV = Math.max(1, ...data.flatMap((d) => [d.violations, d.penalties]));
    const allTicks = niceTicks(maxV, 4);
    const yMax = allTicks[allTicks.length - 1] || 1;
    const ticks = allTicks.filter((t) => Number.isInteger(t)); // counts → integer ticks
    const y = (v: number) => PAD.t + (1 - v / yMax) * plotH;
    const bandW = plotW / data.length;
    const barW = clamp((bandW * 0.5 - GAP) / 2, 3, 24);
    const groupW = 2 * barW + GAP;
    const bars: Bar[] = [];
    data.forEach((d, ri) => {
      const x0 = PAD.l + bandW * (ri + 0.5) - groupW / 2;
      SERIES.forEach((s, si) => {
        const x = x0 + si * (barW + GAP);
        const v = d[s.key];
        bars.push({ roundIdx: ri, round: d.round, seriesIdx: si, value: v, x, yTop: y(v), cx: x + barW / 2 });
      });
    });
    let maxBar: Bar | null = null;
    for (const b of bars) if (!maxBar || b.value > maxBar.value) maxBar = b;
    return { plotW, plotH, ticks, yMax, y, bandW, barW, bars, maxBar };
  }, [width, data, allZero]);

  const onBarMove = (b: Bar) => (e: ReactPointerEvent<SVGRectElement>) => {
    const p = svgPoint(e);
    const d = data[b.roundIdx];
    setHover(`${b.roundIdx}:${b.seriesIdx}`);
    setTip({
      x: clamp(p.x, 0, width),
      y: clamp(p.y, 0, H),
      body: (
        <>
          <div className="mv-tip-head">Round {b.round}</div>
          {SERIES.map((s) => (
            <TipRow key={s.key} color={s.color} kind="rect" label={s.label} value={fmtInt(d[s.key])} />
          ))}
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
        title="Violations & penalties by round"
        sub="Over-limit harvests and sanctions applied"
        right={<Legend items={SERIES.map((s) => ({ color: s.color, label: s.label }))} />}
      />
      <div ref={wrapRef} className="mv-chart" style={{ height: H }}>
        {width > 0 &&
          (allZero ? (
            <EmptyNote
              title="No violations"
              sub="Every harvest stayed within the leader's limit — no penalties were imposed."
              height={H}
            />
          ) : (
            geom && (
              <>
                <svg
                  width={width}
                  height={H}
                  viewBox={`0 0 ${width} ${H}`}
                  role="img"
                  aria-label="Violations and penalties by round"
                >
                  <YAxis ticks={geom.ticks} y={geom.y} x0={PAD.l} x1={width - PAD.r} format={fmtInt} />
                  {geom.bars.map((b) => {
                    const h = H - PAD.b - b.yTop;
                    const key = `${b.roundIdx}:${b.seriesIdx}`;
                    return (
                      <g key={key}>
                        {h > 0.5 && (
                          <path
                            className={`mv-bar${hover === key ? ' mv-bar--hot' : ''}`}
                            d={barPath(b.x, b.yTop, geom.barW, h)}
                            fill={SERIES[b.seriesIdx].color}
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
                    <text className="mv-cap-val" x={geom.maxBar.cx} y={geom.maxBar.yTop - 6} textAnchor="middle">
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
