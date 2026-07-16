/** Asset manifest for the "Ninja Adventure" CC0 pixel-art pack (see
 * public/assets/ninja/CREDITS.txt). Replaces the old hand-sliced LPC atlas —
 * every rect below was pixel-verified against labeled, grid-overlaid contact
 * sheets before use (cropped and rendered during asset curation), so
 * composing them needs no further stitching.
 *
 * field.png    — 80x240, five 48x48 color bands (dirt, light grass, dark
 *                grass, blossom, snow), each band = 3x3 rounded "blob" tile
 *                at cols 0-2 + a flat seamless 16x16 swatch at col 3.
 * nature.png   — 384x336, irregular self-contained objects (trees, bushes,
 *                stumps, rocks, flowers) — each rect below is one complete
 *                sprite, no cropping mid-object.
 * house.png    — self-contained building facades (roof+wall+door+windows
 *                baked into one sprite) in a row: building i occupies
 *                x=[i*58, i*58+58), y=[0,48).
 * villagers.png — 15 character variants stacked vertically, each a 64x80
 *                block: rows 0-63 = Walk (4 cols x 4 rows @16px — rows are
 *                near-identical "bob" frames in this art style, not true
 *                4-directional facings), rows 64-79 = Idle (4 cols @16px).
 *                Movement direction is conveyed with a horizontal flip
 *                (scaleX -1 when heading left), not by row selection.
 */

export const NINJA = {
  field: { key: 'nj-field', url: '/assets/ninja/field.png' },
  nature: { key: 'nj-nature', url: '/assets/ninja/nature.png' },
  house: { key: 'nj-house', url: '/assets/ninja/house.png' },
  villagers: { key: 'nj-villagers', url: '/assets/ninja/villagers.png' },
} as const;

export const WORLD_SCALE = 2.4; // 16px art -> ~38px world tiles
export const FIELD_TILE = 16; // native px per field.png fill/blob cell

export interface TRect {
  x: number;
  y: number;
  w: number;
  h: number;
}
export const rect = (x: number, y: number, w: number, h: number): TRect => ({ x, y, w, h });

/* ---------------- terrain fills (field.png) --------------------------- */

/** One flat, seamlessly-tileable 16x16 swatch per color band. */
export const FIELD_FILL = {
  dirt: rect(48, 0, 16, 16),
  grass: rect(48, 48, 16, 16),
  grassDark: rect(48, 96, 16, 16),
  blossom: rect(48, 144, 16, 16),
  snow: rect(48, 192, 16, 16),
} as const;

/** The rounded 3x3 "island" blob per band — stamp at low opacity over the
 * flat fill for organic tonal patches (replaces the old procedural blobs). */
export const FIELD_BLOB = {
  dirt: rect(0, 0, 48, 48),
  grass: rect(0, 48, 48, 48),
  grassDark: rect(0, 96, 48, 48),
  blossom: rect(0, 144, 48, 48),
  snow: rect(0, 192, 48, 48),
} as const;

/** Sampled fill colors (procedural blending / pond palette). */
export const COLORS = {
  grass: 0x9bc23e,
  grassLight: 0xb4d95e,
  grassDark: 0x76a334,
  dirt: 0xe8a95c,
  water: 0x3f9bc7,
  waterLight: 0x6fc0dd,
  waterDeep: 0x1f5f85,
  shadow: 0x2a2320,
} as const;

/* ---------------- nature objects (nature.png) -------------------------- */

export const OBJ = {
  treeRound: rect(97, 129, 46, 34), // single canopy tree w/ trunk
  pineCluster: rect(0, 32, 64, 48), // 3-conifer clump
  bushCluster: rect(64, 32, 32, 48), // round 2-lobe bush clump
  bushSimple: rect(0, 0, 32, 32), // single round bush
  stumpDark: rect(0, 128, 32, 32),
  stumpLight: rect(32, 128, 32, 32),
  boulder: rect(0, 192, 32, 32), // blue-grey rock (h=64 bled into the crystal row below it)
  sunflower: rect(0, 176, 16, 32),
  poppy: rect(48, 176, 16, 16),
  daisy: rect(96, 176, 16, 16),
  clover: rect(32, 176, 16, 16),
} as const;

/** Small grass-tuft scatter, 16x16 each, row at y=160. Only the solid,
 * well-filled variants (0,1,2,5,6 of the 8) — the spiky/thin ones read as a
 * near-hollow outline once stamped small into the scattered meadow. */
export const GRASS_TUFTS: TRect[] = [0, 1, 2, 5, 6].map((i) => rect(i * 16, 160, 16, 16));

/* ---------------- buildings (house.png) -------------------------------- */
/** Self-contained facade sprites — origin should be set at the bottom-center
 * (door threshold) when placed. Cottages are a uniform 64px stride (not 58 —
 * an earlier estimate that clipped each building's right edge into the next
 * one's left edge); the hall sits at a different offset entirely and was
 * re-verified individually against a fine coordinate grid. */
export const HOUSE = {
  cottageA: rect(0, 0, 64, 50), // thatched orange roof, 2 windows
  cottageB: rect(64, 0, 64, 50), // tan plain roof, no windows
  cottageC: rect(128, 0, 64, 50), // thatched orange roof, alt window pattern
  hall: rect(416, 0, 46, 48), // grander 2-story facade, use for the town hall
} as const;

/* ---------------- characters (villagers.png) ---------------------------- */

export const CHAR = {
  frameSize: 16,
  cols: 4,
  walkRows: 4,
  variants: 15,
  blockH: 80, // 64 (walk) + 16 (idle) per variant
  originX: 0.5,
  originY: 0.88,
  /** Display scale for a 16px frame in the village (body reads ~34px). */
  scale: 2.15,
} as const;

/** Walk frame (variant, col) — row is fixed at 0 (bob frames only vary by
 * column in this art style; there is no true directional facing). */
export function walkFrame(variant: number, col: number): number {
  const v = variant % CHAR.variants;
  const blockRow0 = (v * CHAR.blockH) / CHAR.frameSize; // 5 rows of 16px per block
  return blockRow0 * CHAR.cols + col;
}
/** Idle frame (variant, col) — the 5th row of each 80px-tall block. */
export function idleFrame(variant: number, col: number): number {
  const v = variant % CHAR.variants;
  const idleRow = (v * CHAR.blockH) / CHAR.frameSize + 4;
  return idleRow * CHAR.cols + col;
}
export function variantFor(i: number): number {
  return i % CHAR.variants;
}
