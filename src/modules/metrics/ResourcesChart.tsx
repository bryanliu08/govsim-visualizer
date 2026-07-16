import { useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { ParsedSimulation } from '../../data/types';
import type { MetricsDerived } from './derive';
import { useMeasure } from './useMeasure';
import { ChartTip, TipRow } from './ChartTip';
import type { TipState } from './ChartTip';
import { CardHead, Legend, YAxis } from './ChartBits';
import { clamp, fmtInt, fmtNum, linePath, niceTicks, prettyPhase, svgPoint } from './chartMath';

const H = 264;
const PAD = { t: 16, r: 92, b: 16, l: 44 };
const LABEL_GAP = 13;

/** Per-agent holdings over all frames — one line per agent, playhead + seek. */
export function ResourcesChart({
  sim,
  derived,
  frameIndex,
  onSeek,
}: {
  sim: ParsedSimulation;
  derived: MetricsDerived;
  frameIndex: number;
  onSeek: (i: number) => void;
}) {
  const [wrapRef, width] = useMeasure<HTMLDivElement>();
  const [hoverI, setHoverI] = useState<number | null>(null);
  const [tip, setTip] = useState<TipState | null>(null);
  const dragging = useRef(false);

  const n = derived.poolSeries.length;

  const geom = useMemo(() => {
    if (width <= 0 || n === 0) return null;
    const plotW = Math.max(10, width - PAD.l - PAD.r);
    const plotH = H - PAD.t - PAD.b;
    const ticks = niceTicks(Math.max(1, derived.maxResource), 4);
    const yMax = ticks[ticks.length - 1] || 1;
    const x = (i: number) => PAD.l + (n <= 1 ? plotW / 2 : (i / (n - 1)) * plotW);
    const y = (v: number) => PAD.t + (1 - v / yMax) * plotH;
    const series = derived.agentSeries.map((s, idx) => {
      const pts = s.values.map((v, i) => ({ x: x(i), y: y(v) }));
      return { id: s.id, agent: sim.agents[idx], pts, d: linePath(pts) };
    });

    // With ≤8 agents every line is directly labeled. Beyond that, 9+ lines share
    // the gray chart color, so labeling all 19 both collides and misleads — we
    // direct-label only the extremes (top holdings + the straggler) and let the
    // hover tooltip name every series. Identity leans on labels + tooltip, never
    // on color alone.
    const byValue = [...series.keys()].sort(
      (a, b) => series[a].pts[n - 1].y - series[b].pts[n - 1].y
    ); // ascending y == descending held value
    const labeledIdx =
      series.length <= 8
        ? series.map((_, i) => i)
        : [...new Set([...byValue.slice(0, 4), byValue[byValue.length - 1]])];

    // End-label collision avoidance over the labeled set only: greedy downward
    // sweep, then a bottom-bound sweep back up; leader lines connect displaced
    // labels to their line ends.
    const order = labeledIdx
      .map((i) => ({ i, y: series[i].pts[n - 1].y }))
      .sort((a, b) => a.y - b.y);
    const labelY: Record<number, number> = {};
    let prev = PAD.t - LABEL_GAP;
    for (const e of order) {
      const placed = Math.max(e.y, prev + LABEL_GAP);
      labelY[e.i] = placed;
      prev = placed;
    }
    let bound = H - PAD.b + LABEL_GAP - 3;
    for (let k = order.length - 1; k >= 0; k--) {
      const idx = order[k].i;
      labelY[idx] = Math.min(labelY[idx], bound - LABEL_GAP);
      bound = labelY[idx];
    }
    return { plotW, plotH, ticks, yMax, x, y, series, labelY, labeledIdx };
  }, [width, n, derived, sim]);

  const frameAt = (px: number): number => {
    if (!geom || n <= 1) return 0;
    return clamp(Math.round(((px - PAD.l) / geom.plotW) * (n - 1)), 0, n - 1);
  };

  const onMove = (e: ReactPointerEvent<SVGRectElement>) => {
    if (!geom) return;
    const p = svgPoint(e);
    const i = frameAt(p.x);
    setHoverI(i);
    const f = sim.frames[i];
    const rows = derived.agentSeries
      .map((s, idx) => ({ agent: sim.agents[idx], value: s.values[i] }))
      .sort((a, b) => b.value - a.value);
    // Cap rows so the tooltip can't outgrow the chart; note the remainder.
    const TIP_MAX = 12;
    const shownRows = rows.slice(0, TIP_MAX);
    const moreCount = rows.length - shownRows.length;
    setTip({
      x: clamp(p.x, 0, width),
      y: clamp(p.y, 0, H),
      body: (
        <>
          <div className="mv-tip-head">
            Turn {f.raw.turn} · Round {f.round} · {prettyPhase(f.phaseName)}
          </div>
          {shownRows.map((r) => (
            <TipRow
              key={r.agent.id}
              color={r.agent.color}
              kind="line"
              label={r.agent.name}
              value={fmtInt(r.value)}
            />
          ))}
          {moreCount > 0 && <div className="mv-tip-more">+{moreCount} more</div>}
        </>
      ),
    });
    if (dragging.current) onSeek(i);
  };
  const onDown = (e: ReactPointerEvent<SVGRectElement>) => {
    if (!geom) return;
    dragging.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    onSeek(frameAt(svgPoint(e).x));
  };
  const onUp = (e: ReactPointerEvent<SVGRectElement>) => {
    dragging.current = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };
  const onLeave = () => {
    setHoverI(null);
    setTip(null);
  };

  const fi = clamp(frameIndex, 0, Math.max(0, n - 1));

  return (
    <section className="panel mv-card">
      <CardHead
        title="Agent resources over time"
        sub="Fish held by each agent — click the chart to seek"
        right={<Legend items={sim.agents.map((a) => ({ color: a.color, label: a.name }))} />}
      />
      <div ref={wrapRef} className="mv-chart mv-chart--seek" style={{ height: H }}>
        {geom && (
          <>
            <svg width={width} height={H} viewBox={`0 0 ${width} ${H}`} role="img" aria-label="Agent resources over time">
              <YAxis
                ticks={geom.ticks}
                y={geom.y}
                x0={PAD.l}
                x1={width - PAD.r + 22}
                format={fmtNum}
              />

              {geom.series.map((s) => (
                <path
                  key={s.id}
                  d={s.d}
                  fill="none"
                  stroke={s.agent.color}
                  strokeWidth={2}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              ))}

              {/* End markers + direct labels (dot + name, ink text) — extremes
                  only when many series share the gray overflow color. */}
              {geom.labeledIdx.map((i) => {
                const s = geom.series[i];
                const end = s.pts[n - 1];
                const ly = geom.labelY[i];
                return (
                  <g key={s.id}>
                    {Math.abs(ly - end.y) > 2 && (
                      <line
                        x1={end.x + 4}
                        y1={end.y}
                        x2={end.x + 10}
                        y2={ly}
                        stroke="var(--ink-faint)"
                        strokeWidth={1}
                      />
                    )}
                    <circle
                      cx={end.x}
                      cy={end.y}
                      r={4}
                      fill={s.agent.color}
                      stroke="var(--surface-1)"
                      strokeWidth={2}
                    />
                    <circle cx={end.x + 15} cy={ly} r={3} fill={s.agent.color} />
                    <text className="mv-end-label" x={end.x + 21} y={ly + 3.5}>
                      {s.agent.name}
                    </text>
                  </g>
                );
              })}

              {/* Hover crosshair + per-line markers */}
              {hoverI != null && (
                <>
                  <line
                    x1={geom.x(hoverI)}
                    x2={geom.x(hoverI)}
                    y1={PAD.t}
                    y2={H - PAD.b}
                    stroke="var(--hairline-strong)"
                    strokeWidth={1}
                    shapeRendering="crispEdges"
                  />
                  {geom.series.map((s) => (
                    <circle
                      key={s.id}
                      cx={geom.x(hoverI)}
                      cy={s.pts[hoverI].y}
                      r={3}
                      fill={s.agent.color}
                      stroke="var(--surface-1)"
                      strokeWidth={2}
                    />
                  ))}
                </>
              )}

              {/* Playhead */}
              <g className="mv-playhead" style={{ transform: `translateX(${geom.x(fi)}px)` }}>
                <line
                  x1={0}
                  x2={0}
                  y1={PAD.t - 6}
                  y2={H - PAD.b}
                  stroke="var(--accent)"
                  strokeWidth={1.5}
                  strokeDasharray="2 3"
                />
                <path
                  d={`M -4 ${PAD.t - 12} L 4 ${PAD.t - 12} L 0 ${PAD.t - 5} Z`}
                  fill="var(--accent)"
                />
              </g>

              <rect
                x={0}
                y={0}
                width={Math.max(0, width - PAD.r + 26)}
                height={H}
                fill="transparent"
                onPointerMove={onMove}
                onPointerDown={onDown}
                onPointerUp={onUp}
                onPointerLeave={onLeave}
              />
            </svg>
            <ChartTip tip={tip} width={width} height={H} />
          </>
        )}
      </div>
    </section>
  );
}
