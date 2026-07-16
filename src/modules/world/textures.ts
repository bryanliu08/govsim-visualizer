/** World-scene texture setup for the LPC art pipeline.
 *
 * Two jobs:
 *  1. registerLpcFrames() — carves named sub-frames out of the big LPC atlas
 *     images (terrain.png, house.png) so terrain fills / detail objects /
 *     house pieces can be stamped into the ground RenderTexture or spawned as
 *     sprites by name. Idempotent per texture manager.
 *  2. ensureTextures() — bakes the few tiny FX glyphs that have no LPC
 *     equivalent (crown, sparkle, ballot slip, smoke puff, butterfly, soft
 *     glow). Native pixel size, displayed scaled with NEAREST filtering.
 *
 * All baked keys are wv- prefixed; LPC frame names are plain (unique within
 * their host texture). mulberry32 gives deterministic scatter. */

import Phaser from 'phaser';
import { NINJA, FIELD_FILL, FIELD_BLOB, OBJ, GRASS_TUFTS, HOUSE, type TRect } from './ninja';

export const TEX = {
  soft: 'wv-soft', // radial white glow (window light, cloud shadows)
  dot: 'wv-dot', // 3x3 white square (splash / generic pixel particles)
  spark: 'wv-spark', // 4-point pixel sparkle (leader celebration)
  crown: 'wv-crown', // gold pixel crown
  ballot: 'wv-ballot', // white ballot slip
  puff: 'wv-puff', // 3x3 square (chimney smoke)
  butterfly: 'wv-butterfly', // white pixel butterfly (tinted per instance)
} as const;

/** Terrain frame names (registered on the ninja field atlas). */
export const TF = {
  grass: 't-grass',
  grassAlt: 't-grassAlt',
  cobble: 't-cobble',
  sand: 't-sand',
} as const;

/** Terrain blob frame names (rounded meadow-patch stamps). */
export const TB = {
  grass: 'tb-grass',
  grassAlt: 'tb-grassAlt',
  cobble: 'tb-cobble',
} as const;

/** Plant / flower accent frame names (grass tufts, deterministic per index). */
export const PLANT_FRAMES = GRASS_TUFTS.map((_, i) => `plant-${i}`);
export const FLOWER_FRAMES = ['flower-sunflower', 'flower-poppy', 'flower-daisy', 'flower-clover'];

/** Tiny seeded PRNG so procedural scatter is stable across redraws. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Carve every terrain-fill / object / plant / house rect into a named frame
 * on its host atlas so it can be stamped or spawned by name. Safe to call
 * more than once (guarded by Texture.has). */
export function registerNinjaFrames(scene: Phaser.Scene): void {
  const field = scene.textures.get(NINJA.field.key);
  const nature = scene.textures.get(NINJA.nature.key);
  const house = scene.textures.get(NINJA.house.key);

  const add = (tex: Phaser.Textures.Texture, name: string, r: TRect): void => {
    if (!tex.has(name)) tex.add(name, 0, r.x, r.y, r.w, r.h);
  };

  add(field, TF.grass, FIELD_FILL.grass);
  add(field, TF.grassAlt, FIELD_FILL.grassDark);
  add(field, TF.cobble, FIELD_FILL.dirt);
  add(field, TF.sand, FIELD_FILL.dirt);
  add(field, TB.grass, FIELD_BLOB.grass);
  add(field, TB.grassAlt, FIELD_BLOB.grassDark);
  add(field, TB.cobble, FIELD_BLOB.dirt);

  for (const [k, r] of Object.entries(OBJ)) add(nature, k, r as TRect);
  GRASS_TUFTS.forEach((r, i) => add(nature, PLANT_FRAMES[i], r));
  add(nature, 'flower-sunflower', OBJ.sunflower);
  add(nature, 'flower-poppy', OBJ.poppy);
  add(nature, 'flower-daisy', OBJ.daisy);
  add(nature, 'flower-clover', OBJ.clover);

  for (const [k, r] of Object.entries(HOUSE)) add(house, k, r as TRect);
}

function px(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  w: number,
  h: number,
  c: number
): void {
  g.fillStyle(c, 1);
  g.fillRect(x, y, w, h);
}

function bake(
  scene: Phaser.Scene,
  key: string,
  w: number,
  h: number,
  draw: (g: Phaser.GameObjects.Graphics) => void
): void {
  const t = scene.textures;
  if (t.exists(key)) return;
  const g = scene.add.graphics();
  draw(g);
  g.generateTexture(key, w, h);
  g.destroy();
  t.get(key).setFilter(Phaser.Textures.FilterMode.NEAREST);
}

export function ensureTextures(scene: Phaser.Scene): void {
  const t = scene.textures;

  // Soft radial glow — the one intentionally smooth texture (light + shade).
  if (!t.exists(TEX.soft)) {
    const size = 128;
    const ct = t.createCanvas(TEX.soft, size, size);
    if (ct) {
      const ctx = ct.context;
      const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.32, 'rgba(255,255,255,0.5)');
      g.addColorStop(0.7, 'rgba(255,255,255,0.12)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, size, size);
      ct.refresh();
    }
  }

  bake(scene, TEX.dot, 3, 3, (g) => px(g, 0, 0, 3, 3, 0xffffff));
  bake(scene, TEX.puff, 3, 3, (g) => px(g, 0, 0, 3, 3, 0xffffff));

  // 4-point pixel star.
  bake(scene, TEX.spark, 7, 7, (g) => {
    px(g, 3, 0, 1, 2, 0xffffff);
    px(g, 3, 5, 1, 2, 0xffffff);
    px(g, 0, 3, 2, 1, 0xffffff);
    px(g, 5, 3, 2, 1, 0xffffff);
    px(g, 2, 2, 3, 3, 0xffffff);
  });

  // Gold pixel crown (displayed at ×2 over the LPC villagers).
  bake(scene, TEX.crown, 9, 5, (g) => {
    const gold = 0xf2c14e;
    px(g, 0, 0, 1, 2, gold);
    px(g, 4, 0, 1, 2, gold);
    px(g, 8, 0, 1, 2, gold);
    px(g, 0, 2, 9, 2, gold);
    px(g, 0, 4, 9, 1, 0xc79126);
    px(g, 4, 2, 1, 1, 0xe34948); // jewel
  });

  // White ballot slip with ink lines + green check.
  bake(scene, TEX.ballot, 8, 10, (g) => {
    px(g, 0, 0, 8, 10, 0xffffff);
    px(g, 1, 2, 6, 1, 0xb5a98f);
    px(g, 1, 4, 6, 1, 0xb5a98f);
    px(g, 2, 7, 1, 1, 0x0ca30c);
    px(g, 3, 8, 1, 1, 0x0ca30c);
    px(g, 4, 7, 1, 1, 0x0ca30c);
    px(g, 5, 6, 1, 1, 0x0ca30c);
  });

  // White butterfly (tinted per instance), dark body.
  bake(scene, TEX.butterfly, 7, 5, (g) => {
    px(g, 0, 0, 3, 2, 0xffffff);
    px(g, 4, 0, 3, 2, 0xffffff);
    px(g, 0, 2, 2, 2, 0xffffff);
    px(g, 5, 2, 2, 2, 0xffffff);
    px(g, 3, 1, 1, 3, 0x4a4238);
  });
}
