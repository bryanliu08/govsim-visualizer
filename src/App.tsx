import { useEffect } from 'react';
import { useVizStore } from './state/store';
import { PlaybackController } from './state/PlaybackController';
import { Landing } from './modules/chrome/Landing';
import { TopBar } from './modules/chrome/TopBar';
import { PlaybackBar } from './modules/chrome/PlaybackBar';
import { HUD } from './modules/chrome/HUD';
import { WorldView } from './modules/world/WorldView';
import { MetricsView } from './modules/metrics/MetricsView';
import { NetworkView } from './modules/network/NetworkView';
import { TimelineView } from './modules/network/TimelineView';
import { ConversationSidebar } from './modules/conversations/ConversationSidebar';
import { TranscriptModal } from './modules/conversations/TranscriptModal';
import './App.css';

export default function App() {
  const sim = useVizStore((s) => s.sim);
  const view = useVizStore((s) => s.view);
  const openThreadId = useVizStore((s) => s.openThreadId);
  const catalogOpen = useVizStore((s) => s.catalogOpen);

  // Global keyboard shortcuts.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const s = useVizStore.getState();
      if (!s.sim) return;
      const target = e.target as HTMLElement;
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') return;
      if (e.key === ' ') {
        e.preventDefault();
        s.togglePlay();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        s.stepForward();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        s.stepBack();
      } else if (e.key === 'Escape') {
        if (s.openThreadId) s.openThread(null);
      } else if (e.key === '1') s.setView('world');
      else if (e.key === '2') s.setView('metrics');
      else if (e.key === '3') s.setView('network');
      else if (e.key === '4') s.setView('timeline');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Dev convenience: ?load=<name> fetches /samples/<name>.json
  useEffect(() => {
    const name = new URLSearchParams(window.location.search).get('load');
    if (!name || useVizStore.getState().sim) return;
    fetch(`/samples/${name}.json`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((json) => {
        if (!useVizStore.getState().sim) {
          useVizStore.getState().loadSimulation(json, `${name}.json`);
        }
      })
      .catch(() => {});
  }, []);

  if (!sim) return <Landing />;

  return (
    <div className="app">
      <PlaybackController />
      <TopBar />
      <main className="app-main">
        {view === 'world' && (
          <div className={`world-layout ${catalogOpen ? 'with-sidebar' : ''}`}>
            <div className="world-stage">
              <WorldView />
              <HUD />
            </div>
            {catalogOpen && <ConversationSidebar />}
          </div>
        )}
        {view === 'metrics' && <MetricsView />}
        {view === 'network' && <NetworkView />}
        {view === 'timeline' && <TimelineView />}
      </main>
      <PlaybackBar />
      {openThreadId && <TranscriptModal />}
    </div>
  );
}
