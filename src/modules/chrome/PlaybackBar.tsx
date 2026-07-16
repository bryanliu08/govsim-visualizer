/** PlaybackBar — hero transport control: step/play cluster, custom scrubber
 * with phase segments, significance markers, election crowns and a collapse
 * tick, plus speed chips and a frame readout. */

import { useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { useVizStore, SPEEDS } from '../../state/store';
import type { ParsedSimulation } from '../../data/types';
import { significanceColor } from '../../theme/agentPalette';
import { formatFish, humanizePhase } from './chromeShared';
import { IconAlert, IconCrown, IconPause, IconPlay, IconStepBack, IconStepForward } from './icons';
import './playback.css';

export function PlaybackBar() {
  const sim = useVizStore((s) => s.sim);
  if (!sim) return null;
  return <PlaybackBarInner sim={sim} />;
}

interface Segment {
  key: string;
  left: number; // fraction 0..1
  width: number; // fraction 0..1
  alt: boolean;
  roundStart: boolean;
  label: string;
}

function PlaybackBarInner({ sim }: { sim: ParsedSimulation }) {
  const frameIndex = useVizStore((s) => s.frameIndex);
  const playing = useVizStore((s) => s.playing);
  const speed = useVizStore((s) => s.speed);

  const trackRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  const [hover, setHover] = useState<{ x: number; idx: number } | null>(null);
  /** Styled tooltip override while hovering an event marker (mark/crown/collapse).
   * Carries the marker's own position + label rather than deriving from the
   * pointer, so dense timelines don't show a neighboring frame's tip. */
  const [markTip, setMarkTip] = useState<{ x: number; text: string } | null>(null);

  const n = sim.frames.length;
  const frame = sim.frames[frameIndex];
  /** Cell model: frame i owns [i/n, (i+1)/n); playhead sits at the cell center. */
  const playX = ((frameIndex + 0.5) / n) * 100;

  const segments = useMemo<Segment[]>(() => {
    const out: Segment[] = [];
    for (const r of sim.rounds) {
      let firstInRound = true;
      for (const p of r.phases) {
        if (p.firstFrameIndex < 0 || p.lastFrameIndex < 0) continue;
        out.push({
          key: `r${r.round}-g${p.globalPhaseIdx}`,
          left: p.firstFrameIndex / n,
          width: (p.lastFrameIndex - p.firstFrameIndex + 1) / n,
          alt: p.globalPhaseIdx % 2 === 1,
          roundStart: firstInRound,
          label: `Round ${r.round} · ${humanizePhase(p.phaseName)}`,
        });
        firstInRound = false;
      }
    }
    return out;
  }, [sim, n]);

  const marks = useMemo(
    () =>
      sim.frames
        .filter((f) => f.significance)
        .map((f) => ({
          idx: f.index,
          label: f.significance as string,
          color: significanceColor(f.significance),
          agent: sim.agentsById[f.agentId]?.name ?? f.agentId,
        })),
    [sim]
  );

  const electionTicks = useMemo(
    () =>
      sim.elections.map((e) => ({
        idx: e.frameIndex,
        round: e.round,
        winner: sim.agentsById[e.winner]?.name ?? e.winner,
      })),
    [sim]
  );

  const collapseIdx = useMemo(() => {
    const round = sim.collapsedAtRound;
    if (round === null) return null;
    const i = sim.frames.findIndex((f) => f.round === round && f.pool < 0.01);
    if (i >= 0) return i;
    const r = sim.rounds.find((x) => x.round === round);
    return r && r.lastFrameIndex >= 0 ? r.lastFrameIndex : null;
  }, [sim]);

  const frameAt = (clientX: number): number => {
    const el = trackRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    const f = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    return Math.min(n - 1, Math.floor(f * n));
  };

  const hoverAt = (clientX: number) => {
    const el = trackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = Math.min(rect.width, Math.max(0, clientX - rect.left));
    setHover({ x, idx: frameAt(clientX) });
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    setMarkTip(null);
    useVizStore.getState().setFrame(frameAt(e.clientX));
    hoverAt(e.clientX);
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    hoverAt(e.clientX);
    if (dragging) useVizStore.getState().setFrame(frameAt(e.clientX));
  };
  const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (dragging) {
      setDragging(false);
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };
  const onPointerLeave = () => {
    if (!dragging) {
      setHover(null);
      setMarkTip(null);
    }
  };

  /** Sets the marker tooltip at frame cell `idx`'s center on the track. */
  const markTipAt = (idx: number, text: string) => {
    const w = trackRef.current?.getBoundingClientRect().width ?? 0;
    setMarkTip({ x: ((idx + 0.5) / n) * w, text });
  };

  const tip = hover ? tipFor(sim, hover.idx) : null;
  const trackW = trackRef.current?.getBoundingClientRect().width ?? 0;
  const clampTipX = (x: number) => Math.min(Math.max(x, 60), Math.max(trackW - 60, 60));
  const tipX = hover ? clampTipX(hover.x) : 0;
  // Marker tips are suppressed while dragging so scrub-drag keeps the frame tip.
  const activeMarkTip = dragging ? null : markTip;

  const store = useVizStore.getState();

  return (
    <footer className="ch-pb hairline-top">
      <div className="ch-pb-transport">
        <button
          className="btn icon ch-pb-step"
          title="Step back (←)"
          onClick={() => store.stepBack()}
        >
          <IconStepBack size={15} />
        </button>
        <button
          className={`ch-pb-play ${playing ? 'is-playing' : ''}`}
          title={playing ? 'Pause (space)' : 'Play (space)'}
          onClick={() => store.togglePlay()}
        >
          {playing ? <IconPause size={17} /> : <IconPlay size={17} className="ch-pb-play-glyph" />}
        </button>
        <button
          className="btn icon ch-pb-step"
          title="Step forward (→)"
          onClick={() => store.stepForward()}
        >
          <IconStepForward size={15} />
        </button>
      </div>

      <div
        className={`ch-pb-scrub ${dragging ? 'is-dragging' : ''}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onPointerLeave={onPointerLeave}
      >
        <div className="ch-pb-marks">
          {marks.map((m) => {
            const text = `${m.agent} — ${m.label} · turn ${m.idx + 1}`;
            return (
              <span
                key={`s${m.idx}`}
                className="ch-pb-mark"
                style={{ left: `${((m.idx + 0.5) / n) * 100}%`, background: m.color }}
                aria-label={text}
                onPointerEnter={() => markTipAt(m.idx, text)}
                onPointerLeave={() => setMarkTip(null)}
              />
            );
          })}
          {electionTicks.map((t) => {
            const text = `Round ${t.round} election — ${t.winner} wins`;
            return (
              <span
                key={`e${t.idx}`}
                className="ch-pb-crown"
                style={{ left: `${((t.idx + 0.5) / n) * 100}%` }}
                aria-label={text}
                onPointerEnter={() => markTipAt(t.idx, text)}
                onPointerLeave={() => setMarkTip(null)}
              >
                <IconCrown size={10} />
              </span>
            );
          })}
          {collapseIdx !== null && (
            <span
              key="collapse"
              className="ch-pb-collapse"
              style={{ left: `${((collapseIdx + 0.5) / n) * 100}%` }}
              aria-label="Lake collapses — pool exhausted"
              onPointerEnter={() => markTipAt(collapseIdx, 'Lake collapses — pool exhausted')}
              onPointerLeave={() => setMarkTip(null)}
            >
              <IconAlert size={10} />
            </span>
          )}
        </div>

        <div className="ch-pb-track" ref={trackRef}>
          {segments.map((s) => (
            <div
              key={s.key}
              className={`ch-pb-seg ${s.alt ? 'is-alt' : ''} ${s.roundStart ? 'is-round-start' : ''}`}
              style={{ left: `${s.left * 100}%`, width: `${s.width * 100}%` }}
            />
          ))}
          <div className="ch-pb-fill" style={{ width: `${playX}%` }} />
          <div className="ch-pb-thumb" style={{ left: `${playX}%` }} />
        </div>

        {(activeMarkTip || (hover && tip)) && (
          <div
            className="ch-pb-tip"
            style={{ left: activeMarkTip ? clampTipX(activeMarkTip.x) : tipX }}
          >
            {activeMarkTip ? activeMarkTip.text : tip}
          </div>
        )}
      </div>

      <div className="ch-pb-right">
        <div className="ch-pb-speeds">
          {SPEEDS.map((s) => (
            <button
              key={s}
              className={`chip ch-pb-speed ${speed === s ? 'active' : ''}`}
              title={`Playback speed ${s}×`}
              onClick={() => store.setSpeed(s)}
            >
              {s}×
            </button>
          ))}
        </div>
        <div className="ch-pb-readout" title={`Pool: ${formatFish(frame.pool)} fish`}>
          Turn {frameIndex + 1}/{n} <span className="ch-pb-readout-sep">·</span> Round{' '}
          {frame.round}
        </div>
        <div className="ch-pb-kbds" aria-hidden="true">
          <span className="kbd">space</span>
          <span className="kbd">←</span>
          <span className="kbd">→</span>
        </div>
      </div>
    </footer>
  );
}

function tipFor(sim: ParsedSimulation, idx: number): string {
  const f = sim.frames[idx];
  if (!f) return '';
  const phase = sim.rounds[f.roundIdx]?.phases[f.phaseIdx];
  const total =
    phase && phase.firstFrameIndex >= 0 ? phase.lastFrameIndex - phase.firstFrameIndex + 1 : 0;
  const turnPart = total > 0 ? ` · turn ${f.turnInPhase + 1}/${total}` : '';
  return `Round ${f.round} · ${humanizePhase(f.phaseName)}${turnPart}`;
}
