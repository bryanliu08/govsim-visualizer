/** TopBar — glass app header: wordmark + run breadcrumb, segmented view
 * switcher with sliding indicator, mini pool gauge, catalog toggle, load. */

import { useEffect, useRef } from 'react';
import { useVizStore, useCurrentFrame } from '../../state/store';
import type { ViewId } from '../../state/store';
import { formatFish, humanizePhase, loadSimulationFile, poolStatus } from './chromeShared';
import { IconSidebar, IconUpload } from './icons';
import './topbar.css';

const VIEWS: { id: ViewId; label: string }[] = [
  { id: 'world', label: 'World' },
  { id: 'metrics', label: 'Metrics' },
  { id: 'network', label: 'Network' },
  { id: 'timeline', label: 'Timeline' },
];

export function TopBar() {
  const view = useVizStore((s) => s.view);
  const setView = useVizStore((s) => s.setView);
  const fileName = useVizStore((s) => s.fileName);
  const catalogOpen = useVizStore((s) => s.catalogOpen);
  const setCatalogOpen = useVizStore((s) => s.setCatalogOpen);
  const sim = useVizStore((s) => s.sim);
  const loadError = useVizStore((s) => s.loadError);
  const frame = useCurrentFrame();
  const inputRef = useRef<HTMLInputElement>(null);

  // A failed load attempt while a sim is already open surfaces as a transient toast.
  useEffect(() => {
    if (!loadError) return;
    const t = setTimeout(() => useVizStore.setState({ loadError: null }), 5000);
    return () => clearTimeout(t);
  }, [loadError]);

  const activeIdx = Math.max(
    0,
    VIEWS.findIndex((v) => v.id === view)
  );

  const capacity = sim?.carryingCapacity ?? 0;
  const pool = frame?.pool ?? 0;
  const poolFrac = capacity > 0 ? Math.max(0, Math.min(1, pool / capacity)) : 0;
  const status = poolStatus(pool, capacity);

  return (
    <header className="ch-top hairline-bottom">
      <div className="ch-top-left">
        <span className="ch-top-wordmark">GovSim</span>
        {fileName && (
          <span className="ch-top-file" title={`Loaded run: ${fileName}`}>
            {fileName}
          </span>
        )}
        {frame && (
          <span className="ch-top-crumb" key={`${frame.round}-${frame.globalPhaseIdx}`}>
            <span className="ch-top-crumb-sep">·</span>
            Round {frame.round} <span className="ch-top-crumb-sep">·</span>{' '}
            {humanizePhase(frame.phaseName)}
          </span>
        )}
      </div>

      <nav className="ch-top-seg panel-solid" aria-label="View switcher">
        <span
          className="ch-top-seg-indicator"
          style={{ transform: `translateX(${activeIdx * 100}%)` }}
        />
        {VIEWS.map((v, i) => (
          <button
            key={v.id}
            className={`ch-top-seg-btn ${view === v.id ? 'is-active' : ''}`}
            title={`${v.label} — press ${i + 1}`}
            onClick={() => setView(v.id)}
          >
            {v.label}
          </button>
        ))}
      </nav>

      <div className="ch-top-right">
        {frame && (
          <div
            className={`ch-top-pool is-${status}`}
            title={`Lake pool: ${formatFish(pool)} of ${formatFish(capacity)} fish`}
          >
            <span className="ch-top-pool-label overline">Pool</span>
            <span className="ch-top-pool-track">
              <span
                className="ch-top-pool-fill"
                style={{ width: `${Math.max(poolFrac * 100, pool > 0 ? 3 : 0)}%` }}
              />
            </span>
            <span className="ch-top-pool-pct">{Math.round(poolFrac * 100)}%</span>
          </div>
        )}
        {view === 'world' && (
          <button
            className={`btn icon ch-top-toggle ${catalogOpen ? 'is-active' : ''}`}
            title={catalogOpen ? 'Hide conversation catalog' : 'Show conversation catalog'}
            aria-pressed={catalogOpen}
            onClick={() => setCatalogOpen(!catalogOpen)}
          >
            <IconSidebar size={15} />
          </button>
        )}
        <button className="btn ch-top-load" onClick={() => inputRef.current?.click()}>
          <IconUpload size={14} />
          Load file
        </button>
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
      </div>

      {loadError && sim && (
        <div className="ch-top-toast" role="alert">
          {loadError}
        </div>
      )}
    </header>
  );
}
