/** Shared primitives for the network module (NetworkView + TimelineView):
 * pointer-following tooltip, size observer, agent tags, glyphs, formatting. */
import { useCallback, useLayoutEffect, useState } from 'react';
import type { ReactNode, RefObject } from 'react';
import type { AgentInfo } from '../../data/types';
import './shared.css';

/** Amber reserved for election-flavored marks (crown, nominate/vote ticks).
 * Deep enough to hold on paper surfaces — matches --status-warning. */
export const NV_GOLD = '#b07b00';

/** Hut-brown reserved for private-channel accents (membership bands, private
 * tick rings). Mirrors --nv-private in timeline.css — never violet, which is
 * now agent slot 5. */
export const NV_PRIVATE = '#8b693f';

/* ---------------- heat scale (edge weight → cold/hot color) ---------------- */

/** Three-stop cold→hot ramp: muted steel-blue (quiet pair) through warm amber
 * to a saturated red (heaviest pair). Monotonic in both lightness and chroma
 * so intensity reads correctly even if hue alone is hard to see. */
const HEAT_STOPS: Array<[number, string]> = [
  [0, '#8fa3c2'],
  [0.5, '#d99a45'],
  [1, '#c23a2b'],
];

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function rgbToHex(r: number, g: number, b: number): string {
  const c = (v: number) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

/** Map a 0..1 intensity to a color on the cold→hot ramp. */
export function heatColor(t: number): string {
  const x = Math.max(0, Math.min(1, t));
  let i = 0;
  while (i < HEAT_STOPS.length - 2 && x > HEAT_STOPS[i + 1][0]) i++;
  const [t0, c0] = HEAT_STOPS[i];
  const [t1, c1] = HEAT_STOPS[i + 1];
  const lt = t1 === t0 ? 0 : (x - t0) / (t1 - t0);
  const [r0, g0, b0] = hexToRgb(c0);
  const [r1, g1, b1] = hexToRgb(c1);
  return rgbToHex(r0 + (r1 - r0) * lt, g0 + (g1 - g0) * lt, b0 + (b1 - b0) * lt);
}

/* ---------------- size observer ---------------- */

export function useSize(ref: RefObject<HTMLElement | null>): {
  width: number;
  height: number;
} {
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      setSize((s) =>
        Math.abs(s.width - r.width) < 0.5 && Math.abs(s.height - r.height) < 0.5
          ? s
          : { width: r.width, height: r.height }
      );
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return size;
}

/* ---------------- tooltip ---------------- */

export interface TipPoint {
  clientX: number;
  clientY: number;
}

export interface TooltipState {
  x: number;
  y: number;
  content: ReactNode;
}

export interface TooltipApi {
  tip: TooltipState | null;
  show: (e: TipPoint, content: ReactNode) => void;
  move: (e: TipPoint) => void;
  hide: () => void;
}

export function useTooltip(): TooltipApi {
  const [tip, setTip] = useState<TooltipState | null>(null);
  const show = useCallback((e: TipPoint, content: ReactNode) => {
    setTip({ x: e.clientX, y: e.clientY, content });
  }, []);
  const move = useCallback((e: TipPoint) => {
    setTip((t) => (t ? { ...t, x: e.clientX, y: e.clientY } : t));
  }, []);
  const hide = useCallback(() => setTip(null), []);
  return { tip, show, move, hide };
}

/** Fixed-position tooltip that follows the pointer and flips near edges. */
export function TooltipLayer({ tip }: { tip: TooltipState | null }) {
  if (!tip) return null;
  const flipX = tip.x > window.innerWidth - 300;
  const flipY = tip.y > window.innerHeight - 190;
  return (
    <div
      className="panel nv-tooltip"
      style={{
        left: tip.x + (flipX ? -14 : 14),
        top: tip.y + (flipY ? -12 : 16),
        transform: `translate(${flipX ? '-100%' : '0'}, ${flipY ? '-100%' : '0'})`,
      }}
    >
      {tip.content}
    </div>
  );
}

/* ---------------- agent tag (dot + name, always together) ---------------- */

export function AgentTag({ agent }: { agent?: AgentInfo }) {
  if (!agent) return <span className="nv-agent-name nv-unknown">—</span>;
  return (
    <span className="nv-agent-tag">
      <span className="dot" style={{ background: agent.color }} />
      <span className="nv-agent-name">{agent.name}</span>
    </span>
  );
}

/* ---------------- glyphs ---------------- */

export function CrownGlyph({ size = 12 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size * 0.78}
      viewBox="0 0 14 11"
      aria-label="leader"
      className="nv-crown-glyph"
    >
      <path
        d="M1.5 10 L1.5 3.4 L4.6 5.9 L7 1.2 L9.4 5.9 L12.5 3.4 L12.5 10 Z"
        fill={NV_GOLD}
      />
    </svg>
  );
}

/* ---------------- designed empty state ---------------- */

export function EmptyNote({ children }: { children: ReactNode }) {
  return (
    <div className="nv-empty">
      <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
        <circle
          cx="7"
          cy="7"
          r="5.4"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.2"
          strokeDasharray="2.4 2.7"
        />
      </svg>
      <span>{children}</span>
    </div>
  );
}

/* ---------------- misc helpers ---------------- */

const PHASE_LABELS: Record<string, string> = {
  free_interaction: 'Free talk',
  election: 'Election',
  harvesting: 'Harvest',
};

export function phaseLabel(name: string): string {
  return (
    PHASE_LABELS[name] ??
    name.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
  );
}

/** Count of values <= x in an ascending-sorted array (binary search). */
export function countLE(sorted: number[], x: number): number {
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid] <= x) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export function snippet(s: string, n = 96): string {
  return s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s;
}
