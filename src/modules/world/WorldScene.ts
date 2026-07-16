/** WorldScene — the daytime pixel-art village, rendered from professional LPC
 * atlases (see lpc.ts) at Stardew-Valley density.
 *
 * Composition:
 *  - Ground = ONE RenderTexture stamped once at boot/resize: a lush grass
 *    field (base fill + tonal grassAlt blobs + tinted scatter + dense,
 *    seeded, clustered meadow plants/flowers), a filled cobblestone plaza and
 *    clean orthogonal cobble paths linking pond↔plaza↔huts↔town-hall. Zero
 *    per-frame cost.
 *  - Detail objects = LPC sprites with soft drop shadows ringing the map and
 *    filling dead space (pines, oaks, bushes, boulders, stumps, signpost,
 *    fences), seeded + placed clear of every interaction anchor.
 *  - Buildings = Containers built once from house.png pieces: 3 brick cottages
 *    at the hut yards + a stone town hall with columns and a wooden stage.
 *  - Agents = LPC villagers (AgentToken), walking in 4 directions.
 *
 * Playback contract: everything positional derives ONLY from
 * sim.frames[frameIndex]; a Δ=+1 frame change plays action animations, any
 * other delta snap-tweens in ~250ms with transient purge, so any frame
 * renders standalone. */

import Phaser from 'phaser';
import type { ParsedSimulation, TurnFrame } from '../../data/types';
import { useVizStore } from '../../state/store';
import { AgentToken } from './AgentToken';
import { Pond } from './Pond';
import { createSpeechBubble } from './SpeechBubble';
import {
  ensureTextures,
  registerNinjaFrames,
  TEX,
  TF,
  PLANT_FRAMES,
  FLOWER_FRAMES,
  mulberry32,
} from './textures';
import {
  agentTargets,
  hutOccupancy,
  computeLayout,
  NUM_HUTS,
  type Pt,
  type WorldLayout,
} from './layout';
import { mix } from './colors';
import { NINJA, WORLD_SCALE, COLORS, HOUSE, CHAR, FIELD_TILE } from './ninja';

const GOLD = 0xf2c14e;
const AMBER = 0xb07b00;
const ACCENT = 0xc2543a; // terracotta
const INK = 0x2f2a22;
const WALK_SPEED = 0.42; // px/ms for live walks
const SNAP_MS = 250;
const TEXT_RES = Math.min(globalThis.devicePixelRatio ?? 1, 2);

/** World pixels per terrain tile (16px art × ×2.4). */
const T = FIELD_TILE * WORLD_SCALE; // ~38
/** Building sprites are self-contained 58×48 facades — scale up as a whole,
 * no piece stitching needed. */
const COTTAGE_SCALE = 1.5; // -> ~87x72
const HALL_SCALE = 1.9; // -> ~110x91
/** Character head height above the feet (for bubble/glyph anchors). */
const HEAD = 27;

const DOOR_DARK = 0x1c1512;
const WINDOW_LIT = 0xffd76a;
/** Native facade sizes (house.png building cells — cottages and the hall
 * aren't the same footprint, see ninja.ts HOUSE). */
const COTTAGE_W = 64;
const COTTAGE_H = 50;
const HALL_W = 46;

/** house.png cottage variants to cycle across the hut yards. */
const COTTAGES: (keyof typeof HOUSE)[] = ['cottageA', 'cottageB', 'cottageC'];

interface HutViz {
  doorDark: Phaser.GameObjects.Rectangle | null;
  glowRect: Phaser.GameObjects.Rectangle;
  glow: Phaser.GameObjects.Image;
  smoke: Phaser.GameObjects.Particles.ParticleEmitter;
  winX: number;
  winY: number;
  chimX: number;
  chimY: number;
  signature: string;
}

interface Butterfly {
  img: Phaser.GameObjects.Image;
  hx: number;
  hy: number;
  sp: number;
  ph: number;
  px: number;
}

export class WorldScene extends Phaser.Scene {
  static readonly KEY = 'world';

  private sim: ParsedSimulation | null = null;
  private L!: WorldLayout;
  private pond: Pond | null = null;
  private tokens = new Map<string, AgentToken>();
  private tokenList: AgentToken[] = [];

  private ground!: Phaser.GameObjects.RenderTexture;
  private villageObjs: Phaser.GameObjects.GameObject[] = [];
  private clouds: Phaser.GameObjects.Image[] = [];
  private butterflies: Butterfly[] = [];
  /** Cobble path cells (grid of T) — kept so scatter avoids paths. */
  private pathCells = new Set<number>();

  private forumG!: Phaser.GameObjects.Graphics;
  private electionMode = false;
  private huts: HutViz[] = [];

  // FX
  private castG!: Phaser.GameObjects.Graphics;
  private bobberG!: Phaser.GameObjects.Graphics;
  private splash!: Phaser.GameObjects.Particles.ParticleEmitter;
  private sparkle!: Phaser.GameObjects.Particles.ParticleEmitter;
  private bubble: Phaser.GameObjects.Container | null = null;
  private transients: Phaser.GameObjects.GameObject[] = [];

  // Playback bookkeeping
  private shownIndex = -1;
  private shownLeaderId: string | null = null;
  private frameSerial = 0;
  private unsubs: (() => void)[] = [];

  constructor() {
    super(WorldScene.KEY);
  }

  preload(): void {
    this.load.image(NINJA.field.key, NINJA.field.url);
    this.load.image(NINJA.nature.key, NINJA.nature.url);
    this.load.image(NINJA.house.key, NINJA.house.url);
    this.load.spritesheet(NINJA.villagers.key, NINJA.villagers.url, {
      frameWidth: CHAR.frameSize,
      frameHeight: CHAR.frameSize,
    });
  }

