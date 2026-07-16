/** The pond: an organic body of water that visually tracks
 * pool / carryingCapacity. Full water at capacity; as the pool drops the
 * water shrinks inward revealing a mud ring; below ~12% it is a small puddle
 * with crack lines; at ~0 it is a dry cracked bed. Level changes tween
 * smoothly. Animated shore shimmer, occasional ripple rings, and bushes/
 * boulders dressing the rim keep healthy water alive.
 *
 * Styling: drawn in the water palette (COLORS.water / waterLight /
 * waterDeep, a dirt-derived mud tone) with chunky pixel-stepped blob edges,
 * dressed with nature-pack bush/boulder sprites on the bank. */

import Phaser from 'phaser';
import type { WorldLayout } from './layout';
import { mulberry32 } from './textures';
import { mix } from './colors';
import { NINJA, COLORS, WORLD_SCALE } from './ninja';

const OUTLINE = mix(COLORS.waterDeep, COLORS.shadow, 0.55); // dark waterline rim
const BORDER = COLORS.waterDeep;
const BODY = COLORS.water;
const HILITE = COLORS.waterLight;
const GLINT = mix(COLORS.waterLight, 0xffffff, 0.4);
const MUD = mix(COLORS.dirt, COLORS.shadow, 0.25);
const MUD_DRY = mix(COLORS.dirt, 0xd9c088, 0.4);
const CRACK = mix(COLORS.dirt, COLORS.shadow, 0.5);

/** Pixel step for the chunky blob edges. */
const STEP = 3;

type Tier = 'healthy' | 'low' | 'critical' | 'collapsed';

function tierOf(f: number): Tier {
  if (f <= 0.015) return 'collapsed';
  if (f < 0.12) return 'critical';
  if (f < 0.35) return 'low';
  return 'healthy';
}

const N_PTS = 34;

function snap(v: number): number {
  return Math.round(v / STEP) * STEP;
}

interface Rim {
  img: Phaser.GameObjects.Image;
  a: number; // angle on the rim
  rr: number; // radial factor (>1 = outside the water)
}

export class Pond {
  private scene: Phaser.Scene;
  private L: WorldLayout;
  private baseG: Phaser.GameObjects.Graphics;
  private waterG: Phaser.GameObjects.Graphics;
  private foamG: Phaser.GameObjects.Graphics;
  private lilies: Phaser.GameObjects.Image[] = [];
  private lilyBase: { x: number; y: number }[] = [
    { x: 0, y: 0 },
    { x: 0, y: 0 },
  ];
  private rim: Rim[] = [];
  private level = { v: 1 };
  private levelTween: Phaser.Tweens.Tween | null = null;
  private liveRipples = 0;
  private tier: Tier = 'healthy';
  /** Organic edge: stable per-vertex radius multipliers. */
  private mults: number[] = [];
  /** Reused point buffer for fillPoints (no per-draw allocation). */
  private pts: Phaser.Math.Vector2[] = [];
  private lastFoamTick = -1;

  constructor(scene: Phaser.Scene, layout: WorldLayout) {
    this.scene = scene;
    this.L = layout;

    const rnd = mulberry32(99);
    for (let i = 0; i < N_PTS; i++) {
      this.mults.push(0.86 + rnd() * 0.14);
      this.pts.push(new Phaser.Math.Vector2());
    }

    this.baseG = scene.add.graphics().setDepth(4);
    this.waterG = scene.add.graphics().setDepth(5);
    this.foamG = scene.add.graphics().setDepth(6);

    const tkey = NINJA.nature.key;
    for (let i = 0; i < 2; i++) {
      this.lilies.push(
        scene.add.image(0, 0, tkey, 'bushSimple').setDepth(7).setScale(WORLD_SCALE * 0.5).setAlpha(0.9)
      );
    }

    // Bushes + boulders ringing the bank. Feet-anchored so they sit on the
    // shoreline; positions recomputed on redraw.
    const rimSpec: { frame: string; a: number; rr: number; s: number }[] = [
      { frame: 'bushSimple', a: Math.PI * 0.78, rr: 1.04, s: 1.2 },
      { frame: 'bushSimple', a: Math.PI * 1.16, rr: 1.03, s: 1.1 },
      { frame: 'bushSimple', a: Math.PI * 1.55, rr: 1.05, s: 1.15 },
      { frame: 'stumpLight', a: Math.PI * 0.28, rr: 1.06, s: 1.1 },
      { frame: 'boulder', a: Math.PI * 1.86, rr: 1.14, s: 0.9 },
    ];
    for (const rs of rimSpec) {
      const img = scene.add
        .image(0, 0, tkey, rs.frame)
        .setOrigin(0.5, 1)
        .setScale(WORLD_SCALE * rs.s)
        .setDepth(8);
      this.rim.push({ img, a: rs.a, rr: rs.rr });
    }

    scene.time.addEvent({
      delay: 2800,
      loop: true,
      callback: this.spawnRipple,
      callbackScope: this,
    });

    this.redraw();
  }

