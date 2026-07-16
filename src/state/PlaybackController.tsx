import { useEffect } from 'react';
import { BASE_TURN_MS, useVizStore } from './store';

/** Headless ticker: advances frameIndex while playing. Speed scales the
 * per-turn dwell time. Renders nothing. */
export function PlaybackController() {
  const playing = useVizStore((s) => s.playing);
  const speed = useVizStore((s) => s.speed);

  useEffect(() => {
    if (!playing) return;
    const interval = BASE_TURN_MS / speed;
    const id = window.setInterval(() => {
      const s = useVizStore.getState();
      if (!s.sim) return;
      if (s.frameIndex >= s.sim.frames.length - 1) {
        s.pause();
      } else {
        s.setFrame(s.frameIndex + 1);
      }
    }, interval);
    return () => window.clearInterval(id);
  }, [playing, speed]);

  return null;
}
