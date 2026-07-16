/** WorldView — React shell for the Phaser village scene.
 * Fills its parent (.world-stage, position:relative). React only mounts and
 * unmounts the game; all playback state flows into the scene through
 * imperative useVizStore.subscribe calls inside WorldScene. */

import { useEffect, useRef, useState } from 'react';
import Phaser from 'phaser';
import { WorldScene } from './WorldScene';
import './world.css';

export function WorldView() {
  const hostRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const game = new Phaser.Game({
      type: Phaser.AUTO,
      parent: host,
      width: Math.max(host.clientWidth, 8),
      height: Math.max(host.clientHeight, 8),
      backgroundColor: '#64a42c', // COLORS.grass — LPC lush grass fill
      banner: false,
      scale: { mode: Phaser.Scale.NONE },
      scene: [WorldScene],
    });

    let disposed = false;
    const ro = new ResizeObserver(() => {
      if (disposed || !game.isBooted) return;
      game.scale.resize(Math.max(host.clientWidth, 8), Math.max(host.clientHeight, 8));
    });
    ro.observe(host);

    return () => {
      // StrictMode double-mount guard: each effect run owns exactly one game.
      // If unmount races the async boot, defer destroy(true) until ready so
      // Phaser never tears down a half-booted instance.
      disposed = true;
      ro.disconnect();
      if (game.isBooted) game.destroy(true);
      else game.events.once('ready', () => game.destroy(true));
    };
  }, []);

  return (
    <div className="wv-root">
      <div ref={hostRef} className="wv-host" />
      <WorldLegend />
    </div>
  );
}

/** Bottom-left key for the scene's glyphs; collapses to a "?" chip. */
function WorldLegend() {
  const [open, setOpen] = useState(true);

  if (!open) {
    return (
      <button
        className="wv-legend-chip"
        onClick={() => setOpen(true)}
        aria-label="Show world legend"
        title="World legend"
      >
        ?
      </button>
    );
  }

  return (
    <div className="wv-legend panel">
      <div className="wv-legend-head">
        <span className="overline">Legend</span>
        <button
          className="wv-legend-close"
          onClick={() => setOpen(false)}
          aria-label="Collapse legend"
        >
          <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
            <path d="M1.5 1.5 L8.5 8.5 M8.5 1.5 L1.5 8.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
          </svg>
        </button>
      </div>
      <ul className="wv-legend-list">
        <li>
          <svg className="wv-legend-glyph" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M3 11.5 L3 5 L6 8 L8 4 L10 8 L13 5 L13 11.5 Z" fill="#b07b00" />
            <rect x="3" y="11.5" width="10" height="1.8" fill="#8a5f00" />
          </svg>
          <span>Crown — current leader</span>
        </li>
        <li>
          <svg className="wv-legend-glyph" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
            <ellipse cx="8" cy="8" rx="6" ry="4.2" fill="none" stroke="#c2543a" strokeWidth="1.6" />
            <circle cx="8" cy="8" r="2.2" fill="#c2543a" />
          </svg>
          <span>Ground ring — acting now</span>
        </li>
        <li>
          <svg className="wv-legend-glyph" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M5 7.5 V5.5 a3 3 0 0 1 6 0 v2" fill="none" stroke="#5c5346" strokeWidth="1.5" />
            <rect x="4" y="7.5" width="8" height="6" rx="1.5" fill="#5c5346" />
          </svg>
          <span>Lock — private channel</span>
        </li>
        <li>
          <svg className="wv-legend-glyph" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M8 2.5 L8 9.5" stroke="#c22f2f" strokeWidth="2.4" strokeLinecap="round" />
            <circle cx="8" cy="13" r="1.4" fill="#c22f2f" />
          </svg>
          <span>Red ! — rule violation</span>
        </li>
      </ul>
    </div>
  );
}
