/** Chart math + formatting helpers shared by the metrics charts. */

export function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

const INT = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const NUM = new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 });

/** Thousands-comma'd integer. */
export function fmtInt(n: number): string {
  return INT.format(n);
}

/** Thousands-comma'd number, up to 3 decimals (trailing zeros trimmed). */
export function fmtNum(n: number): string {
  return NUM.format(n);
}

/** Clean round-number ticks from 0 to just past maxValue. */
export function niceTicks(maxValue: number, targetCount = 4): number[] {
  if (!(maxValue > 0)) return [0, 1];
  const rawStep = maxValue / targetCount;
  const mag = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const norm = rawStep / mag;
  const step =
    (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * mag;
  const top = Math.ceil(maxValue / step - 1e-9) * step;
  const ticks: number[] = [];
  for (let v = 0; v <= top + step * 1e-6; v += step) {
    ticks.push(Math.round(v * 1e6) / 1e6);
  }
  return ticks;
}

/** Gini coefficient of a set of holdings (0 = equal, 1 = concentrated). */
export function gini(values: number[]): number {
  const n = values.length;
  if (n === 0) return 0;
  const total = values.reduce((a, b) => a + b, 0);
  if (total <= 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  let weighted = 0;
  for (let i = 0; i < n; i++) weighted += sorted[i] * (i + 1);
  return (2 * weighted) / (n * total) - (n + 1) / n;
}

export interface Pt {
  x: number;
  y: number;
}

export function linePath(pts: Pt[]): string {
  if (pts.length === 0) return '';
  let d = `M${pts[0].x.toFixed(2)},${pts[0].y.toFixed(2)}`;
  for (let i = 1; i < pts.length; i++) {
    d += `L${pts[i].x.toFixed(2)},${pts[i].y.toFixed(2)}`;
  }
  return d;
}

export function areaPath(pts: Pt[], baselineY: number): string {
  if (pts.length === 0) return '';
  const last = pts[pts.length - 1];
  return `${linePath(pts)}L${last.x.toFixed(2)},${baselineY.toFixed(2)}L${pts[0].x.toFixed(
    2
  )},${baselineY.toFixed(2)}Z`;
}

/** Vertical bar: 4px-rounded at the data end (top), square at the baseline. */
export function barPath(x: number, yTop: number, w: number, h: number, r = 4): string {
  const rr = Math.min(r, w / 2, h);
  const yb = yTop + h;
  return (
    `M${x.toFixed(2)},${yb.toFixed(2)}` +
    `L${x.toFixed(2)},${(yTop + rr).toFixed(2)}` +
    `Q${x.toFixed(2)},${yTop.toFixed(2)} ${(x + rr).toFixed(2)},${yTop.toFixed(2)}` +
    `L${(x + w - rr).toFixed(2)},${yTop.toFixed(2)}` +
    `Q${(x + w).toFixed(2)},${yTop.toFixed(2)} ${(x + w).toFixed(2)},${(yTop + rr).toFixed(2)}` +
    `L${(x + w).toFixed(2)},${yb.toFixed(2)}Z`
  );
}

export function prettyPhase(name: string): string {
  const s = name.replace(/_/g, ' ');
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Pointer position relative to the SVG the event target lives in. */
export function svgPoint(e: {
  clientX: number;
  clientY: number;
  currentTarget: Element;
}): Pt {
  const el = e.currentTarget as Element & { ownerSVGElement?: SVGSVGElement | null };
  const svg = el.ownerSVGElement ?? el;
  const r = svg.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
}