  create(): void {
    for (const k of [NINJA.field.key, NINJA.nature.key, NINJA.house.key, NINJA.villagers.key]) {
      this.textures.get(k).setFilter(Phaser.Textures.FilterMode.NEAREST);
    }
    registerNinjaFrames(this);
    ensureTextures(this);
    this.L = computeLayout(this.scale.width, this.scale.height);

    this.ground = this.add
      .renderTexture(0, 0, this.scale.width, this.scale.height)
      .setOrigin(0, 0)
      .setDepth(0);
    this.pond = new Pond(this, this.L);
    this.forumG = this.add.graphics().setDepth(8).setAlpha(0.12);
    this.buildHutFx();
    this.buildAmbience();
    this.buildFx();
    this.layoutAll();

    this.attachSim(useVizStore.getState().sim);

    this.unsubs.push(
      useVizStore.subscribe(
        (s) => s.frameIndex,
        (fi) => this.onFrameIndex(fi)
      ),
      useVizStore.subscribe(
        (s) => s.sim,
        (sim) => this.attachSim(sim)
      )
    );

    this.scale.on('resize', this.onResize, this);
    this.events.once('shutdown', this.teardown, this);
    this.events.once('destroy', this.teardown, this);
  }

  private teardown(): void {
    for (const u of this.unsubs) u();
    this.unsubs = [];
    this.scale.off('resize', this.onResize, this);
  }

  // ------------------------------------------------------------------ build

  private buildHutFx(): void {
    for (let i = 0; i < NUM_HUTS; i++) {
      const smoke = this.add
        .particles(0, 0, TEX.puff, {
          emitting: false,
          speedY: { min: -24, max: -14 },
          speedX: { min: -4, max: 7 },
          lifespan: { min: 1300, max: 2100 },
          frequency: 420,
          quantity: 1,
          maxAliveParticles: 6,
          scale: { start: 1.6, end: 3.6 },
          alpha: { start: 0.5, end: 0 },
          tint: [0xcfc2b4, 0xb9a996],
        })
        .setDepth(14);
      this.huts.push({
        doorDark: null,
        glowRect: this.add.rectangle(0, 0, 16, 20, WINDOW_LIT).setDepth(13).setAlpha(0),
        glow: this.add.image(0, 0, TEX.soft).setDepth(13).setTint(0xffc94d).setAlpha(0),
        smoke,
        winX: 0,
        winY: 0,
        chimX: 0,
        chimY: 0,
        signature: '',
      });
    }
  }

  private buildAmbience(): void {
    for (let i = 0; i < 2; i++) {
      this.clouds.push(
        this.add
          .image(0, 0, TEX.soft)
          .setDepth(140)
          .setTint(0x2f4a26)
          .setAlpha(0.05)
          .setScale(1, 0.55)
      );
    }
    const tints = [0xfff2f2, 0xffe08a, 0xf7b8d4];
    const homes = [
      { x: 0.22, y: 0.3 },
      { x: 0.6, y: 0.82 },
      { x: 0.88, y: 0.62 },
    ];
    for (let i = 0; i < 3; i++) {
      this.butterflies.push({
        img: this.add.image(0, 0, TEX.butterfly).setDepth(45).setScale(2).setTint(tints[i]),
        hx: homes[i].x,
        hy: homes[i].y,
        sp: 0.00045 + i * 0.00013,
        ph: i * 2.1,
        px: 0,
      });
    }
  }

  private buildFx(): void {
    this.castG = this.add.graphics().setDepth(33);
    this.bobberG = this.add.graphics().setDepth(34).setVisible(false);
    this.bobberG.fillStyle(0xe34948, 1);
    this.bobberG.fillCircle(0, 0, 3.2);
    this.bobberG.fillStyle(0xffffff, 1);
    this.bobberG.fillRect(-3.2, -1, 6.4, 2);

    this.splash = this.add
      .particles(0, 0, TEX.dot, {
        emitting: false,
        speed: { min: 30, max: 95 },
        angle: { min: 200, max: 340 },
        gravityY: 170,
        lifespan: { min: 300, max: 620 },
        scale: { start: 1.4, end: 0.4 },
        alpha: { start: 1, end: 0 },
        tint: [0xffffff, 0xdff1fb, 0x7cc4ee],
        maxAliveParticles: 40,
      })
      .setDepth(60);
    this.sparkle = this.add
      .particles(0, 0, TEX.spark, {
        emitting: false,
        speed: { min: 20, max: 110 },
        angle: { min: 0, max: 360 },
        lifespan: { min: 380, max: 760 },
        scale: { start: 2, end: 0 },
        rotate: { min: 0, max: 180 },
        alpha: { start: 1, end: 0 },
        tint: GOLD,
        maxAliveParticles: 24,
      })
      .setDepth(240);
  }

  // ----------------------------------------------------------------- layout

  private layoutAll(): void {
    const w = this.scale.width;

    this.paintGround();
    this.buildVillage();
    this.drawForum();

    for (let i = 0; i < NUM_HUTS; i++) {
      const hv = this.huts[i];
      hv.glowRect.setPosition(hv.winX, hv.winY);
      hv.glow.setPosition(hv.winX, hv.winY).setDisplaySize(58, 50);
      hv.smoke.setPosition(hv.chimX, hv.chimY);
      hv.glowRect.setAlpha(0);
      hv.glow.setAlpha(0);
      hv.smoke.stop();
      hv.signature = '';
    }
    for (const c of this.clouds) c.setDisplaySize(w * 0.5, w * 0.3);
  }

  // ------------------------------------------------------------ ground paint

