/** Small helpers shared by the conversation catalog and transcript modal. */

import type { ConversationThread } from '../../data/types';
import { significanceColor } from '../../theme/agentPalette';
import { GlobeGlyph, LockGlyph } from './glyphs';

/** Human phase names ("free_interaction" -> "Free talk"). */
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

/** Display name for a channel ("channel_1" -> "Channel 1", public -> "Public"). */
export function channelLabel(thread: ConversationThread): string {
  if (!thread.isPrivate || thread.channel === 'public') return 'Public';
  const m = /^channel[_ ]?(\d+)$/i.exec(thread.channel);
  return m ? `Channel ${m[1]}` : thread.channel;
}

/** Globe (public) / lock (private) channel glyph, colored by CSS context. */
export function ChannelGlyph({ isPrivate, size }: { isPrivate: boolean; size?: number }) {
  return (
    <span className="cv-ch-glyph">
      {isPrivate ? <LockGlyph size={size ?? 12} /> : <GlobeGlyph size={size ?? 13} />}
    </span>
  );
}

/** Significance label pill: ink text on a low-alpha tint of the label's
 * shared color (tint stays legible on the #fdfaf3 paper surface). */
export function LabelPill({ label }: { label: string }) {
  const c = significanceColor(label);
  return (
    <span
      className="cv-pill"
      style={{ color: 'var(--ink)', background: `${c}1f`, borderColor: `${c}52` }}
    >
      {label}
    </span>
  );
}
