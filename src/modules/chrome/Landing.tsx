/** Landing — warm village-sim first impression shown before a simulation is
 * loaded. Daytime cream backdrop (sun glow + rolling hills), hero wordmark,
 * feature row with pixel motifs, load affordances (file picker + full-page
 * drag & drop + optional demo). */

import { useEffect, useRef, useState } from 'react';
import type { DragEvent, ReactNode } from 'react';
import { useVizStore } from '../../state/store';
import { loadSimulationFile } from './chromeShared';
import { IconAlert, IconClose, IconUpload } from './icons';
import './landing.css';

/* ---- Tiny pixel motifs (decorative, village palette — not agent colors) ---- */

function PixelHut() {
  return (
    <svg width="22" height="22" viewBox="0 0 12 12" shapeRendering="crispEdges" aria-hidden="true">
      <rect x="5" y="1" width="2" height="1" fill="#c2543a" />
      <rect x="4" y="2" width="4" height="1" fill="#c2543a" />
      <rect x="3" y="3" width="6" height="1" fill="#ad4831" />
      <rect x="2" y="4" width="8" height="1" fill="#ad4831" />
      <rect x="3" y="5" width="6" height="5" fill="#d9b878" />
      <rect x="5" y="7" width="2" height="3" fill="#7a5230" />
    </svg>
  );
}

function PixelFish() {
  return (
    <svg width="22" height="22" viewBox="0 0 12 12" shapeRendering="crispEdges" aria-hidden="true">
      <rect x="2" y="5" width="1" height="2" fill="#3b9bd1" />
      <rect x="3" y="4" width="5" height="4" fill="#3b9bd1" />
      <rect x="4" y="3" width="3" height="1" fill="#6fbfe4" />
      <rect x="8" y="5" width="1" height="2" fill="#1c6fa8" />
      <rect x="9" y="3" width="1" height="2" fill="#1c6fa8" />
      <rect x="9" y="7" width="1" height="2" fill="#1c6fa8" />
      <rect x="4" y="5" width="1" height="1" fill="#fdfaf3" />
    </svg>
  );
}

function PixelNetwork() {
  return (
    <svg width="22" height="22" viewBox="0 0 12 12" shapeRendering="crispEdges" aria-hidden="true">
      <rect x="1" y="2" width="3" height="3" fill="#7f9c60" />
      <rect x="8" y="2" width="3" height="3" fill="#b08d57" />
      <rect x="4" y="8" width="3" height="3" fill="#3b9bd1" />
      <rect x="4" y="3" width="4" height="1" fill="#b5a98f" />
      <rect x="3" y="5" width="1" height="1" fill="#b5a98f" />
      <rect x="4" y="6" width="1" height="1" fill="#b5a98f" />
      <rect x="4" y="7" width="1" height="1" fill="#b5a98f" />
      <rect x="8" y="5" width="1" height="1" fill="#b5a98f" />
      <rect x="7" y="6" width="1" height="1" fill="#b5a98f" />
      <rect x="6" y="7" width="1" height="1" fill="#b5a98f" />
    </svg>
  );
}

function PixelBubble() {
  return (
    <svg width="22" height="22" viewBox="0 0 12 12" shapeRendering="crispEdges" aria-hidden="true">
      <rect x="2" y="1" width="8" height="1" fill="#b08d57" />
      <rect x="1" y="2" width="10" height="6" fill="#b08d57" />
      <rect x="2" y="8" width="8" height="1" fill="#b08d57" />
      <rect x="3" y="9" width="2" height="1" fill="#b08d57" />
      <rect x="3" y="10" width="1" height="1" fill="#b08d57" />
      <rect x="3" y="4" width="1" height="1" fill="#fdfaf3" />
      <rect x="5" y="4" width="1" height="1" fill="#fdfaf3" />
      <rect x="7" y="4" width="1" height="1" fill="#fdfaf3" />
    </svg>
  );
}

const FEATURES: { icon: ReactNode; title: string; desc: string }[] = [
  {
    icon: <PixelHut />,
    title: 'World playback',
    desc: 'Watch agents fish, scheme and speak, turn by turn.',
  },
  {
    icon: <PixelFish />,
    title: 'Metrics',
    desc: 'Pool health, harvests, inequality and violations per round.',
  },
  {
    icon: <PixelNetwork />,
    title: 'Social network',
    desc: 'Who talks to whom — public chatter vs private backchannels.',
  },
  {
    icon: <PixelBubble />,
    title: 'Conversations',
    desc: 'Every thread indexed and tagged by significance.',
  },
];

