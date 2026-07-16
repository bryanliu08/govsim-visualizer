import type { ReactNode } from 'react';

/** Card header: overline title + optional subtitle, optional right slot (legend). */
export function CardHead({
  title,
  sub,
  right,
}: {
  title: string;
  sub?: string;
  right?: ReactNode;
}) {
  return (
    <header className="mv-card-head">
      <div className="mv-card-head-text">
        <span className="overline">{title}</span>
        {sub && <span className="mv-card-sub">{sub}</span>}
      </div>
      {right}
    </header>
  );
}

/** Legend — always rendered for ≥2 series; dot + name in ink text. */
export function Legend({ items }: { items: { color: string; label: string }[] }) {
  return (
    <div className="mv-legend">
      {items.map((it) => (
        <span key={it.label} className="mv-legend-item">
          <span className="dot" style={{ background: it.color }} />
          {it.label}
        </span>
      ))}
    </div>
  );
}

/** Horizontal gridlines (1px solid --grid), baseline in --axis, ticks at left. */
export function YAxis({
  ticks,
  y,
  x0,
  x1,
  format,
}: {
  ticks: number[];
  y: (v: number) => number;
  x0: number;
  x1: number;
  format: (v: number) => string;
}) {
  return (
    <g>
      {ticks.map((t) => (
        <g key={t}>
          <line
            x1={x0}
            x2={x1}
            y1={y(t)}
            y2={y(t)}
            stroke={t === 0 ? 'var(--axis)' : 'var(--grid)'}
            strokeWidth={1}
            shapeRendering="crispEdges"
          />
          <text className="mv-tick" x={x0 - 8} y={y(t) + 3} textAnchor="end">
            {format(t)}
          </text>
        </g>
      ))}
    </g>
  );
}

/** Designed empty state — never blank space. */
export function EmptyNote({
  title,
  sub,
  height,
  kind = 'check',
}: {
  title: string;
  sub?: string;
  height: number;
  kind?: 'check' | 'equal';
}) {
  return (
    <div className="mv-empty" style={{ height }}>
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="12" cy="12" r="9" stroke="var(--ink-faint)" strokeWidth="1.5" />
        {kind === 'check' ? (
          <path
            d="M8.4 12.2l2.4 2.4 4.8-5"
            stroke="var(--ink-muted)"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ) : (
          <path
            d="M8.5 10.2h7M8.5 13.8h7"
            stroke="var(--ink-muted)"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        )}
      </svg>
      <span className="mv-empty-title">{title}</span>
      {sub && <span className="mv-empty-sub">{sub}</span>}
    </div>
  );
}