  /** frac = pool / carryingCapacity, tweened (fast for scrubs). */
  setLevel(frac: number, fast: boolean): void {
    const f = Phaser.Math.Clamp(frac, 0, 1);
    this.levelTween?.remove();
    this.levelTween = this.scene.tweens.add({
      targets: this.level,
      v: f,
      duration: fast ? 250 : 700,
      ease: 'Sine.easeInOut',
      onUpdate: () => this.redraw(),
      onComplete: () => this.redraw(),
    });
  }

  resize(layout: WorldLayout): void {
    this.L = layout;
    this.redraw();
  }

  /** Point on the bank nearest an approach position. */
  shorePoint(fromX: number, fromY: number): { x: number; y: number } {
    const { x, y, rx, ry } = this.L.pond;
    const a = Math.atan2((fromY - y) / Math.max(ry, 1), (fromX - x) / Math.max(rx, 1));
    return { x: x + Math.cos(a) * (rx + 26), y: y + Math.sin(a) * (ry + 22) };
  }

  /** A spot in the water in front of a bank position (for casting). */
  castPoint(fromX: number, fromY: number): { x: number; y: number } {
    const { x, y, rx, ry } = this.L.pond;
    const s = Math.max(this.waterScale(), 0.2);
    const a = Math.atan2((fromY - y) / Math.max(ry, 1), (fromX - x) / Math.max(rx, 1));
    return { x: x + Math.cos(a) * rx * s * 0.62, y: y + Math.sin(a) * ry * s * 0.62 };
  }

  update(time: number): void {
    // Lily pads drift gently.
    for (let i = 0; i < this.lilies.length; i++) {
      const li = this.lilies[i];
      if (!li.visible) continue;
      li.x = this.lilyBase[i].x + Math.sin(time * 0.0004 + i * 2.4) * 3;
      li.y = this.lilyBase[i].y + Math.sin(time * 0.0007 + i * 1.3) * 1.6;
    }
    // Shore shimmer: chunky white dashes stepping around the waterline.
    const tick = Math.floor(time / 170);
    if (tick !== this.lastFoamTick) {
      this.lastFoamTick = tick;
      this.drawFoam(tick);
    }
  }

  private waterScale(): number {
    return this.tier === 'collapsed' ? 0 : 0.22 + 0.78 * this.level.v;
  }

  /** Fills the reused point buffer with the blob edge at a given scale.
   * Vertices snap to a 3px grid, so the silhouette reads as chunky pixel
   * steps rather than a smooth ellipse. */
  private blob(scale: number, dx = 0, dy = 0): Phaser.Math.Vector2[] {
    const { x, y, rx, ry } = this.L.pond;
    for (let i = 0; i < N_PTS; i++) {
      const a = (i / N_PTS) * Math.PI * 2;
      const m = this.mults[i] * scale;
      this.pts[i].set(snap(x + dx + Math.cos(a) * rx * m), snap(y + dy + Math.sin(a) * ry * m));
    }
    return this.pts;
  }

  private redraw(): void {
    const f = this.level.v;
    const tier = tierOf(f);
    this.tier = tier;
    const s = this.waterScale();

    // Mud bed / ring (always full-size; water covers it when high), with a
    // dark waterline rim around the whole pond.
    const b = this.baseG;
    b.clear();
    const dry = tier === 'critical' || tier === 'collapsed';
    b.fillStyle(dry ? MUD_DRY : MUD, 1);
    b.fillPoints(this.blob(1.05), true);
    b.lineStyle(3, OUTLINE, 1);
    b.strokePoints(this.blob(1.05), true, true);
    // Damp inner mud right at the waterline.
    if (s > 0.01) {
      b.fillStyle(mix(MUD, OUTLINE, 0.3), 1);
      b.fillPoints(this.blob(Math.min(s * 1.12, 1.0)), true);
    }
    if (dry) this.drawCracks(b, s);

    // Water: deep rim -> body -> light -> glint (flat stacked blobs).
    const w = this.waterG;
    w.clear();
    if (s > 0.01) {
      const muddy = tier === 'critical' ? 0.32 : tier === 'low' ? 0.12 : 0;
      w.fillStyle(mix(BORDER, MUD, muddy), 1);
      w.fillPoints(this.blob(s), true);
      w.fillStyle(mix(BODY, MUD, muddy), 1);
      w.fillPoints(this.blob(s * 0.93, 0, s * 2), true);
      if (tier !== 'critical') {
        const { rx, ry } = this.L.pond;
        w.fillStyle(HILITE, 1);
        w.fillPoints(this.blob(s * 0.66, -rx * 0.07 * s, -ry * 0.04 * s), true);
        w.fillStyle(GLINT, 1);
        w.fillPoints(this.blob(s * 0.3, -rx * 0.18 * s, -ry * 0.12 * s), true);
      }
    }

    // Lily pads float on healthy-enough water.
    const { x, y, rx, ry } = this.L.pond;
    const lilySpots = [
      { a: 2.4, f: 0.5 },
      { a: -0.8, f: 0.55 },
    ];
    for (let i = 0; i < this.lilies.length; i++) {
      const show = s > 0.45;
      this.lilies[i].setVisible(show);
      if (!show) continue;
      this.lilyBase[i].x = x + Math.cos(lilySpots[i].a) * rx * s * lilySpots[i].f;
      this.lilyBase[i].y = y + Math.sin(lilySpots[i].a) * ry * s * lilySpots[i].f;
    }

    // Rim dressing (reeds/stones) sits at the full-water bank always.
    for (const r of this.rim) {
      r.img.setPosition(
        snap(x + Math.cos(r.a) * rx * r.rr),
        snap(y + Math.sin(r.a) * ry * r.rr)
      );
    }

    // Redraw shimmer immediately at the new waterline.
    this.drawFoam(this.lastFoamTick);
  }

