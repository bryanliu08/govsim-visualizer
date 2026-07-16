import { useMemo } from 'react';
import { useVizStore } from '../../state/store';
import { deriveMetrics } from './derive';
import { StatTiles } from './StatTiles';
import { PoolChart } from './PoolChart';
import { GiniPanel } from './GiniPanel';
import { HarvestChart } from './HarvestChart';
import { ResourcesChart } from './ResourcesChart';
import { ViolationsChart } from './ViolationsChart';
import { RoundSummaries } from './RoundSummaries';
import { EmptyNote } from './ChartBits';
import './metrics.css';

/** Metrics dashboard — fills .app-main, scrolls vertically. All values derive
 * from `sim` (memoized) + the playhead `frameIndex`, so scrubbing stays O(1). */
export function MetricsView() {
  const sim = useVizStore((s) => s.sim);
  const frameIndex = useVizStore((s) => s.frameIndex);
  const setFrame = useVizStore((s) => s.setFrame);

  const derived = useMemo(() => (sim ? deriveMetrics(sim) : null), [sim]);

  if (!sim || !derived || sim.frames.length === 0) {
    return (
      <div className="mv-root">
        <div className="mv-inner">
          <div className="panel mv-card">
            <EmptyNote
              kind="equal"
              title="Nothing to chart yet"
              sub="This simulation recorded no turns — load a run with playback frames to see metrics."
              height={260}
            />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mv-root">
      <div className="mv-inner">
        <StatTiles sim={sim} derived={derived} frameIndex={frameIndex} />
        <PoolChart sim={sim} derived={derived} frameIndex={frameIndex} onSeek={setFrame} />
        <div className="mv-grid2">
          <GiniPanel derived={derived} />
          <HarvestChart sim={sim} derived={derived} />
        </div>
        <div className="mv-grid2">
          <ResourcesChart
            sim={sim}
            derived={derived}
            frameIndex={frameIndex}
            onSeek={setFrame}
          />
          <ViolationsChart derived={derived} />
        </div>
        <RoundSummaries sim={sim} derived={derived} />
      </div>
    </div>
  );
}
