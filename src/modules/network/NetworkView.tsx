/** NetworkView — who talks to whom, synced to playback.
 *
 * The d3-force layout runs ONCE per sim (all edges, final weights) so node
 * positions are stable; playback only changes which edges are visible and how
 * heavy they draw. Interaction events are precomputed as per-pair ascending
 * frame lists, so any scrub position aggregates with two binary searches per
 * pair — scrubbing stays O(pairs · log events).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import {
  forceCenter,
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
} from 'd3-force';
import type { SimulationLinkDatum, SimulationNodeDatum } from 'd3-force';
import { useVizStore } from '../../state/store';
import type { ElectionRecord, ParsedSimulation } from '../../data/types';
import {
  AgentTag,
  CrownGlyph,
  EmptyNote,
  NV_GOLD,
  TooltipLayer,
  countLE,
  heatColor,
  useSize,
  useTooltip,
} from './shared';
import './network.css';

/* ---------------- interaction events (precomputed once per sim) ---------------- */

interface PairSeries {
  key: string;
  a: string;
  b: string;
  /** Frame indices of exchanges between the pair, ascending. */
  frames: number[];
  /** Subset that happened in private channels, ascending. */
  privateFrames: number[];
}

interface PairLive extends PairSeries {
  total: number;
  priv: number;
  last: number;
}

function buildPairSeries(sim: ParsedSimulation): PairSeries[] {
  const map = new Map<string, PairSeries>();
  for (const f of sim.frames) {
    if (!f.speech) continue;
    const isPrivate = f.speech.channel !== 'public';
    for (const heard of f.speech.heardBy) {
      if (heard === f.agentId || !sim.agentsById[heard]) continue;
      const [a, b] = f.agentId < heard ? [f.agentId, heard] : [heard, f.agentId];
      const key = `${a}|${b}`;
      let p = map.get(key);
      if (!p) {
        p = { key, a, b, frames: [], privateFrames: [] };
        map.set(key, p);
      }
      p.frames.push(f.index);
      if (isPrivate) p.privateFrames.push(f.index);
    }
  }
  return [...map.values()];
}

/* ---------------- force layout (once per sim, all edges) ---------------- */

interface LayoutNode extends SimulationNodeDatum {
  id: string;
}
interface LayoutLink extends SimulationLinkDatum<LayoutNode> {
  weight: number;
}
interface XY {
  x: number;
  y: number;
}

function computeLayout(sim: ParsedSimulation): Record<string, XY> {
  const n = Math.max(1, sim.agents.length);
  // More nodes need a wider start ring, stronger repulsion and more settling
  // ticks so 19 agents distribute evenly instead of piling near the centre.
  const dense = n > 8;
  const veryDense = n > 14;
  const ringR = 120 + n * 9;
  const charge = veryDense ? -720 : dense ? -600 : -520;
  const collideR = veryDense ? 48 : dense ? 52 : 58;
  const nodes: LayoutNode[] = sim.agents.map((a, i) => ({
    id: a.id,
    x: Math.cos((i / n) * Math.PI * 2) * ringR,
    y: Math.sin((i / n) * Math.PI * 2) * ringR,
  }));
  const maxW = Math.max(1, ...sim.edges.map((e) => e.count));
  const links: LayoutLink[] = sim.edges.map((e) => ({
    source: e.a,
    target: e.b,
    weight: e.count,
  }));
  const simulation = forceSimulation(nodes)
    .force(
      'link',
      forceLink<LayoutNode, LayoutLink>(links)
        .id((d) => d.id)
        .distance((l) => 130 + 150 * (1 - l.weight / maxW))
        .strength(0.5)
    )
    .force('charge', forceManyBody().strength(charge))
    .force('center', forceCenter(0, 0))
    .force('collide', forceCollide(collideR))
    .stop();
  simulation.tick(dense ? 420 : 320);
  const out: Record<string, XY> = {};
  for (const node of nodes) out[node.id] = { x: node.x ?? 0, y: node.y ?? 0 };
  return out;
}