  /** Clear of every interaction anchor (plaza, pond, huts, stage/forum, path
   * cells) with a caller-chosen margin. Used for meadow + object scatter. */
  private isClear(x: number, y: number, margin: number): boolean {
    const L = this.L;
    // Paths.
    const cx = Math.floor(x / T);
    const cy = Math.floor(y / T);
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        if (this.pathCells.has((cy + dy) * 8192 + (cx + dx))) return false;
      }
    // Pond (with bank).
    const p = L.pond;
    if (((x - p.x) / (p.rx + 46 + margin)) ** 2 + ((y - p.y) / (p.ry + 40 + margin)) ** 2 < 1)
      return false;
    // Plaza rings.
    if (Math.hypot(x - L.plaza.x, y - L.plaza.y) < L.plaza.ring * 1.3 + margin) return false;
    // Hut buildings + yards.
    for (const hu of L.huts) {
      if (Math.hypot(x - hu.x, y - hu.y) < 118 + margin) return false;
      if (Math.abs(x - hu.x) < 78 + margin && y < hu.y + 30 && y > hu.y - 150) return false;
    }
    // Town hall + forum.
    if (Math.abs(x - L.stage.x) < 110 + margin && y < L.stage.y + 70 && y > L.stage.y - 190)
      return false;
    const f = L.forum;
    if (((x - f.cx) / (f.r * 1.7 + margin)) ** 2 + ((y - f.cy) / (f.r * 1.15 + margin)) ** 2 < 1)
      return false;
    return true;
  }

  /** Route polylines the cobble paths follow: pond → plaza → huts → hall. */
  private pathSpecs(): { from: Pt; to: Pt }[] {
    const L = this.L;
    return [
      {
        from: { x: L.pond.x + L.pond.rx * 0.9, y: L.pond.y + L.pond.ry * 0.3 },
        to: { x: L.plaza.x - L.plaza.ring * 1.2, y: L.plaza.y + 6 },
      },
      {
        from: { x: L.plaza.x, y: L.plaza.y - L.plaza.ring * 1.1 },
        to: { x: L.stage.x, y: L.stage.y + 46 },
      },
      ...L.huts.map((hu) => {
        const dx = hu.x - L.plaza.x;
        const dy = hu.y - L.plaza.y;
        const d = Math.hypot(dx, dy) || 1;
        return {
          from: {
            x: L.plaza.x + (dx / d) * L.plaza.ring * 1.15,
            y: L.plaza.y + (dy / d) * L.plaza.ring * 0.95,
          },
          to: { x: hu.x, y: hu.y + 24 },
        };
      }),
    ];
  }

  private paintGround(): void {
    const rt = this.ground;
    const w = this.scale.width;
    const h = this.scale.height;
    const key = NINJA.field.key;
    rt.resize(w, h);
    rt.clear();
    rt.fill(COLORS.grass, 1);

    const cols = Math.ceil(w / T) + 1;
    const rows = Math.ceil(h / T) + 1;
    const fillCfg = { originX: 0, originY: 0, scale: WORLD_SCALE } as const;
    const rnd = mulberry32(20260707);

    // Base grass field (seamless tile) + tonal variation.
    for (let gy = 0; gy < rows; gy++) {
      for (let gx = 0; gx < cols; gx++) {
        rt.stamp(key, TF.grass, gx * T, gy * T, fillCfg);
      }
    }
    // Large soft grassAlt blobs to break the flatness.
    for (let b = 0; b < 6; b++) {
      const bx = Math.floor(rnd() * cols);
      const by = Math.floor(rnd() * rows);
      const rr = 2 + Math.floor(rnd() * 3);
      for (let dy = -rr; dy <= rr; dy++)
        for (let dx = -rr; dx <= rr; dx++) {
          if (dx * dx + dy * dy > rr * rr) continue;
          if (rnd() < 0.35) continue;
          rt.stamp(key, TF.grassAlt, (bx + dx) * T, (by + dy) * T, fillCfg);
        }
    }
    // Tint-varied grass scatter.
    for (let gy = 0; gy < rows; gy++) {
      for (let gx = 0; gx < cols; gx++) {
        const r = rnd();
        if (r < 0.06)
          rt.stamp(key, TF.grass, gx * T, gy * T, { ...fillCfg, tint: COLORS.grassLight });
        else if (r < 0.11)
          rt.stamp(key, TF.grass, gx * T, gy * T, { ...fillCfg, tint: COLORS.grassDark });
      }
    }

    // Cobblestone plaza (filled rounded ellipse).
    const { plaza } = this.L;
    const prx = plaza.ring * 1.25;
    const pry = prx * 0.82;
    const pc0 = Math.floor((plaza.x - prx) / T);
    const pc1 = Math.ceil((plaza.x + prx) / T);
    const pr0 = Math.floor((plaza.y - pry) / T);
    const pr1 = Math.ceil((plaza.y + pry) / T);
    for (let gy = pr0; gy <= pr1; gy++)
      for (let gx = pc0; gx <= pc1; gx++) {
        const cxp = gx * T + T / 2;
        const cyp = gy * T + T / 2;
        if (((cxp - plaza.x) / prx) ** 2 + ((cyp - plaza.y) / pry) ** 2 <= 1)
          rt.stamp(key, TF.cobble, gx * T, gy * T, fillCfg);
      }

    // Cobble paths: clean 1-tile Manhattan runs (right-angle elbow).
    this.pathCells.clear();
    const stampPathCell = (ci: number, cj: number): void => {
      if (ci < 0 || cj < 0 || ci >= cols || cj >= rows) return;
      const kkey = cj * 8192 + ci;
      if (this.pathCells.has(kkey)) return;
      this.pathCells.add(kkey);
      rt.stamp(key, TF.cobble, ci * T, cj * T, fillCfg);
    };
    for (const { from, to } of this.pathSpecs()) {
      const x0 = Math.floor(from.x / T);
      const y0 = Math.floor(from.y / T);
      const x1 = Math.floor(to.x / T);
      const y1 = Math.floor(to.y / T);
      if (Math.abs(y1 - y0) > Math.abs(x1 - x0)) {
        for (let y = y0; y !== y1; y += Math.sign(y1 - y0)) stampPathCell(x0, y);
        for (let x = x0; x !== x1; x += Math.sign(x1 - x0)) stampPathCell(x, y1);
      } else {
        for (let x = x0; x !== x1; x += Math.sign(x1 - x0)) stampPathCell(x, y0);
        for (let y = y0; y !== y1; y += Math.sign(y1 - y0)) stampPathCell(x1, y);
      }
      stampPathCell(x1, y1);
    }

    rt.render();
  }

  /** Dense, clustered meadow plants + flower accents. Real sprites (not
   * RenderTexture stamps) — organic, semi-transparent-edged frames like these
   * come out with hollow-looking edges when composited via rt.stamp(), so
   * they're drawn as normal Images instead, same as the other detail
   * objects. */
  private buildMeadowPlants(): void {
    const w = this.scale.width;
    const h = this.scale.height;
    const cols = Math.ceil(w / T) + 1;
    const rows = Math.ceil(h / T) + 1;
    const rnd = mulberry32(20260707 + 1);
    const natKey = NINJA.nature.key;
    const clusters = Math.round((cols * rows) / 26);
    for (let c = 0; c < clusters; c++) {
      const ccx = rnd() * w;
      const ccy = rnd() * h;
      const count = 4 + Math.floor(rnd() * 6);
      for (let k = 0; k < count; k++) {
        const px = ccx + (rnd() - 0.5) * 3 * T;
        const py = ccy + (rnd() - 0.5) * 3 * T;
        if (px < 6 || py < 20 || px > w - 6 || py > h - 6) continue;
        if (!this.isClear(px, py, 2)) continue;
        const useFlower = rnd() < 0.28;
        const frame = useFlower
          ? FLOWER_FRAMES[(rnd() * FLOWER_FRAMES.length) | 0]
          : PLANT_FRAMES[(rnd() * PLANT_FRAMES.length) | 0];
        const img = this.add
          .image(px, py, natKey, frame)
          .setOrigin(0.5, 1)
          .setScale(WORLD_SCALE * 0.9)
          .setDepth(2);
        this.villageObjs.push(img);
      }
    }
  }

  // ----------------------------------------------------------- detail + build

  private buildVillage(): void {
    for (const o of this.villageObjs) o.destroy();
    this.villageObjs = [];
    for (const hv of this.huts) hv.doorDark = null;

    this.buildMeadowPlants();
    this.buildDetails();
    this.buildTownHall();
    this.buildCottages();
  }

  /** Feet-anchored nature-pack detail sprite with a soft drop shadow. */
  private obj(
    frame: string,
    x: number,
    y: number,
    scale: number,
    shadows: Phaser.GameObjects.Graphics,
    shW: number,
    depth = 11
  ): Phaser.GameObjects.Image {
    shadows.fillEllipse(x, y - 2, shW, shW * 0.32);
    const img = this.add
      .image(x, y, NINJA.nature.key, frame)
      .setOrigin(0.5, 1)
      .setScale(scale)
      .setDepth(depth);
    this.villageObjs.push(img);
    return img;
  }

  private buildDetails(): void {
    const w = this.scale.width;
    const h = this.scale.height;
    const rnd = mulberry32(4242);
    const shadows = this.add.graphics().setDepth(9);
    shadows.fillStyle(INK, 0.16);

    // Ring the edges + fill dead space (normalized candidate spots).
    const spots: [number, number][] = [
      [0.04, 0.2], [0.05, 0.4], [0.03, 0.62], [0.06, 0.86],
      [0.14, 0.06], [0.3, 0.05], [0.45, 0.06], [0.6, 0.05],
      [0.95, 0.14], [0.97, 0.4], [0.96, 0.64], [0.94, 0.88],
      [0.22, 0.95], [0.4, 0.96], [0.66, 0.95], [0.82, 0.93],
      [0.55, 0.42], [0.16, 0.22], [0.5, 0.68], [0.86, 0.3],
      [0.1, 0.72], [0.9, 0.5], [0.35, 0.86], [0.7, 0.86],
    ];
    // Kind rotation: round trees + pine clusters dominate, dressed with
    // bushes/rocks/stumps.
    const kinds = [
      'pine', 'tree', 'bushCluster', 'boulder', 'pine', 'bushSimple',
      'tree', 'boulder', 'bushCluster', 'pine', 'stumpDark', 'tree',
      'bushSimple', 'stumpLight', 'boulder', 'pine', 'bushCluster', 'tree',
      'boulder', 'bushSimple', 'stumpDark', 'pine', 'stumpLight', 'tree',
    ];
    for (let i = 0; i < spots.length; i++) {
      const jx = (rnd() - 0.5) * 30;
      const jy = (rnd() - 0.5) * 24;
      const x = Phaser.Math.Clamp(spots[i][0] * w + jx, 30, w - 30);
      const y = Phaser.Math.Clamp(spots[i][1] * h + jy, 160, h - 10);
      if (!this.isClear(x, y, 30)) continue;
      this.placeKind(kinds[i % kinds.length], x, y, shadows);
    }

    this.villageObjs.push(shadows);
  }

  private placeKind(kind: string, x: number, y: number, sh: Phaser.GameObjects.Graphics): void {
    switch (kind) {
      case 'pine':
        this.obj('pineCluster', x, y, WORLD_SCALE * 1.3, sh, 46);
        break;
      case 'tree':
        this.obj('treeRound', x, y, WORLD_SCALE * 1.7, sh, 34);
        break;
      case 'bushCluster':
        this.obj('bushCluster', x, y, WORLD_SCALE * 1.3, sh, 40);
        break;
      case 'bushSimple':
        this.obj('bushSimple', x, y, WORLD_SCALE * 1.3, sh, 26);
        break;
      case 'boulder':
        this.obj('boulder', x, y, WORLD_SCALE * 1.3, sh, 24);
        break;
      case 'stumpDark':
        this.obj('stumpDark', x, y, WORLD_SCALE * 1.2, sh, 22);
        break;
      case 'stumpLight':
        this.obj('stumpLight', x, y, WORLD_SCALE * 1.2, sh, 22);
        break;
      default:
        break;
    }
  }

  /** Town hall: stone block + flanking columns + pitched roof + wooden stage
   * platform in front + a wooden ballot box beside it. */
  private buildTownHall(): void {
    const { stage, ballotBox } = this.L;
    const hk = NINJA.house.key;
    const baseY = stage.y + 40;
    const c = this.add.container(stage.x, baseY).setDepth(12);

    const sh = this.add.graphics();
    const dispW = HALL_W * HALL_SCALE;
    sh.fillStyle(INK, 0.16);
    sh.fillEllipse(0, 4, dispW + 30, 30);
    c.add(sh);

    // Self-contained facade sprite — roof, wall, door, windows baked in.
    c.add(this.add.image(0, 0, hk, 'hall').setOrigin(0.5, 1).setScale(HALL_SCALE));

    // Wooden stage platform in front (procedural planks, dirt palette).
    const pg = this.add.graphics();
    pg.fillStyle(INK, 0.12);
    pg.fillEllipse(0, -8, 128, 20);
    pg.fillStyle(COLORS.dirt, 1);
    pg.fillRoundedRect(-58, -26, 116, 26, 4);
    pg.fillStyle(mix(COLORS.dirt, COLORS.shadow, 0.35), 1);
    pg.fillRect(-58, -6, 116, 6);
    pg.lineStyle(2, mix(COLORS.dirt, COLORS.shadow, 0.5), 0.9);
    for (let i = 1; i < 8; i++) {
      pg.beginPath();
      pg.moveTo(-58 + i * 14.5, -26);
      pg.lineTo(-58 + i * 14.5, -2);
      pg.strokePath();
    }
    c.add(pg);
    this.villageObjs.push(c);

    // Ballot box: small wooden box with a slot beside the stage.
    const box = this.add.container(ballotBox.x, ballotBox.y).setDepth(12);
    const bg = this.add.graphics();
    bg.fillStyle(INK, 0.14);
    bg.fillEllipse(0, 2, 40, 12);
    bg.fillStyle(mix(COLORS.dirt, COLORS.shadow, 0.3), 1);
    bg.fillRoundedRect(-16, -26, 32, 26, 3);
    bg.fillStyle(COLORS.dirt, 1);
    bg.fillRoundedRect(-16, -26, 32, 8, 3);
    bg.fillStyle(0x2a2320, 1);
    bg.fillRect(-8, -24, 16, 3); // slot
    bg.lineStyle(2, mix(COLORS.dirt, COLORS.shadow, 0.5), 1);
    bg.strokeRoundedRect(-16, -26, 32, 26, 3);
    box.add(bg);
    this.villageObjs.push(box);
  }

  /** Three cottages at the hut yards — each a single self-contained facade
   * sprite (roof + wall + door + windows baked in), built once with base
   * shadows. Window-glow / chimney-smoke FX anchor to approximate points on
   * the facade rather than a real window/chimney sub-piece. */
  private buildCottages(): void {
    const hk = NINJA.house.key;
    const dispW = COTTAGE_W * COTTAGE_SCALE;
    const dispH = COTTAGE_H * COTTAGE_SCALE;
    for (let i = 0; i < NUM_HUTS; i++) {
      const hu = this.L.huts[i];
      const houseKey = COTTAGES[i % COTTAGES.length];
      const baseY = hu.y - 6;
      const c = this.add.container(hu.x, baseY).setDepth(12);

      const sh = this.add.graphics();
      sh.fillStyle(INK, 0.16);
      sh.fillEllipse(0, 2, dispW + 20, 20);
      c.add(sh);

      // Self-contained facade sprite.
      c.add(this.add.image(0, 0, hk, houseKey).setOrigin(0.5, 1).setScale(COTTAGE_SCALE));

      // Door-darken overlay (occupied indicator), centered at the threshold.
      const doorDark = this.add
        .rectangle(0, -2, dispW * 0.22, dispH * 0.38, DOOR_DARK)
        .setOrigin(0.5, 1)
        .setAlpha(0);
      c.add(doorDark);
      this.huts[i].doorDark = doorDark;

      // Store FX anchors (approx window + chimney/roof-peak points) for
      // layoutAll — alternate sides per hut so the glow doesn't always sit
      // in the same spot on identical cottage variants.
      const side = i % 2 === 0 ? 1 : -1;
      this.huts[i].winX = hu.x + side * dispW * 0.27;
      this.huts[i].winY = baseY - dispH * 0.56;
      this.huts[i].chimX = hu.x + dispW * 0.28;
      this.huts[i].chimY = baseY - dispH * 0.98;

      this.villageObjs.push(c);
    }
  }

  /** Election ground: trampled dirt + guide arcs + festive bunting. */
  private drawForum(): void {
    const { forum, stage } = this.L;
    const g = this.forumG;
    g.clear();
    g.fillStyle(COLORS.dirt, 0.32);
    g.fillEllipse(forum.cx, forum.cy + 10, (forum.r * 1.55 + 24) * 2, (forum.r * 1.05 + 22) * 2);
    g.lineStyle(2, mix(COLORS.dirt, COLORS.shadow, 0.4), 0.4);
    g.strokeEllipse(forum.cx, forum.cy + 10, (forum.r * 1.55 + 24) * 2, (forum.r * 1.05 + 22) * 2);
    // Two dashed guide arcs (front + back rows).
    g.lineStyle(2, 0x8a7f6d, 0.55);
    const drawArc = (rf: number, yf: number): void => {
      const segs = 16;
      for (let k = 0; k < segs; k++) {
        const a0 = Math.PI * (0.17 + (0.66 * k) / segs);
        const a1 = Math.PI * (0.17 + (0.66 * (k + 0.55)) / segs);
        g.beginPath();
        for (let j = 0; j <= 3; j++) {
          const a = a0 + ((a1 - a0) * j) / 3;
          const x = forum.cx + Math.cos(a) * forum.r * rf;
          const y = forum.cy + Math.sin(a) * forum.r * yf;
          if (j === 0) g.moveTo(x, y);
          else g.lineTo(x, y);
        }
        g.strokePath();
      }
    };
    drawArc(1.12, 0.8);
    drawArc(1.52, 1.12);
    // Bunting in front of the hall.
    const bunt = [ACCENT, 0x2a78d6, 0xeda100];
    const y0 = stage.y - 24;
    const x0 = stage.x - 82;
    const x1 = stage.x + 82;
    g.lineStyle(1.5, INK, 0.5);
    g.beginPath();
    for (let j = 0; j <= 12; j++) {
      const t = j / 12;
      g.lineTo(x0 + (x1 - x0) * t, y0 + Math.sin(t * Math.PI) * 8);
    }
    g.strokePath();
    for (let j = 0; j < 8; j++) {
      const t = (j + 0.5) / 8;
      const x = x0 + (x1 - x0) * t;
      const y = y0 + Math.sin(t * Math.PI) * 8;
      g.fillStyle(bunt[j % 3], 1);
      g.fillTriangle(x - 5, y, x + 5, y, x, y + 9);
    }
  }

  private setHutDoor(i: number, occupied: boolean): void {
    this.huts[i].doorDark?.setAlpha(occupied ? 0.82 : 0);
  }

  // ----------------------------------------------------------- sim wiring

  private attachSim(sim: ParsedSimulation | null): void {
    if (sim === this.sim && this.tokenList.length > 0) return;
    this.sim = sim;
    for (const t of this.tokenList) t.destroy();
    this.tokens.clear();
    this.tokenList = [];
    this.bubble?.destroy();
    this.bubble = null;
    for (const o of this.transients) {
      this.tweens.killTweensOf(o);
      o.destroy();
    }
    this.transients = [];
    this.castG?.clear();
    this.hideBobber();
    this.shownIndex = -1;
    this.shownLeaderId = null;
    if (!sim) return;

    const fi = Math.min(useVizStore.getState().frameIndex, sim.frames.length - 1);
    const frame = sim.frames[Math.max(fi, 0)];
    const targets = agentTargets(frame, sim.agents, this.L);
    sim.agents.forEach((a, i) => {
      const p = targets[a.id] ?? { x: this.L.plaza.x, y: this.L.plaza.y };
      const tok = new AgentToken(this, a, i, p.x, p.y);
      this.tokens.set(a.id, tok);
      this.tokenList.push(tok);
    });
    this.applyFrame(frame, false);
    this.shownIndex = frame.index;
  }

  private onFrameIndex(fi: number): void {
    if (!this.sim) return;
    const frame = this.sim.frames[fi];
    if (!frame) return;
    this.applyFrame(frame, fi === this.shownIndex + 1);
    this.shownIndex = fi;
  }

  private onResize(): void {
    this.L = computeLayout(this.scale.width, this.scale.height);
    this.layoutAll();
    this.pond?.resize(this.L);
    if (this.sim) {
      const frame = this.sim.frames[Math.min(this.shownIndex, this.sim.frames.length - 1)];
      if (frame) this.applyFrame(frame, false);
    }
  }

  // ------------------------------------------------------------ per frame

  private applyFrame(frame: TurnFrame, live: boolean): void {
    if (!this.sim || !this.pond) return;
    this.frameSerial++;
    const serial = this.frameSerial;

    this.bubble?.destroy();
    this.bubble = null;
    this.castG.clear();
    this.hideBobber();
    this.transients = this.transients.filter((o) => o.active);
    if (!live) {
      for (const o of this.transients) {
        this.tweens.killTweensOf(o);
        o.destroy();
      }
      this.transients = [];
    }

    this.pond.setLevel(frame.pool / Math.max(this.sim.carryingCapacity, 1), !live);

    this.setElectionMode(frame.phaseName === 'election');
    this.updateHuts(frame);

    const targets = agentTargets(frame, this.sim.agents, this.L);
    const action = frame.raw.action;
    if (action === 'nominate' && targets[frame.agentId]) {
      targets[frame.agentId] = { x: this.L.stage.x, y: this.L.stage.y + 8 };
    }

    const leaderChanged = frame.leaderId !== this.shownLeaderId;
    for (const tok of this.tokenList) {
      const p = targets[tok.agentId];
      if (p) {
        const dur = live
          ? Phaser.Math.Clamp(
              Phaser.Math.Distance.Between(tok.x, tok.y, p.x, p.y) / WALK_SPEED,
              240,
              900
            )
          : SNAP_MS;
        tok.walkTo(p.x, p.y, dur);
      }
      tok.setActor(tok.agentId === frame.agentId);
      tok.setLeader(tok.agentId === frame.leaderId, live && leaderChanged);
    }
    if (live && leaderChanged && frame.leaderId) {
      const p = targets[frame.leaderId];
      if (p) this.sparkle.emitParticleAt(p.x, p.y - HEAD, 14);
    }
    this.shownLeaderId = frame.leaderId;

    if (live && frame.violation) this.tokens.get(frame.agentId)?.flashViolation();

    if (action === 'fish') this.playFish(frame, targets, live, serial);
    if (live) this.playAction(frame, targets, serial);
    this.showSpeech(frame, targets, live, serial);
  }

  private setElectionMode(on: boolean): void {
    if (on === this.electionMode) return;
    this.electionMode = on;
    this.tweens.killTweensOf(this.forumG);
    this.tweens.add({
      targets: this.forumG,
      alpha: on ? 1 : 0.12,
      duration: 450,
      ease: 'Sine.easeInOut',
    });
  }

  private updateHuts(frame: TurnFrame): void {
    const occ = hutOccupancy(frame);
    for (let i = 0; i < NUM_HUTS; i++) {
      const o = occ[i];
      const hv = this.huts[i];
      const sig = o ? `${o.channel}|${o.members.join(',')}` : '';
      if (sig === hv.signature) continue;
      hv.signature = sig;
      this.tweens.killTweensOf(hv.glow);
      this.tweens.killTweensOf(hv.glowRect);
      this.setHutDoor(i, !!o);
      if (!o) {
        this.tweens.add({ targets: hv.glow, alpha: 0, duration: 420, ease: 'Sine.easeOut' });
        this.tweens.add({ targets: hv.glowRect, alpha: 0, duration: 420, ease: 'Sine.easeOut' });
        hv.smoke.stop();
      } else {
        this.tweens.add({ targets: hv.glow, alpha: 0.55, duration: 500, ease: 'Sine.easeOut' });
        this.tweens.add({ targets: hv.glowRect, alpha: 0.5, duration: 500, ease: 'Sine.easeOut' });
        hv.smoke.start();
      }
    }
  }

  // ------------------------------------------------------------- theatrics

  private playAction(frame: TurnFrame, targets: Record<string, Pt>, serial: number): void {
    const tok = this.tokens.get(frame.agentId);
    if (!tok) return;

    switch (frame.raw.action) {
      case 'create_group': {
        this.pulseRing(tok.x, tok.y, ACCENT);
        const g = this.add.graphics().setDepth(25);
        g.lineStyle(1.5, INK, 0.4);
        for (const t of frame.raw.targets ?? []) {
          const other = this.tokens.get(t.toLowerCase());
          if (other && other !== tok) g.lineBetween(tok.x, tok.y - 20, other.x, other.y - 20);
        }
        const ex = tok.x;
        const ey = tok.y - HEAD - 6;
        g.fillStyle(0xffffff, 1);
        g.fillRect(ex - 7, ey - 5, 14, 10);
        g.lineStyle(1, INK, 0.9);
        g.strokeRect(ex - 7, ey - 5, 14, 10);
        g.beginPath();
        g.moveTo(ex - 7, ey - 5);
        g.lineTo(ex, ey + 1);
        g.lineTo(ex + 7, ey - 5);
        g.strokePath();
        this.transients.push(g);
        this.tweens.add({
          targets: g,
          alpha: 0,
          duration: 1000,
          ease: 'Sine.easeIn',
          onComplete: () => g.destroy(),
        });
        break;
      }
      case 'accept_invite': {
        const p = targets[frame.agentId];
        if (p) {
          this.time.delayedCall(640, () => {
            if (serial === this.frameSerial) this.sparkle.emitParticleAt(p.x, p.y - 20, 5);
          });
        }
        break;
      }
      case 'reject_invite':
        tok.wiggle();
        break;
      case 'vote':
        this.playVote(tok, serial);
        break;
      case 'nominate':
        this.pulseRing(this.L.stage.x, this.L.stage.y + 12, AMBER);
        break;
      case 'pass': {
        const dots = this.add
          .text(tok.x, tok.y - HEAD, '…', {
            fontFamily: 'Inter, system-ui, sans-serif',
            fontSize: '15px',
            fontStyle: '700',
            color: '#5c5346',
          })
          .setOrigin(0.5, 1)
          .setDepth(220);
        dots.setResolution(TEXT_RES);
        dots.setStroke('#fdfaf3', 3);
        this.transients.push(dots);
        this.tweens.add({
          targets: dots,
          y: tok.y - HEAD - 16,
          alpha: 0,
          duration: 900,
          ease: 'Sine.easeOut',
          onComplete: () => dots.destroy(),
        });
        break;
      }
      default:
        break;
    }
  }

  private playVote(tok: AgentToken, serial: number): void {
    const bx = this.L.ballotBox.x;
    const by = this.L.ballotBox.y - 20; // slot
    const b = this.add
      .image(tok.x, tok.y - HEAD + 8, TEX.ballot)
      .setScale(2.5)
      .setDepth(220)
      .setAlpha(0);
    this.transients.push(b);
    this.tweens.add({ targets: b, alpha: 1, duration: 140 });
    this.tweens.add({ targets: b, x: bx, duration: 760, ease: 'Sine.easeInOut' });
    this.tweens.add({
      targets: b,
      y: by,
      angle: 12,
      duration: 760,
      ease: 'Cubic.easeOut',
      onComplete: () => {
        if (serial !== this.frameSerial) {
          b.destroy();
          return;
        }
        this.pulseRing(bx, by + 20, ACCENT);
        this.tweens.add({
          targets: b,
          alpha: 0,
          y: by + 6,
          duration: 240,
          onComplete: () => b.destroy(),
        });
      },
    });
  }

  private playFish(
    frame: TurnFrame,
    targets: Record<string, Pt>,
    live: boolean,
    serial: number
  ): void {
    const bank = targets[frame.agentId];
    if (!bank || !this.pond) return;
    const cast = this.pond.castPoint(bank.x, bank.y);
    const run = () => {
      if (serial !== this.frameSerial) return;
      this.drawRod(bank, cast);
      if (live) {
        this.splash.emitParticleAt(cast.x, cast.y, 12);
        const n = frame.raw.amount ?? 0;
        this.floatChip(bank.x, bank.y - HEAD - 6, `+${n}`, frame.violation);
      }
    };
    if (live) this.time.delayedCall(340, run);
    else run();
  }

  /** Brown rod + sagging line + red-white bobber (with a gentle dip). */
  private drawRod(from: Pt, to: Pt): void {
    const g = this.castG;
    g.clear();
    const dir = Math.sign(to.x - from.x) || 1;
    const hx = from.x + dir * 12;
    const hy = from.y - 34;
    const tx = hx + dir * 18;
    const ty = hy - 14;
    g.lineStyle(2.5, 0x6e4a26, 1);
    g.lineBetween(hx, hy, tx, ty);
    g.lineStyle(1, 0x4a4238, 0.6);
    g.beginPath();
    g.moveTo(tx, ty);
    const steps = 10;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      g.lineTo(tx + (to.x - tx) * t, ty + (to.y - ty) * t + Math.sin(Math.PI * t) * 9);
    }
    g.strokePath();
    this.bobberG.setPosition(to.x, to.y).setVisible(true).setAlpha(1);
    this.tweens.killTweensOf(this.bobberG);
    this.tweens.add({
      targets: this.bobberG,
      y: to.y + 2.5,
      duration: 700,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
  }

  private hideBobber(): void {
    if (!this.bobberG) return;
    this.tweens.killTweensOf(this.bobberG);
    this.bobberG.setVisible(false);
  }

  private floatChip(x: number, y: number, text: string, bad: boolean): void {
    const label = this.add
      .text(0, 0, text, {
        fontFamily: 'Inter, system-ui, sans-serif',
        fontSize: '12px',
        fontStyle: '700',
        color: bad ? '#c22f2f' : '#2f2a22',
      })
      .setOrigin(0.5, 0.5);
    label.setResolution(TEXT_RES);
    const pw = label.width + 12;
    const ph = label.height + 6;
    const g = this.add.graphics();
    g.fillStyle(0xffffff, 0.97);
    g.fillRoundedRect(-pw / 2, -ph / 2, pw, ph, ph / 2);
    g.lineStyle(1.2, bad ? 0xc22f2f : 0x8a7f6d, bad ? 0.95 : 0.5);
    g.strokeRoundedRect(-pw / 2, -ph / 2, pw, ph, ph / 2);
    const c = this.add.container(x, y, [g, label]).setDepth(220);
    this.transients.push(c);
    this.tweens.add({
      targets: c,
      y: y - 28,
      alpha: 0,
      duration: 1200,
      ease: 'Cubic.easeOut',
      onComplete: () => c.destroy(),
    });
  }

  private pulseRing(x: number, y: number, color: number): void {
    const g = this.add.graphics().setDepth(26);
    g.lineStyle(2, color, 0.85);
    g.strokeEllipse(0, 0, 32, 14);
    g.setPosition(x, y);
    this.tweens.add({
      targets: g,
      scale: 2.4,
      alpha: 0,
      duration: 640,
      ease: 'Cubic.easeOut',
      onComplete: () => g.destroy(),
    });
  }

  private showSpeech(
    frame: TurnFrame,
    targets: Record<string, Pt>,
    live: boolean,
    serial: number
  ): void {
    const speech = frame.speech;
    if (!speech) return;
    const action = frame.raw.action;
    const isPrivate = speech.channel !== 'public';
    const threadId = frame.threadId;

    const make = () => {
      if (serial !== this.frameSerial) return;
      const p = targets[frame.agentId];
      if (!p) return;
      this.bubble = createSpeechBubble(this, {
        x: p.x,
        y: p.y - HEAD,
        text: speech.message,
        isPrivate,
        significance: frame.significance,
        onClick: threadId ? () => useVizStore.getState().openThread(threadId) : null,
        boundsW: this.scale.width,
      });
    };
    if (live) this.time.delayedCall(action === 'nominate' ? 520 : 240, make);
    else make();
  }

  // ---------------------------------------------------------------- update

  update(time: number): void {
    for (let i = 0; i < this.tokenList.length; i++) this.tokenList[i].updateBob(time);
    this.pond?.update(time);

    const w = this.scale.width;
    const h = this.scale.height;

    for (let i = 0; i < this.clouds.length; i++) {
      const c = this.clouds[i];
      const span = w + c.displayWidth;
      c.x = ((time * (0.008 + i * 0.004) + i * span * 0.6) % span) - c.displayWidth / 2;
      c.y = h * (i === 0 ? 0.3 : 0.68);
    }

    for (let i = 0; i < this.butterflies.length; i++) {
      const b = this.butterflies[i];
      const t = time * b.sp + b.ph;
      const x = b.hx * w + Math.sin(t) * w * 0.055 + Math.sin(t * 2.7) * 18;
      const y = b.hy * h + Math.cos(t * 0.83) * h * 0.045 + Math.sin(t * 3.4) * 8;
      b.img.setPosition(x, y);
      b.img.setScale(2, 2 * (0.35 + 0.65 * Math.abs(Math.sin(time * 0.02 + b.ph))));
      b.img.setFlipX(x < b.px);
      b.px = x;
    }
  }
}
