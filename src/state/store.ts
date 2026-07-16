/** Global visualizer state (Zustand). React components use the hook;
 * the Phaser scene subscribes imperatively via `useVizStore.subscribe`.
 *
 * Playback model: `frameIndex` points into `sim.frames` (one frame per turn,
 * state-after-turn). The ticker in PlaybackController advances it while
 * `playing`. All views derive everything they render from
 * `sim.frames[frameIndex]` so scrubbing to any point is O(1).
 */

import { create } from 'zustand';
import { subscribeWithSelector } from 'zustand/middleware';
import { parseSimulation, ParseError } from '../data/parser';
import type { ParsedSimulation, TurnFrame } from '../data/types';

export type ViewId = 'world' | 'metrics' | 'network' | 'timeline';

export const SPEEDS = [0.5, 1, 2, 5] as const;
export type Speed = (typeof SPEEDS)[number];

/** Base milliseconds one turn stays on screen at 1x. */
export const BASE_TURN_MS = 2600;

interface VizState {
  sim: ParsedSimulation | null;
  loadError: string | null;
  fileName: string | null;

  frameIndex: number;
  playing: boolean;
  speed: Speed;

  view: ViewId;
  /** Thread shown in the transcript modal (null = closed). */
  openThreadId: string | null;
  /** Agent focused in inspector panels (hover/click in any view). */
  selectedAgentId: string | null;
  /** Conversation catalog significance filter (null = all). */
  significanceFilter: string | null;
  catalogOpen: boolean;

  loadSimulation: (json: unknown, fileName: string) => boolean;
  reset: () => void;
  setFrame: (i: number) => void;
  stepForward: () => void;
  stepBack: () => void;
  play: () => void;
  pause: () => void;
  togglePlay: () => void;
  setSpeed: (s: Speed) => void;
  setView: (v: ViewId) => void;
  openThread: (id: string | null) => void;
  selectAgent: (id: string | null) => void;
  setSignificanceFilter: (label: string | null) => void;
  setCatalogOpen: (open: boolean) => void;
}

export const useVizStore = create<VizState>()(
  subscribeWithSelector((set, get) => ({
    sim: null,
    loadError: null,
    fileName: null,

    frameIndex: 0,
    playing: false,
    speed: 1,

    view: 'world',
    openThreadId: null,
    selectedAgentId: null,
    significanceFilter: null,
    catalogOpen: true,

    loadSimulation: (json, fileName) => {
      try {
        const sim = parseSimulation(json);
        set({
          sim,
          fileName,
          loadError: null,
          frameIndex: 0,
          playing: false,
          view: 'world',
          openThreadId: null,
          selectedAgentId: null,
          significanceFilter: null,
        });
        return true;
      } catch (e) {
        const msg =
          e instanceof ParseError
            ? e.message
            : 'Could not parse this file as a GovSim simulation output.';
        set({ loadError: msg });
        return false;
      }
    },

    reset: () =>
      set({
        sim: null,
        fileName: null,
        loadError: null,
        frameIndex: 0,
        playing: false,
        openThreadId: null,
        selectedAgentId: null,
      }),

    setFrame: (i) => {
      const { sim } = get();
      if (!sim) return;
      const clamped = Math.max(0, Math.min(sim.frames.length - 1, Math.round(i)));
      set({ frameIndex: clamped });
    },

    stepForward: () => {
      const { sim, frameIndex } = get();
      if (!sim) return;
      set({
        frameIndex: Math.min(sim.frames.length - 1, frameIndex + 1),
        playing: false,
      });
    },

    stepBack: () => {
      const { sim, frameIndex } = get();
      if (!sim) return;
      set({ frameIndex: Math.max(0, frameIndex - 1), playing: false });
    },

    play: () => {
      const { sim, frameIndex } = get();
      if (!sim) return;
      // Replay from the start if the user hits play at the end.
      if (frameIndex >= sim.frames.length - 1) set({ frameIndex: 0 });
      set({ playing: true });
    },
    pause: () => set({ playing: false }),
    togglePlay: () => (get().playing ? get().pause() : get().play()),

    setSpeed: (s) => set({ speed: s }),
    setView: (v) => set({ view: v }),
    openThread: (id) => set({ openThreadId: id }),
    selectAgent: (id) => set({ selectedAgentId: id }),
    setSignificanceFilter: (label) => set({ significanceFilter: label }),
    setCatalogOpen: (open) => set({ catalogOpen: open }),
  }))
);

// QA/debug hook: lets tooling drive playback from the console.
if (typeof window !== 'undefined') {
  (window as unknown as { __viz: typeof useVizStore }).__viz = useVizStore;
}

/** Convenience selector: the current frame (null before a sim is loaded). */
export function useCurrentFrame(): TurnFrame | null {
  return useVizStore((s) => (s.sim ? s.sim.frames[s.frameIndex] : null));
}

/** Non-hook accessor for imperative consumers (Phaser). */
export function getCurrentFrame(): TurnFrame | null {
  const s = useVizStore.getState();
  return s.sim ? s.sim.frames[s.frameIndex] : null;
}
