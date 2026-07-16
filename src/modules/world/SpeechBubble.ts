/** White paper speech bubble: rounded rect + tail with a soft warm shadow,
 * ink text ≤ 2 lines / ~90 chars with ellipsis, thin warm border. Private
 * bubbles get a hut-brown border + small lock glyph; a significance dot sits
 * on the corner. Clickable to open the conversation thread. */

import Phaser from 'phaser';
import { significanceColor } from '../../theme/agentPalette';
import { hexToInt } from './colors';

export interface BubbleOptions {
  /** Speaker head anchor (tail tip lands here). */
  x: number;
  y: number;
  text: string;
  isPrivate: boolean;
  significance: string | null;
  onClick: (() => void) | null;
  boundsW: number;
}

const MAX_CHARS = 90;
const MAX_W = 226;
const PAD_X = 11;
const PAD_Y = 8;
const TAIL_H = 9;
const TEXT_RES = Math.min(globalThis.devicePixelRatio ?? 1, 2);

const INK = '#2f2a22';
const PAPER = 0xffffff;
const BORDER_PUBLIC = 0xd8cdb4; // warm hairline
const BORDER_PRIVATE = 0x8b693f; // hut brown
const LOCK_INK = 0x5c5346;
const SHADOW = 0x54422a;

function drawLock(scene: Phaser.Scene): Phaser.GameObjects.Graphics {
  const g = scene.add.graphics();
  g.lineStyle(1.4, LOCK_INK, 0.95);
  g.beginPath();
  g.arc(0, -2.5, 2.8, Math.PI, Math.PI * 2, false);
  g.strokePath();
  g.fillStyle(LOCK_INK, 0.95);
  g.fillRoundedRect(-4, -2.5, 8, 6.5, 1.5);
  return g;
}

export function createSpeechBubble(
  scene: Phaser.Scene,
  o: BubbleOptions
): Phaser.GameObjects.Container {
  let msg = o.text.replace(/\s+/g, ' ').trim();
  if (msg.length > MAX_CHARS) msg = msg.slice(0, MAX_CHARS - 1).trimEnd() + '…';

  const lockW = o.isPrivate ? 15 : 0;
  const style: Phaser.Types.GameObjects.Text.TextStyle = {
    fontFamily: 'Inter, system-ui, sans-serif',
    fontSize: '11.5px',
    color: INK,
    lineSpacing: 3,
  };

  // Measure one line, then trim the wrapped text down to two lines max.
  const probe = scene.add.text(0, 0, 'Mg', style).setVisible(false);
  const lineH = probe.height;
  probe.destroy();

  const label = scene.add.text(0, 0, msg, {
    ...style,
    wordWrap: { width: MAX_W - PAD_X * 2 - lockW, useAdvancedWrap: true },
  });
  label.setResolution(TEXT_RES);
  while (label.height > lineH * 2 + 6 && msg.length > 12) {
    msg = msg.slice(0, msg.length - 10).trimEnd() + '…';
    label.setText(msg);
  }

  const w = Math.max(label.width + PAD_X * 2 + lockW, 52);
  const h = label.height + PAD_Y * 2;
  const clampedX = Phaser.Math.Clamp(o.x, w / 2 + 10, Math.max(o.boundsW - w / 2 - 10, w / 2 + 10));
  const tailX = Phaser.Math.Clamp(o.x - clampedX, -w / 2 + 16, w / 2 - 16);

  const c = scene.add.container(clampedX, o.y);
  const top = -h - TAIL_H;

  const g = scene.add.graphics();
  // Soft warm drop shadow.
  g.fillStyle(SHADOW, 0.16);
  g.fillRoundedRect(-w / 2 + 1, top + 3, w, h, 9);
  // Paper body + thin warm border (hut brown when private).
  const border = o.isPrivate ? BORDER_PRIVATE : BORDER_PUBLIC;
  g.fillStyle(PAPER, 0.98);
  g.lineStyle(1.2, border, o.isPrivate ? 0.9 : 0.95);
  g.fillRoundedRect(-w / 2, top, w, h, 9);
  g.strokeRoundedRect(-w / 2, top, w, h, 9);
  // Tail: white fill with border on the outer edges.
  g.fillStyle(PAPER, 0.98);
  g.fillTriangle(tailX - 6, -TAIL_H - 1, tailX + 6, -TAIL_H - 1, tailX, 0);
  g.lineStyle(1.2, border, o.isPrivate ? 0.9 : 0.95);
  g.beginPath();
  g.moveTo(tailX - 6, -TAIL_H + 0.5);
  g.lineTo(tailX, 0);
  g.lineTo(tailX + 6, -TAIL_H + 0.5);
  g.strokePath();
  c.add(g);

  if (o.isPrivate) {
    const lock = drawLock(scene);
    lock.setPosition(-w / 2 + PAD_X + 3, top + h / 2);
    c.add(lock);
  }

  label.setPosition(-w / 2 + PAD_X + lockW, top + PAD_Y);
  c.add(label);

  if (o.significance) {
    const dot = scene.add.graphics();
    dot.fillStyle(PAPER, 1);
    dot.fillCircle(0, 0, 6);
    dot.lineStyle(1, 0x8a7f6d, 0.45);
    dot.strokeCircle(0, 0, 6);
    dot.fillStyle(hexToInt(significanceColor(o.significance)), 1);
    dot.fillCircle(0, 0, 3.4);
    dot.setPosition(w / 2 - 3, top - 1);
    c.add(dot);
  }

  if (o.onClick) {
    const hit = new Phaser.Geom.Rectangle(-w / 2, top, w, h + TAIL_H);
    g.setInteractive({
      hitArea: hit,
      hitAreaCallback: Phaser.Geom.Rectangle.Contains,
      useHandCursor: true,
    });
    g.on('pointerdown', o.onClick);
    g.on('pointerover', () =>
      scene.tweens.add({ targets: c, scale: 1.025, duration: 140, ease: 'Cubic.easeOut' })
    );
    g.on('pointerout', () =>
      scene.tweens.add({ targets: c, scale: 1, duration: 140, ease: 'Cubic.easeOut' })
    );
  }

  c.setDepth(200);
  c.setAlpha(0);
  c.y = o.y + 6;
  scene.tweens.add({ targets: c, alpha: 1, y: o.y, duration: 190, ease: 'Cubic.easeOut' });
  return c;
}
