/** Categorical palette (light-surface steps), validated with the dataviz
 * six-checks validator against the paper chart surface #fdfaf3 — all checks
 * pass (worst adjacent CVD ΔE 24.2). Three slots (aqua, yellow, magenta) sit
 * below 3:1 contrast on the light surface; the relief rule applies and is met
 * by design: agents are always direct-labeled by name wherever their color
 * appears.
 *
 * Slot order is the CVD-safety mechanism — assign in fixed order, never cycle,
 * never reshuffle when filtering. `color` is the chart/data mark color;
 * `glow` is a deeper same-hue step used in the Phaser scene for sprite
 * outlines/shading where marks sit on bright grass.
 */
export const AGENT_PALETTE: { color: string; glow: string }[] = [
  { color: '#2a78d6', glow: '#1c5cab' }, // blue
  { color: '#1baf7a', glow: '#0e8158' }, // aqua
  { color: '#eda100', glow: '#b07b00' }, // yellow
  { color: '#008300', glow: '#005c00' }, // green
  { color: '#4a3aa7', glow: '#372b80' }, // violet
  { color: '#e34948', glow: '#b23231' }, // red
  { color: '#e87ba4', glow: '#c2517d' }, // magenta
  { color: '#eb6834', glow: '#bc4c1e' }, // orange
];

/** Agents beyond 8 fold into gray — never generate a 9th hue. */
export const OVERFLOW_AGENT = { color: '#8a7f6d', glow: '#5c5346' };

export function paletteSlot(i: number): { color: string; glow: string } {
  return i < AGENT_PALETTE.length ? AGENT_PALETTE[i] : OVERFLOW_AGENT;
}

/** Status colors — reserved for state, never for series identity.
 * Tuned for the light surface (warning/serious darkened to hold contrast). */
export const STATUS = {
  good: '#0ca30c',
  warning: '#b07b00',
  serious: '#c05621',
  critical: '#c22f2f',
} as const;

/** Significance label -> annotation accent for badges/filters/markers.
 * Deliberately a DESATURATED, darker ramp — a visibly lower saturation class
 * than the agent palette, sharing no hex with any agent color or glow step,
 * so event markers never read as agent identity. Chips/pills carry text
 * labels wherever taxonomy must be told apart. `betrayal` reuses
 * STATUS.critical (state, not identity). Labels not listed fall back to
 * `neutral`. Keep 6-digit hex — callers append alpha suffixes and parse to int. */
export const SIGNIFICANCE_COLORS: Record<string, string> = {
  alliance: '#4e8a72', // desaturated sage-teal
  deal: '#94793a', // desaturated sand
  collusion: '#8a63a0', // desaturated orchid (~285°, unused by agent slots)
  betrayal: '#c22f2f', // = STATUS.critical
  economic: '#5f7796', // desaturated slate-blue
  neutral: '#8a7f6d',
};

export function significanceColor(label: string | null | undefined): string {
  if (!label) return SIGNIFICANCE_COLORS.neutral;
  return SIGNIFICANCE_COLORS[label] ?? SIGNIFICANCE_COLORS.neutral;
}