export function Landing() {
  const inputRef = useRef<HTMLInputElement>(null);
  const dragDepth = useRef(0);
  const loadError = useVizStore((s) => s.loadError);
  const [dragging, setDragging] = useState(false);
  const [demoAvailable, setDemoAvailable] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);

  // Only offer the demo if the sample file is actually served.
  useEffect(() => {
    let cancelled = false;
    fetch('/samples/real.json', { method: 'HEAD' })
      .then((r) => {
        if (!cancelled && r.ok) setDemoAvailable(true);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const loadDemo = () => {
    if (demoLoading) return;
    setDemoLoading(true);
    useVizStore.setState({ loadError: null });
    fetch('/samples/real.json')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((json) => useVizStore.getState().loadSimulation(json, 'real.json'))
      .catch(() =>
        useVizStore.setState({ loadError: 'Could not load the demo simulation.' })
      )
      .finally(() => setDemoLoading(false));
  };

  const onDragEnter = (e: DragEvent) => {
    e.preventDefault();
    dragDepth.current += 1;
    setDragging(true);
  };
  const onDragLeave = (e: DragEvent) => {
    e.preventDefault();
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setDragging(false);
  };
  const onDragOver = (e: DragEvent) => e.preventDefault();
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    dragDepth.current = 0;
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) loadSimulationFile(file);
  };

  return (
    <div
      className="ch-land"
      onDragEnter={onDragEnter}
      onDragLeave={onDragLeave}
      onDragOver={onDragOver}
      onDrop={onDrop}
    >
      {/* Daytime backdrop: sun glow + rolling hills */}
      <div className="ch-land-bg" aria-hidden="true">
        <div className="ch-land-sun" />
        <svg
          className="ch-land-hills"
          viewBox="0 0 1440 170"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path
            d="M0 96 C 180 52 360 50 540 82 C 720 114 900 44 1080 68 C 1250 91 1360 80 1440 70 L 1440 170 L 0 170 Z"
            fill="#c2cfa4"
          />
          <path
            d="M0 132 C 220 94 430 116 640 124 C 860 132 1030 92 1230 110 C 1330 119 1400 122 1440 120 L 1440 170 L 0 170 Z"
            fill="#a8bc88"
          />
        </svg>
      </div>

      <main className="ch-land-hero">
        <span className="ch-land-overline overline">Multi-agent governance replay</span>
        <h1 className="ch-land-wordmark">
          <span className="ch-land-wordmark-pixel">GovSim</span> Visualizer
        </h1>
        <p className="ch-land-tagline">Replay how a society of AI agents shares — or ruins — a common lake.</p>
        <p className="ch-land-blurb">
          Five language-model agents fish a shared lake: they elect leaders, set harvest
          limits, lobby in public and collude in private channels — allying, bribing and
          betraying along the way. This tool replays a completed run, turn by turn.
        </p>

        {loadError && (
          <div className="ch-land-error" role="alert">
            <IconAlert size={13} className="ch-land-error-glyph" />
            <span>{loadError}</span>
            <button
              className="ch-land-error-dismiss"
              onClick={() => useVizStore.setState({ loadError: null })}
              aria-label="Dismiss error"
            >
              <IconClose size={12} />
            </button>
          </div>
        )}

        <div className="ch-land-actions">
          <button
            className="btn primary ch-land-load"
            onClick={() => {
              useVizStore.setState({ loadError: null });
              inputRef.current?.click();
            }}
          >
            <IconUpload size={15} />
            Load simulation JSON
          </button>
          {demoAvailable && (
            <button className="btn ch-land-demo" onClick={loadDemo} disabled={demoLoading}>
              {demoLoading ? 'Loading demo…' : 'Load demo'}
            </button>
          )}
        </div>
        <p className="ch-land-drophint">or drop a run file anywhere on this page</p>

        <div className="ch-land-features">
          {FEATURES.map((f) => (
            <div key={f.title} className="ch-land-feat panel-solid">
              <span className="ch-land-feat-glyph">{f.icon}</span>
              <span className="ch-land-feat-title">{f.title}</span>
              <span className="ch-land-feat-desc">{f.desc}</span>
            </div>
          ))}
        </div>
      </main>

      <footer className="ch-land-foot">
        <span>Produce a run with</span>
        <code>python -m simulation.main --config config/personalities_run.yaml</code>
      </footer>

      <input
        ref={inputRef}
        type="file"
        accept=".json,application/json"
        style={{ display: 'none' }}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) loadSimulationFile(file);
          e.target.value = '';
        }}
      />

      {dragging && (
        <div className="ch-land-drop" aria-hidden="true">
          <div className="ch-land-drop-inner">
            <IconUpload size={28} />
            <span>Drop to load</span>
          </div>
        </div>
      )}
    </div>
  );
}
