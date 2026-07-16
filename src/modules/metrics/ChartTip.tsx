import type { CSSProperties, ReactNode } from 'react';
import { clamp } from './chartMath';

export interface TipState {
  x: number;
  y: number;
  body: ReactNode;
}

/** Paper-panel tooltip that follows the pointer, flipped/clamped to chart bounds. */
export function ChartTip({
  tip,
  width,
  height,
}: {
  tip: TipState | null;
  width: number;
  height: number;
}) {
  if (!tip) return null;
  const flipX = tip.x > width * 0.58;
  const flipY = tip.y > height * 0.55;
  const style: CSSProperties = {
    left: clamp(tip.x, 6, Math.max(6, width - 6)),
    top: clamp(tip.y, 6, Math.max(6, height - 6)),
    transform: `translate(${flipX ? 'calc(-100% - 12px)' : '12px'}, ${
      flipY ? 'calc(-100% - 10px)' : '12px'
    })`,
  };
  return (
    <div className="panel mv-tip" style={style}>
      {tip.body}
    </div>
  );
}

/** One tooltip row: series key + label, value leading (strong, tabular). */
export function TipRow({
  color,
  kind = 'line',
  label,
  value,
}: {
  color?: string;
  kind?: 'line' | 'dot' | 'rect';
  label: ReactNode;
  value: ReactNode;
}) {
  return (
    <div className="mv-tip-row">
      {color != null && (
        <span className={`mv-tip-key mv-tip-key--${kind}`} style={{ background: color }} />
      )}
      <span className="mv-tip-label">{label}</span>
      <span className="mv-tip-val">{value}</span>
    </div>
  );
}
