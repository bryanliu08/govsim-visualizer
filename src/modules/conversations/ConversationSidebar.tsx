/** Conversation catalog — right sidebar of the world view.
 *
 * Lists every ConversationThread in playback order with significance filter
 * chips, live-thread highlighting that follows the playhead, and designed
 * empty states (the stub sample has zero talk events).
 */

import { useEffect, useMemo, useRef } from 'react';
import type { Ref } from 'react';
import { useVizStore } from '../../state/store';
import type { AgentInfo, ConversationThread } from '../../data/types';
import { significanceColor } from '../../theme/agentPalette';
import { ChatGlyph } from './glyphs';
import { ChannelGlyph, channelLabel, humanizePhase, LabelPill } from './shared';
import './conversations.css';

const MAX_PARTICIPANT_NAMES = 4;

export function ConversationSidebar() {
  const sim = useVizStore((s) => s.sim);
  const frameIndex = useVizStore((s) => s.frameIndex);
  const playing = useVizStore((s) => s.playing);
  const filter = useVizStore((s) => s.significanceFilter);
  const setFilter = useVizStore((s) => s.setSignificanceFilter);

  const threads = useMemo(
    () =>
      sim ? [...sim.threads].sort((a, b) => a.firstFrameIndex - b.firstFrameIndex) : [],
    [sim]
  );

  /** Distinct significance labels across all threads, with thread counts. */
  const labelCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const t of threads) {
      for (const l of t.labels) counts.set(l, (counts.get(l) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [threads]);

  const visible = useMemo(
    () => (filter ? threads.filter((t) => t.labels.includes(filter)) : threads),
    [threads, filter]
  );

  /** Thread containing the playhead: the nearest talk frame at/before the
   * current frame whose thread still spans frameIndex. */
  const liveId = useMemo(() => {
    if (!sim) return null;
    for (let i = frameIndex; i >= 0; i--) {
      const tid = sim.frames[i].threadId;
      if (!tid) continue;
      const th = sim.threadsById[tid];
      if (th && frameIndex >= th.firstFrameIndex && frameIndex <= th.lastFrameIndex) {
        return tid;
      }
    }
    return null;
  }, [sim, frameIndex]);

  // Keep the live card in view while playing.
  const liveRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (playing && liveId && liveRef.current) {
      liveRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [liveId, playing]);

  if (!sim) return null;

  return (
    <aside className="cv-sidebar" aria-label="Conversations">
      <div className="cv-head">
        <div className="cv-head-row">
          <span className="overline">Conversations</span>
          <span className="cv-count">{threads.length}</span>
        </div>
        {labelCounts.length > 0 && (
          <div className="cv-filters">
            <button
              className={`chip${filter === null ? ' active' : ''}`}
              onClick={() => setFilter(null)}
            >
              All
              <span className="cv-chip-count">{threads.length}</span>
            </button>
            {labelCounts.map(([label, count]) => (
              <button
                key={label}
                className={`chip${filter === label ? ' active' : ''}`}
                onClick={() => setFilter(filter === label ? null : label)}
              >
                <span
                  className="cv-chip-dot"
                  style={{ background: significanceColor(label) }}
                />
                {label}
                <span className="cv-chip-count">{count}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {threads.length === 0 ? (
        <div className="cv-empty">
          <span className="cv-empty-glyph">
            <ChatGlyph />
          </span>
          <span className="cv-empty-line">No conversations in this run</span>
          <span className="cv-empty-sub">Agents never spoke on any channel.</span>
        </div>
      ) : (
        <div className="cv-list">
          {visible.length === 0 ? (
            <div className="cv-empty cv-empty-filter">
              <span className="cv-empty-glyph">
                <ChatGlyph size={22} />
              </span>
              <span className="cv-empty-line">No threads with this label</span>
            </div>
          ) : (
            visible.map((thread) => (
              <ThreadCard
                key={thread.id}
                thread={thread}
                agentsById={sim.agentsById}
                live={thread.id === liveId}
                future={thread.firstFrameIndex > frameIndex}
                cardRef={thread.id === liveId ? liveRef : undefined}
              />
            ))
          )}
        </div>
      )}
    </aside>
  );
}

function ThreadCard({
  thread,
  agentsById,
  live,
  future,
  cardRef,
}: {
  thread: ConversationThread;
  agentsById: Record<string, AgentInfo>;
  live: boolean;
  future: boolean;
  cardRef?: Ref<HTMLButtonElement>;
}) {
  const shown = thread.participants.slice(0, MAX_PARTICIPANT_NAMES);
  const overflow = thread.participants.length - shown.length;
  const preview = thread.messages[0]?.message ?? '';
  const msgCount = thread.messages.length;

  const cls = [
    'cv-card',
    thread.isPrivate ? 'cv-private' : '',
    live ? 'cv-live' : '',
    future && !live ? 'cv-future' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <button
      ref={cardRef}
      className={cls}
      onClick={() => useVizStore.getState().openThread(thread.id)}
    >
      <div className="cv-ident">
        <ChannelGlyph isPrivate={thread.isPrivate} />
        <span className="cv-ch-name">{channelLabel(thread)}</span>
        {live && <span className="cv-livebadge">LIVE</span>}
      </div>

      <span className="cv-meta">
        Round {thread.round} · {humanizePhase(thread.phaseName)}
      </span>

      <div className="cv-parts">
        {shown.map((id) => (
          <span key={id} className="cv-part">
            <span
              className="cv-dot"
              style={{ background: agentsById[id]?.color ?? 'var(--ink-faint)' }}
            />
            {agentsById[id]?.name ?? id}
          </span>
        ))}
        {overflow > 0 && <span className="cv-more">+{overflow}</span>}
      </div>

      {preview && <span className="cv-preview">{preview}</span>}

      <div className="cv-cardfoot">
        {thread.labels.map((l) => (
          <LabelPill key={l} label={l} />
        ))}
        <span className="cv-msgs">
          {msgCount} {msgCount === 1 ? 'message' : 'messages'}
        </span>
      </div>
    </button>
  );
}
