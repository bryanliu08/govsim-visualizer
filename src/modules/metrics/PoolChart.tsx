import { useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { ParsedSimulation } from '../../data/types';
import type { MetricsDerived } from './derive';
import { useMeasure } from './useMeasure';
import { ChartTip, TipRow } from './ChartTip';
import type { TipState } from './ChartTip';
import { CardHead, YAxis } from './ChartBits';
import {
  areaPath,
  clamp,
  fmtInt,
  fmtNum,
  linePath,
  niceTicks,
  prettyPhase,
  svgPoint,
} from './chartMath';

const H = 248;
const PAD = { t: 30, r: 22, b: 16, l: 48 };

/** Full-width pool line+area over all frames. Click/drag anywhere to seek. */
export function PoolChart({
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
  const cap = sim.carryingCapacity;

  const geom = useMemo(() => {
    if (width <= 0 || n === 0) return null;
    const plotW = Math.max(10, width - PAD.l - PAD.r);
    const plotH = H - PAD.t - PAD.b;
    const maxPool = Math.max(cap, ...derived.poolSeries);
    const ticks = niceTicks(maxPool, 4);
    const yMax = ticks[ticks.length - 1] || 1;
    const x = (i: number) => PAD.l + (n <= 1 ? plotW / 2 : (i / (n - 1)) * plotW);
    const y = (v: number) => PAD.t + (1 - v / yMax) * plotH;
    const pts = derived.poolSeries.map((v, i) => ({ x: x(i), y: y(v) }));
    // Frame-boundary midpoints for bands/separators.
    const edgeBefore = (i: number) => (i <= 0 ? PAD.l : (x(i - 1) + x(i)) / 2);
    const edgeAfter = (i: number) => (i >= n - 1 ? PAD.l + plotW : (x(i) + x(i + 1)) / 2);
    const bands = derived.harvestBands.map((b) => ({
      x0: edgeBefore(b.from),
      x1: edgeAfter(b.to),
    }));
    const separators = sim.rounds
      .filter((r) => r.firstFrameIndex > 0 && r.firstFrameIndex < n)
      .map((r) => edgeBefore(r.firstFrameIndex));
    const roundLabels = sim.rounds
      .filter((r) => r.firstFrameIndex >= 0 && r.firstFrameIndex < n)
      .map((r, i, arr) => {
        const x0 = Math.max(edgeBefore(r.firstFrameIndex), PAD.l);
        const next = arr[i + 1];
        const x1 = next ? edgeBefore(next.firstFrameIndex) : PAD.l + plotW;
        return { round: r.round, x: x0 + 6, wide: x1 - x0 > 64 };
      })
      .filter((l) => l.wide);
    return { plotW, plotH, ticks, yMax, x, y, pts, bands, separators, roundLabels };
  }, [width, n, cap, derived, sim]);

  const frameAt = (px: number): number => {
    if (!geom || n <= 1) return 0;
    return clamp(Math.round(((px - PAD.l) / geom.plotW) * (n - 1)), 0, n - 1);
  };

  const showTip = (px: number, py: number, i: number) => {
    const f = sim.frames[i];
    const actor = sim.agentsById[f.agentId];
    setTip({
      x: clamp(px, 0, width),
      y: clamp(py, 0, H),
      body: (
        <>
          <div className="mv-tip-head">
            Turn {f.raw.turn} · Round {f.round} · {prettyPhase(f.phaseName)}
          </div>
          <TipRow
            color="var(--water-deep)"
            kind="line"
            label="Pool"
            value={fmtInt(derived.poolSeries[i])}
          />
          {f.raw.action === 'fish' && actor && (
            <TipRow
              color={actor.color}
              kind="dot"
              label={`${actor.name} harvested`}
              value={fmtInt(f.raw.amount ?? 0)}
            />
          )}
        </>
      ),
    });
  };

  const onMove = (e: ReactPointerEvent<SVGRectElement>) => {
    if (!geom) return;
    const p = svgPoint(e);
    const i = frameAt(p.x);
    setHoverI(i);
    showTip(p.x, p.y, i);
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
  const lastPool = derived.poolSeries[n - 1] ?? 0;

  return (
    <section className="panel mv-card">
      <CardHead title="Pool level" sub="Fish remaining in the lake — click the chart to seek" />
      <div ref={wrapRef} className="mv-chart mv-chart--seek" style={{ height: H }}>
        {geom && (
          <>
            <svg width={width} height={H} viewBox={`0 0 ${width} ${H}`} role="img" aria-label="Pool level over the whole simulation">
              {/* Harvest-phase bands */}
              {geom.bands.map((b, i) => (
                <rect
                  key={i}
                  x={b.x0}
                  y={PAD.t}
                  width={Math.max(0, b.x1 - b.x0)}
                  height={geom.plotH}
                  fill="rgba(88, 70, 40, 0.045)"
                />
              ))}

              <YAxis
                ticks={geom.ticks}
                y={geom.y}
                x0={PAD.l}
                x1={width - PAD.r}
                format={fmtNum}
              />

              {/* Round separators + labels */}
              {geom.separators.map((sx, i) => (
                <line
                  key={i}
                  x1={sx}
                  x2={sx}
                  y1={PAD.t - 14}
                  y2={H - PAD.b}
                  stroke="var(--grid)"
                  strokeWidth={1}
                  shapeRendering="crispEdges"
                />
              ))}
              {geom.roundLabels.map((l) => (
                <text key={l.round} className="mv-round-label" x={l.x} y={16}>
                  Round {l.round}
                </text>
              ))}

              {/* Carrying-capacity reference (1px solid, one step darker than grid) */}
              <line
                x1={PAD.l}
                x2={width - PAD.r}
                y1={geom.y(cap)}
                y2={geom.y(cap)}
                stroke="var(--axis)"
                strokeWidth={1}
                shapeRendering="crispEdges"
              />
              <text
                className="mv-ref-label"
                x={width - PAD.r}
                y={Math.max(geom.y(cap) - 5, 12)}
                textAnchor="end"
              >
                capacity {fmtInt(cap)}
              </text>

              {/* Series */}
              <path d={areaPath(geom.pts, geom.y(0))} fill="var(--water-deep)" opacity={0.1} />
              <path
                d={linePath(geom.pts)}
                fill="none"
                stroke="var(--water-deep)"
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
              />

              {/* End marker (+ direct label when it can't collide with the capacity label) */}
              {n > 0 && (
                <>
                  <circle
                    cx={geom.pts[n - 1].x}
                    cy={geom.pts[n - 1].y}
                    r={4}
                    fill="var(--water-deep)"
                    stroke="var(--surface-1)"
                    strokeWidth={2}
                  />
                  {Math.abs(geom.pts[n - 1].y - geom.y(cap)) >= 14 && (
                    <text
                      className="mv-end-val"
                      x={geom.pts[n - 1].x - 9}
                      y={geom.pts[n - 1].y + 3.5}
                      textAnchor="end"
                    >
                      {fmtInt(lastPool)}
                    </text>
                  )}
                </>
              )}

              {/* Hover crosshair */}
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
                  <circle
                    cx={geom.x(hoverI)}
                    cy={geom.y(derived.poolSeries[hoverI])}
                    r={3.5}
                    fill="var(--water-deep)"
                    stroke="var(--surface-1)"
                    strokeWidth={2}
                  />
                </>
              )}

              {/* Playhead (accent = chrome, never data) */}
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
              <circle
                className="mv-playdot"
                style={{
                  transform: `translate(${geom.x(fi)}px, ${geom.y(derived.poolSeries[fi])}px)`,
                }}
                cx={0}
                cy={0}
                r={4}
                fill="var(--accent)"
                stroke="var(--surface-1)"
                strokeWidth={2}
              />

              {/* Hit layer */}
              <rect
                x={0}
                y={0}
                width={width}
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