const PANEL_W = 332; // side panel + margins, kept clear of the graph
const PAD = 96;

interface FitT {
  s: number;
  tx: number;
  ty: number;
}

function computeFit(layout: Record<string, XY>, width: number, height: number): FitT {
  const pts = Object.values(layout);
  if (pts.length === 0 || width <= 0 || height <= 0) {
    return { s: 1, tx: width / 2, ty: height / 2 };
  }
  const panel = width > 760 ? PANEL_W : 0;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  const availW = Math.max(120, width - panel - PAD * 2);
  const availH = Math.max(120, height - PAD * 2);
  const spanX = Math.max(1, maxX - minX);
  const spanY = Math.max(1, maxY - minY);
  const s = Math.min(availW / spanX, availH / spanY, 1.5);
  return {
    s,
    tx: PAD + availW / 2 - ((minX + maxX) / 2) * s,
    ty: PAD + availH / 2 - ((minY + maxY) / 2) * s,
  };
}

/* ---------------- component ---------------- */

export function NetworkView() {
  const sim = useVizStore((s) => s.sim);
  if (!sim) return null;
  return <NetworkInner sim={sim} />;
}

interface DragState {
  id: string;
  px: number;
  py: number;
  ox: number;
  oy: number;
}

function NetworkInner({ sim }: { sim: ParsedSimulation }) {
  const frameIndex = useVizStore((s) => s.frameIndex);
  const frame = sim.frames[Math.min(frameIndex, sim.frames.length - 1)];

  const rootRef = useRef<HTMLDivElement>(null);
  const { width, height } = useSize(rootRef);
  const tooltip = useTooltip();

  // Shrink node cores and label pills as the roster grows so 19 nodes and their
  // name pills stay readable without piling on top of each other.
  const N = sim.agents.length;
  const nodeScale = N > 14 ? 0.6 : N > 8 ? 0.76 : 1;
  const labelFont = N > 14 ? 9 : N > 8 ? 10 : 11;
  const pillH = N > 14 ? 15 : N > 8 ? 17 : 19;

  const pairs = useMemo(() => buildPairSeries(sim), [sim]);
  const maxPairTotal = useMemo(
    () => Math.max(1, ...pairs.map((p) => p.frames.length)),
    [pairs]
  );
  const layout = useMemo(() => computeLayout(sim), [sim]);
  const fit = useMemo(() => computeFit(layout, width, height), [layout, width, height]);

  const [overrides, setOverrides] = useState<Record<string, XY>>({});
  const [dragId, setDragId] = useState<string | null>(null);
  const [hoverEdge, setHoverEdge] = useState<string | null>(null);
  const [selectedEdge, setSelectedEdge] = useState<string | null>(null);
  const dragRef = useRef<DragState | null>(null);

  useEffect(() => {
    setOverrides({});
    setDragId(null);
    setSelectedEdge(null);
    dragRef.current = null;
  }, [sim]);

  const posOf = (id: string): XY => {
    const p = overrides[id] ?? layout[id] ?? { x: 0, y: 0 };
    return { x: p.x * fit.s + fit.tx, y: p.y * fit.s + fit.ty };
  };

  /* -- cumulative pair weights at the playhead -- */
  const liveEdges = useMemo(() => {
    const out: PairLive[] = [];
    for (const p of pairs) {
      const total = countLE(p.frames, frameIndex);
      if (total === 0) continue;
      out.push({
        ...p,
        total,
        priv: countLE(p.privateFrames, frameIndex),
        last: p.frames[total - 1],
      });
    }
    return out;
  }, [pairs, frameIndex]);

  const nodeStats = useMemo(() => {
    const m: Record<string, { total: number; priv: number }> = {};
    for (const a of sim.agents) m[a.id] = { total: 0, priv: 0 };
    for (const p of liveEdges) {
      if (m[p.a]) {
        m[p.a].total += p.total;
        m[p.a].priv += p.priv;
      }
      if (m[p.b]) {
        m[p.b].total += p.total;
        m[p.b].priv += p.priv;
      }
    }
    return m;
  }, [sim, liveEdges]);

  /* -- latest end-of-round centrality at/before the playhead -- */
  const centrality = useMemo(() => {
    let latest: Record<string, number> | null = null;
    for (const r of sim.rounds) {
      if (r.lastFrameIndex <= frameIndex && r.metrics?.centrality) {
        latest = r.metrics.centrality;
      }
    }
    return latest;
  }, [sim, frameIndex]);

  const radii = useMemo(() => {
    const out: Record<string, number> = {};
    const base = 26 * nodeScale;
    const lo = 22 * nodeScale;
    const span = 12 * nodeScale;
    if (!centrality) {
      for (const a of sim.agents) out[a.id] = base;
      return out;
    }
    const vals = sim.agents.map((a) => centrality[a.id] ?? 0);
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    for (const a of sim.agents) {
      out[a.id] =
        max - min < 1e-9 ? base : lo + span * (((centrality[a.id] ?? 0) - min) / (max - min));
    }
    return out;
  }, [sim, centrality, nodeScale]);

  /* -- latest election at/before the playhead -- */
  const election = useMemo(() => {
    let latest: ElectionRecord | null = null;
    for (const e of sim.elections) if (e.frameIndex <= frameIndex) latest = e;
    return latest;
  }, [sim, frameIndex]);

  const ranked = useMemo(() => {
    if (!centrality) return [];
    return sim.agents
      .map((agent) => ({ agent, v: centrality[agent.id] ?? 0 }))
      .sort((x, y) => y.v - x.v);
  }, [sim, centrality]);
  const maxC = Math.max(1e-9, ...ranked.map((r) => r.v));

  const fadeWindow = Math.max(24, Math.round(sim.frames.length * 0.3));

  const selectedPair = useMemo(
    () => liveEdges.find((p) => p.key === selectedEdge) ?? null,
    [liveEdges, selectedEdge]
  );

  /* -- drag to reposition (pinned wherever dropped) -- */
  const onNodeDown = (e: ReactPointerEvent<SVGGElement>, id: string) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const base = overrides[id] ?? layout[id] ?? { x: 0, y: 0 };
    dragRef.current = { id, px: e.clientX, py: e.clientY, ox: base.x, oy: base.y };
    setDragId(id);
    tooltip.hide();
  };

  const onNodeMove = (e: ReactPointerEvent<SVGGElement>, id: string) => {
    const d = dragRef.current;
    if (!d) {
      tooltip.move(e);
      return;
    }
    if (d.id !== id) return;
    const nx = d.ox + (e.clientX - d.px) / fit.s;
    const ny = d.oy + (e.clientY - d.py) / fit.s;
    setOverrides((o) => ({ ...o, [id]: { x: nx, y: ny } }));
  };

  const onNodeUp = (e: ReactPointerEvent<SVGGElement>) => {
    if (!dragRef.current) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    dragRef.current = null;
    setDragId(null);
  };

  /* -- tooltip bodies -- */
  const nodeTip = (id: string): ReactNode => {
    const st = nodeStats[id] ?? { total: 0, priv: 0 };
    const c = centrality?.[id];
    return (
      <div>
        <div className="nv-tip-title">
          <AgentTag agent={sim.agentsById[id]} />
          {frame.leaderId === id && <CrownGlyph size={11} />}
        </div>
        <div className="nv-tip-row">
          <span>Centrality</span>
          <b>{c !== undefined ? c.toFixed(2) : '—'}</b>
        </div>
        <div className="nv-tip-row">
          <span>Interactions</span>
          <b>{st.total}</b>
        </div>
        <div className="nv-tip-row">
          <span>Private</span>
          <b>{st.priv}</b>
        </div>
      </div>
    );
  };

  const edgeTip = (p: PairLive): ReactNode => (
    <div>
      <div className="nv-tip-title">
        <AgentTag agent={sim.agentsById[p.a]} />
        <span className="nv-tip-sep">↔</span>
        <AgentTag agent={sim.agentsById[p.b]} />
      </div>
      <div className="nv-tip-row">
        <span>Exchanges</span>
        <b>{p.total}</b>
      </div>
      <div className="nv-tip-row">
        <span>Public</span>
        <b>{p.total - p.priv}</b>
      </div>
      <div className="nv-tip-row">
        <span>Private</span>
        <b>{p.priv}</b>
      </div>
    </div>
  );

  const voteEntries = election
    ? Object.entries(election.votes).sort((x, y) => y[1] - x[1])
    : [];
  const maxVotes = Math.max(1, ...voteEntries.map(([, v]) => v));
  const voterRows = election
    ? sim.agents
        .filter((a) => election.voterMap[a.id])
        .map((a) => [a.id, election.voterMap[a.id]] as const)
    : [];

  return (
    <div ref={rootRef} className="nv-net">
      {width > 40 && height > 40 && (
        <svg
          className="nv-svg"
          width={width}
          height={height}
          onPointerDown={() => setSelectedEdge(null)}
        >
          {/* edges (grow with playback; color = interaction heat, cold→hot) */}
          <g>
            {liveEdges.map((p) => {
              const pa = posOf(p.a);
              const pb = posOf(p.b);
              const hovered = hoverEdge === p.key;
              const selected = selectedEdge === p.key;
              const heat = Math.sqrt(p.total / maxPairTotal);
              const w = 1.5 + 6.5 * heat;
              const recency = Math.max(0, 1 - (frameIndex - p.last) / fadeWindow);
              const alpha = Math.min(1, 0.28 + 0.62 * recency + (hovered || selected ? 0.2 : 0));
              const isPrivate = p.priv > 0;
              const color = heatColor(heat);
              return (
                <g key={p.key}>
                  <line
                    className="nv-edge"
                    x1={pa.x}
                    y1={pa.y}
                    x2={pb.x}
                    y2={pb.y}
                    stroke={color}
                    strokeWidth={hovered || selected ? w + 1.5 : w}
                    strokeOpacity={alpha}
                    strokeLinecap="round"
                    pointerEvents="none"
                  />
                  {selected && (
                    <line
                      x1={pa.x}
                      y1={pa.y}
                      x2={pb.x}
                      y2={pb.y}
                      stroke={color}
                      strokeWidth={w + 6}
                      strokeOpacity={0.22}
                      strokeLinecap="round"
                      pointerEvents="none"
                    />
                  )}
                  {isPrivate && (
                    <g
                      transform={`translate(${(pa.x + pb.x) / 2}, ${(pa.y + pb.y) / 2})`}
                      opacity={Math.max(0.55, alpha)}
                      pointerEvents="none"
                    >
                      <circle r={8.5} className="nv-lock-back" />
                      <path
                        d="M -2.4 -1.4 v -0.9 a 2.4 2.4 0 0 1 4.8 0 v 0.9"
                        fill="none"
                        stroke="var(--ink-secondary)"
                        strokeWidth={1.4}
                      />
                      <rect
                        x={-3.4}
                        y={-1.4}
                        width={6.8}
                        height={5}
                        rx={1.3}
                        fill="var(--ink-secondary)"
                      />
                    </g>
                  )}
                  <line
                    className="nv-edge-hit"
                    x1={pa.x}
                    y1={pa.y}
                    x2={pb.x}
                    y2={pb.y}
                    stroke="transparent"
                    strokeWidth={Math.max(18, w + 12)}
                    pointerEvents="stroke"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedEdge((cur) => (cur === p.key ? null : p.key));
                    }}
                    onPointerEnter={(e) => {
                      setHoverEdge(p.key);
                      tooltip.show(e, edgeTip(p));
                    }}
                    onPointerMove={tooltip.move}
                    onPointerLeave={() => {
                      setHoverEdge(null);
                      tooltip.hide();
                    }}
                  />
                </g>
              );
            })}
          </g>

          {/* nodes (stable positions; drag to pin elsewhere) */}
          <g>
            {sim.agents.map((a) => {
              const p = posOf(a.id);
              const r = radii[a.id] ?? 26;
              const isLeader = frame.leaderId === a.id;
              const isActor = frame.agentId === a.id;
              const labelName =
                N > 14 && a.name.length > 9 ? `${a.name.slice(0, 8)}…` : a.name;
              const labelW = Math.max(38, labelName.length * labelFont * 0.62 + 16);
              return (
                <g
                  key={a.id}
                  className={`nv-node${dragId === a.id ? ' nv-dragging' : ''}`}
                  transform={`translate(${p.x}, ${p.y})`}
                  onPointerDown={(e) => onNodeDown(e, a.id)}
                  onPointerMove={(e) => onNodeMove(e, a.id)}
                  onPointerUp={onNodeUp}
                  onPointerCancel={onNodeUp}
                  onPointerEnter={(e) => {
                    if (!dragRef.current) tooltip.show(e, nodeTip(a.id));
                  }}
                  onPointerLeave={() => {
                    if (!dragRef.current) tooltip.hide();
                  }}
                >
                  {isActor && <circle r={r + 7} className="nv-actor-ring" />}
                  {/* paper ring + hairline so color marks sit cleanly on the light page */}
                  <circle className="nv-node-ring" r={r + 2} />
                  <circle className="nv-node-core" r={r} fill={a.color} />
                  {isLeader && (
                    <path
                      className="nv-crown-mark"
                      d="M -7 3.2 L -7 -2.6 L -3.6 0 L 0 -4.8 L 3.6 0 L 7 -2.6 L 7 3.2 Z"
                      transform={`translate(0, ${-r - 10})`}
                      fill={NV_GOLD}
                      stroke="rgba(88, 70, 40, 0.45)"
                      strokeWidth={1}
                    />
                  )}
                  <g transform={`translate(0, ${r + 9})`}>
                    <rect
                      className="nv-label-pill"
                      x={-labelW / 2}
                      width={labelW}
                      height={pillH}
                      rx={pillH / 2}
                    />
                    <text
                      className="nv-label-text"
                      y={pillH - 5}
                      textAnchor="middle"
                      fontSize={labelFont}
                    >
                      {labelName}
                    </text>
                  </g>
                </g>
              );
            })}
          </g>
        </svg>
      )}

      {/* edge legend / quiet-run note */}
      <div className="nv-legend">
        {sim.edges.length === 0 ? (
          <EmptyNote>No conversations in this run — the network stays quiet.</EmptyNote>
        ) : (
          <>
            <span className="nv-legend-item nv-legend-heat">
              <span>Fewer talks</span>
              <span className="nv-heat-bar" />
              <span>More talks</span>
            </span>
            <span className="nv-legend-item">
              <svg width={9} height={9} viewBox="-4.5 -4 9 9" aria-hidden="true">
                <path
                  d="M -2.4 -1.4 v -0.9 a 2.4 2.4 0 0 1 4.8 0 v 0.9"
                  fill="none"
                  stroke="var(--ink-secondary)"
                  strokeWidth={1.4}
                />
                <rect
                  x={-3.4}
                  y={-1.4}
                  width={6.8}
                  height={5}
                  rx={1.3}
                  fill="var(--ink-secondary)"
                />
              </svg>
              Had private talk
            </span>
            <span className="nv-legend-item nv-legend-hint">Click a line for details</span>
          </>
        )}
      </div>

      {/* side panel */}
      <aside className="panel-solid nv-side">
        {selectedPair && (
          <section className="nv-sec nv-sec-pinned">
            <div className="overline nv-pinned-head">
              <span>Interaction</span>
              <button
                className="btn nv-pin-close"
                onClick={() => setSelectedEdge(null)}
                aria-label="Close"
              >
                ×
              </button>
            </div>
            <div className="nv-pinned-pair">
              <AgentTag agent={sim.agentsById[selectedPair.a]} />
              <span className="nv-tip-sep">↔</span>
              <AgentTag agent={sim.agentsById[selectedPair.b]} />
            </div>
            <div className="nv-tip-row">
              <span>Total exchanges</span>
              <b>{selectedPair.total}</b>
            </div>
            <div className="nv-tip-row">
              <span>Public</span>
              <b>{selectedPair.total - selectedPair.priv}</b>
            </div>
            <div className="nv-tip-row">
              <span>Private</span>
              <b>{selectedPair.priv}</b>
            </div>
            <div className="nv-bar-track nv-thin">
              <div
                className="nv-bar"
                style={{
                  width: `${(selectedPair.total / maxPairTotal) * 100}%`,
                  background: heatColor(Math.sqrt(selectedPair.total / maxPairTotal)),
                }}
              />
            </div>
          </section>
        )}
        <section className="nv-sec">
          <div className="overline">
            {election ? `Election · Round ${election.round}` : 'Election'}
          </div>
          {election ? (
            <>
              <div className="nv-winner">
                <AgentTag agent={sim.agentsById[election.winner]} />
                <CrownGlyph size={13} />
                <span className="nv-winner-note">wins</span>
              </div>
              {voteEntries.length > 0 && (
                <div className="nv-votes">
                  {voteEntries.map(([cand, v]) => (
                    <div key={cand} className="nv-vote-row">
                      <AgentTag agent={sim.agentsById[cand]} />
                      <div className="nv-bar-track">
                        <div
                          className="nv-bar"
                          style={{
                            width: `${(v / maxVotes) * 100}%`,
                            background: sim.agentsById[cand]?.color ?? 'var(--ink-faint)',
                          }}
                        />
                      </div>
                      <span className="nv-bar-val">{v}</span>
                    </div>
                  ))}
                </div>
              )}
              {voterRows.length > 0 && (
                <div className="nv-voters">
                  {voterRows.map(([voter, cand]) => (
                    <div key={voter} className="nv-voter-row">
                      <AgentTag agent={sim.agentsById[voter]} />
                      <span className="nv-voter-arrow">→</span>
                      <AgentTag agent={sim.agentsById[cand]} />
                    </div>
                  ))}
                </div>
              )}
              {election.acceptanceMessage?.trim() && (
                <AcceptanceQuote
                  key={election.round}
                  text={election.acceptanceMessage.trim()}
                />
              )}
            </>
          ) : (
            <EmptyNote>No election yet — a leader emerges in the election phase.</EmptyNote>
          )}
        </section>

        <section className="nv-sec">
          <div className="overline">Centrality</div>
          {ranked.length > 0 ? (
            <div className="nv-central">
              {ranked.map(({ agent, v }) => (
                <div key={agent.id} className="nv-central-row">
                  <AgentTag agent={agent} />
                  <div className="nv-bar-track nv-thin">
                    <div
                      className="nv-bar"
                      style={{ width: `${(v / maxC) * 100}%`, background: agent.color }}
                    />
                  </div>
                  <span className="nv-bar-val">{v.toFixed(2)}</span>
                </div>
              ))}
            </div>
          ) : (
            <EmptyNote>Centrality lands when a round completes.</EmptyNote>
          )}
        </section>
      </aside>

      <TooltipLayer tip={tooltip.tip} />
    </div>
  );
}

/** Leader acceptance speech: clamped to 4 lines with a Read more toggle. */
function AcceptanceQuote({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <>
      <blockquote className="nv-quote" title={text}>
        <span className={expanded ? undefined : 'nv-quote-text'}>“{text}”</span>
      </blockquote>
      {text.length > 240 && (
        <button className="btn nv-more" onClick={() => setExpanded((v) => !v)}>
          {expanded ? 'Show less' : 'Read more'}
        </button>
      )}
    </>
  );
}