  private drawFoam(tick: number): void {
    const g = this.foamG;
    g.clear();
    const s = this.waterScale();
    if (s <= 0.1 || this.tier === 'collapsed' || this.tier === 'critical') return;
    const { x, y, rx, ry } = this.L.pond;
    g.lineStyle(3, 0xffffff, 0.42);
    for (let i = 0; i < N_PTS; i++) {
      if ((i + tick) % 3 === 0) continue; // dashes step around the shore
      const a0 = (i / N_PTS) * Math.PI * 2;
      const a1 = a0 + (Math.PI * 2) / N_PTS / 2.6;
      const m = this.mults[i] * s * 0.97;
      g.beginPath();
      g.moveTo(snap(x + Math.cos(a0) * rx * m), snap(y + Math.sin(a0) * ry * m));
      g.lineTo(snap(x + Math.cos(a1) * rx * m), snap(y + Math.sin(a1) * ry * m));
      g.strokePath();
    }
    // Horizontal glint streaks across the open water.
    if (this.tier === 'healthy') {
      g.lineStyle(2, GLINT, 0.4);
      for (let k = 0; k < 3; k++) {
        const yy = snap(y - ry * s * 0.3 + k * ry * s * 0.28);
        const half = rx * s * (0.42 - k * 0.08);
        const off = ((tick + k) % 4) * 4;
        g.beginPath();
        g.moveTo(snap(x - half + off), yy);
        g.lineTo(snap(x + half * 0.4 + off), yy);
        g.strokePath();
      }
    }
  }

  private drawCracks(g: Phaser.GameObjects.Graphics, s: number): void {
    const { x, y, rx, ry } = this.L.pond;
    const inner = Math.max(s, 0.16);
    g.lineStyle(2, CRACK, 0.8);
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2 + Math.sin(k * 12.9898) * 0.24;
      const midR = inner + (1 - inner) * 0.55;
      const x0 = snap(x + Math.cos(a) * rx * inner);
      const y0 = snap(y + Math.sin(a) * ry * inner);
      const x1 = snap(x + Math.cos(a + 0.08) * rx * midR);
      const y1 = snap(y + Math.sin(a + 0.08) * ry * midR);
      const x2 = snap(x + Math.cos(a - 0.04) * rx * 0.97);
      const y2 = snap(y + Math.sin(a - 0.04) * ry * 0.97);
      g.beginPath();
      g.moveTo(x0, y0);
      g.lineTo(x1, y1);
      g.lineTo(x2, y2);
      g.strokePath();
    }
  }

  private spawnRipple(): void {
    if (this.tier !== 'healthy' && this.tier !== 'low') return;
    if (this.liveRipples >= 2) return;
    const { x, y, rx, ry } = this.L.pond;
    const s = this.waterScale();
    const a = Math.random() * Math.PI * 2;
    const rr = Math.random() * 0.45;
    const g = this.scene.add.graphics().setDepth(6);
    g.lineStyle(2, 0xffffff, 0.42);
    g.strokeEllipse(0, 0, 22, 10);
    g.setPosition(x + Math.cos(a) * rx * s * rr, y + Math.sin(a) * ry * s * rr);
    g.setScale(0.3);
    this.liveRipples++;
    this.scene.tweens.add({
      targets: g,
      scale: 2.1,
      alpha: 0,
      duration: 2000,
      ease: 'Sine.easeOut',
      onComplete: () => {
        g.destroy();
        this.liveRipples--;
      },
    });
  }
}
