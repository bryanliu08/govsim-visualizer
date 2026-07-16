/** Shared helpers for the chrome module (Landing, TopBar, PlaybackBar, HUD). */

import { useEffect, useRef, useState } from 'react';
import { useVizStore } from '../../state/store';

/** Human phase names ("free_interaction" -> "Free talk"). Keep in sync with
 * the conversations/network modules so the same phase reads identically
 * everywhere. */
export function humanizePhase(phase: string): string {
  switch (phase) {
    case 'free_interaction':
      return 'Free talk';
    case 'election':
      return 'Election';
    case 'harvesting':
      return 'Harvest';
    default: {
      const words = phase.split('_').join(' ');
      return words.charAt(0).toUpperCase() + words.slice(1);
    }
  }
}

/** Compact fish formatting: integers plain, otherwise one decimal. */
export function formatFish(n: number): string {
  if (!Number.isFinite(n)) return '—';
  const r = Math.round(n * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
}

/** Display name for a channel ("channel_1" -> "Channel 1", public -> "Public"). */
export function channelLabel(channel: string): string {
  if (channel === 'public') return 'Public';
  const m = /^channel[_ ]?(\d+)$/i.exec(channel);
  return m ? `Channel ${m[1]}` : channel;
}

export type PoolStatus = 'healthy' | 'warning' | 'critical' | 'collapsed';

export function poolStatus(pool: number, capacity: number): PoolStatus {
  if (pool <= 0.001) return 'collapsed';
  const f = capacity > 0 ? pool / capacity : 0;
  if (f < 0.12) return 'critical';
  if (f < 0.35) return 'warning';
  return 'healthy';
}

/** Reads a File, parses JSON, hands it to the store. Clears any prior error
 * first so banners dismiss on the next attempt. */
export function loadSimulationFile(file: File): void {
  useVizStore.setState({ loadError: null });
  file
    .text()
    .then((text) => {
      let json: unknown;
      try {
        json = JSON.parse(text);
      } catch {
        useVizStore.setState({ loadError: 'This file is not valid JSON.' });
        return;
      }
      useVizStore.getState().loadSimulation(json, file.name);
    })
    .catch(() => {
      useVizStore.setState({ loadError: 'Could not read this file.' });
    });
}

/** Animated numeric display: eases from the currently shown value toward
 * `value` over ~duration ms (rAF; cancels cleanly on change/unmount). */
export function useAnimatedNumber(value: number, duration = 300): number {
  const [display, setDisplay] = useState(value);
  const displayRef = useRef(value);
  displayRef.current = display;

  useEffect(() => {
    const from = displayRef.current;
    if (from === value) return;
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(t >= 1 ? value : from + (value - from) * eased);
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, duration]);

  return display;
}
