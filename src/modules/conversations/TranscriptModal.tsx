/** Transcript modal — full-screen overlay showing one ConversationThread as a
 * chat transcript with per-message reasoning disclosures and a jump action. */

import { useRef, useState } from 'react';
import { useVizStore } from '../../state/store';
import type {
  AgentInfo,
  ConversationThread,
  ParsedSimulation,
  ThreadMessage,
} from '../../data/types';
import { significanceColor } from '../../theme/agentPalette';
import { ChevronGlyph, CloseGlyph } from './glyphs';
import { ChannelGlyph, channelLabel, humanizePhase, LabelPill } from './shared';
import './conversations.css';

export function TranscriptModal() {
  const sim = useVizStore((s) => s.sim);
  const openThreadId = useVizStore((s) => s.openThreadId);

  const thread = sim && openThreadId ? (sim.threadsById[openThreadId] ?? null) : null;
  if (!sim || !thread) return null;

  // Keyed by thread id so reasoning disclosures reset when the thread changes.
  return <TranscriptPanel key={thread.id} sim={sim} thread={thread} />;
}

function TranscriptPanel({
  sim,
  thread,
}: {
  sim: ParsedSimulation;
  thread: ConversationThread;
}) {
  const close = () => useVizStore.getState().openThread(null);

  const jump = () => {
    const s = useVizStore.getState();
    s.setFrame(thread.firstFrameIndex);
    s.setView('world');
    s.openThread(null);
  };

  const audienceText = describeAudience(thread, sim);

  // Close on click-outside, but only when the press also started on the
  // overlay (guards against text-selection drags ending outside the panel).
  const pressOnOverlay = useRef(false);

  return (
    <div
      className="cv-overlay"
      onMouseDown={(e) => {
        pressOnOverlay.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && pressOnOverlay.current) close();
      }}
    >
      <div
        className="panel-solid cv-modal"
        role="dialog"
        aria-modal="true"
        aria-label={`Transcript — ${channelLabel(thread)}`}
      >
        <header className="cv-mhead">
          <div className="cv-mtitle">
            <ChannelGlyph isPrivate={thread.isPrivate} size={15} />
            <h2 className="cv-mname">{channelLabel(thread)}</h2>
          </div>
          <span className="cv-mmeta">
            Round {thread.round} · {humanizePhase(thread.phaseName)} ·{' '}
            {thread.messages.length}{' '}
            {thread.messages.length === 1 ? 'message' : 'messages'}
          </span>
          <div className="cv-mrow">
            {thread.participants.map((id) => (
              <span key={id} className="cv-part">
                <span
                  className="cv-dot"
                  style={{
                    background: sim.agentsById[id]?.color ?? 'var(--ink-faint)',
                  }}
                />
                {sim.agentsById[id]?.name ?? id}
              </span>
            ))}
            {thread.labels.length > 0 && <span className="cv-mrow-gap" />}
            {thread.labels.map((l) => (
              <LabelPill key={l} label={l} />
            ))}
          </div>
          <button className="btn icon cv-mclose" onClick={close} aria-label="Close transcript">
            <CloseGlyph />
          </button>
        </header>

        <div className="cv-mbody">
          {thread.messages.map((msg, i) => (
            <MessageRow
              key={msg.frameIndex}
              msg={msg}
              agent={sim.agentsById[msg.agentId]}
              sameSpeaker={i > 0 && thread.messages[i - 1].agentId === msg.agentId}
              reasoning={(sim.frames[msg.frameIndex]?.raw.reasoning ?? '').trim()}
            />
          ))}
        </div>

        <footer className="cv-mfoot">
          <span className="cv-heard">{audienceText}</span>
          <button className="btn primary" onClick={jump}>
            Jump to this conversation
          </button>
        </footer>
      </div>
    </div>
  );
}

function MessageRow({
  msg,
  agent,
  sameSpeaker,
  reasoning,
}: {
  msg: ThreadMessage;
  agent: AgentInfo | undefined;
  sameSpeaker: boolean;
  reasoning: string;
}) {
  const [open, setOpen] = useState(false);
  const sigColor = msg.significance ? significanceColor(msg.significance) : null;

  return (
    <div
      className={`cv-msg${sameSpeaker ? ' cv-cont' : ''}`}
      style={sigColor ? { borderLeftColor: sigColor } : undefined}
    >
      <span
        className="cv-avatar"
        style={{ background: agent?.color ?? 'var(--ink-faint)' }}
        aria-hidden="true"
      />
      <div className="cv-mcontent">
        <div className="cv-mline">
          <span className="cv-mauthor">{agent?.name ?? msg.agentId}</span>
          <span className="cv-mturn">T{msg.turn}</span>
          {msg.significance && <LabelPill label={msg.significance} />}
        </div>
        <p className="cv-mtext">{msg.message}</p>
        {reasoning && (
          <>
            <button
              className={`cv-reason-btn${open ? ' cv-open' : ''}`}
              onClick={() => setOpen((o) => !o)}
              aria-expanded={open}
            >
              <ChevronGlyph />
              reasoning
            </button>
            {open && <blockquote className="cv-reason">{reasoning}</blockquote>}
          </>
        )}
      </div>
    </div>
  );
}

function describeAudience(thread: ConversationThread, sim: ParsedSimulation): string {
  if (thread.audience.length === 0) return 'Audience unknown';
  if (thread.audience.length >= sim.agents.length) {
    return `Heard by all ${sim.agents.length} agents`;
  }
  const names = thread.audience.map((id) => sim.agentsById[id]?.name ?? id);
  return `Heard by ${names.join(', ')}`;
}
