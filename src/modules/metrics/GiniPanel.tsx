import { memo, useMemo, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { MetricsDerived } from './derive';
import { useMeasure } from './useMeasure';
import { ChartTip, TipRow } from './ChartTip';
import type { TipState } from './ChartTip';
import { CardHead, EmptyNote, YAxis } from './ChartBits';
import { barPath, clamp, fmtNum, niceTicks, svgPoint } from './chartMath';

const H = 216;
const PAD = { t: 18, r: 12, b: 24, l: 46 };

/** Gini coefficient by round. Single round → figure + 0–1 position scale
 * (a one-bar bar chart is an anti-pattern); several rounds → bars. */
export const GiniPanel = memo(function GiniPanel({
  derived,
}: {
  derived: MetricsDerived;
}) {
  const [wrapRef, width] = useMeasure<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const [tip, setTip] = useState<TipState | null>(null);

  const data = derived.giniByRound;
  const single = data.length === 1;
  const allZero = data.every((d) => d.gini === 0);

  const geom = useMemo(() => {
    if (width <= 0 || data.length === 0 || single || allZero) return null;
    const plotW = Math.max(10, width - PAD.l - PAD.r);
    const plotH = H - PAD.t - PAD.b;
    const maxG = Math.max(...data.map((d) => d.gini));
    const ticks = niceTicks(maxG, 3);
    const yMax = ticks[ticks.length - 1] || 1;
    const bandW = plotW / data.length;
    const barW = clamp(Math.min(24, bandW * 0.4), 3, 24);
    const y = (v: number) => PAD.t + (1 - v / yMax) * plotH;
    const bars = data.map((d, i) => {
      const cx = PAD.l + bandW * (i + 0.5);
      return { round: d.round, gini: d.gini, cx, x: cx - barW / 2, yTop: y(d.gini) };
    });
    return { plotW, plotH, ticks, yMax, y, bandW, barW, bars };
  }, [width, data, single, allZero]);

  const onBarMove = (i: number) => (e: ReactPointerEvent<SVGRectElement>) => {
    const p = svgPoint(e);
    setHover(i);
    setTip({
      x: clamp(p.x, 0, width),
      y: clamp(p.y, 0, H),
      body: (
        <>
          <div className="mv-tip-head">Round {data[i].round}</div>
          <TipRow
            color="var(--water-deep)"
            kind="rect"
            label="Gini"
            value={data[i].gini.toFixed(3)}
          />
        </>
      ),
    });
  };
  const onBarLeave = () => {
    setHover(null);
    setTip(null);
  };

  const body = () => {
    if (single) {
      const g = data[0].gini;
      const tone =
        g < 0.1 ? 'near-equal outcomes' : g < 0.3 ? 'mild inequality' : 'concentrated outcomes';
      return (
        <div className="mv-gini-figure" style={{ height: H }}>
          <div>
            <div className="mv-gini-value">{g.toFixed(3)}</div>
            <div className="mv-gini-cap">
              Round {data[0].round} · {tone}
            </div>
          </div>
          <div>
            <div className="mv-gini-scale">
              <span className="mv-gini-scale-track" />
              <span
                className="mv-gini-scale-mark"
                style={{ left: `${clamp(g, 0, 1) * 100}%` }}
              />
            </div>
            <div className="mv-gini-scale-labels">
              <span>0 · equal</span>
              <span>1 · concentrated</span>
            </div>
          </div>
        </div>
      );
    }
    if (allZero) {
      return (
        <EmptyNote
          kind="equal"
          title="Perfect equality"
          sub="Gini held at 0.000 in every round — holdings never diverged."
          height={H}
        />
      );
    }
    if (!geom) return null;
    return (
      <>
        <svg width={width} height={H} viewBox={`0 0 ${width} ${H}`} role="img" aria-label="Gini coefficient by round">
          <YAxis ticks={geom.ticks} y={geom.y} x0={PAD.l} x1={width - PAD.r} format={fmtNum} />
          {geom.bars.map((b, i) => {
            const h = H - PAD.b - b.yTop;
            return (
              <g key={b.round}>
                {h > 0.5 && (
                  <path
                    className={`mv-bar${hover === i ? ' mv-bar--hot' : ''}`}
                    d={barPath(b.x, b.yTop, geom.barW, h)}
                    fill="var(--water-deep)"
                  />
                )}
                {data.length <= 6 && (
                  <text
                    className="mv-cap-val"
                    x={b.cx}
                    y={Math.min(b.yTop, H - PAD.b) - 6}
                    textAnchor="middle"
                  >
                    {b.gini.toFixed(3)}
                  </text>
                )}
                <text className="mv-tick" x={b.cx} y={H - 8} textAnchor="middle">
                  {geom.bandW > 84 ? `Round ${b.round}` : `R${b.round}`}
                </text>
                <rect
                  x={b.cx - geom.bandW / 2 + 1}
                  y={PAD.t}
                  width={Math.max(1, geom.bandW - 2)}
                  height={geom.plotH}
                  fill="transparent"
                  onPointerMove={onBarMove(i)}
                  onPointerLeave={onBarLeave}
                />
              </g>
            );
          })}
        </svg>
        <ChartTip tip={tip} width={width} height={H} />
      </>
    );
  };

  return (
    <section className="panel mv-card">
      <CardHead title="Gini coefficient by round" sub="0 = perfectly equal · 1 = concentrated" />
      <div ref={wrapRef} className="mv-chart" style={{ height: H }}>
        {width > 0 && body()}
      </div>
    </section>
  );
});
