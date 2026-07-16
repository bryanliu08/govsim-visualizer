/** Pure layout math for the village scene: zone anchors + per-frame agent
 * targets. Positions derive ONLY from a frame's channels + phaseName so any
 * frame renders correctly standalone (scrubbing, deep links).
 *
 * Scaling to N < 20: idle plaza and the election forum / harvest bank grow
 * extra concentric rings / stacked arcs once a single ring would pack agents
 * too tightly for their name pills, and hut huddles cap their radius and add
 * a second ring for large channels — so 1..19 agents always stay legible. */

import type { AgentInfo, TurnFrame } from '../../data/types';

export interface Pt {
  x: number;
  y: number;
}

export interface WorldLayout {
  w: number;
  h: number;
  /** Center-left pond (rx/ry = full-water half extents). */
  pond: { x: number; y: number; rx: number; ry: number };
  /** Public plaza (right of pond); ring = idle-circle base radius. */
  plaza: { x: number; y: number; ring: number };
  /** Standing point on the town-hall stage (nominators step up here). */
  stage: Pt;
  /** Ballot box beside the stage (vote slips fly here). */
  ballotBox: Pt;
  /** Election semicircle in front of the stage. */
  forum: { cx: number; cy: number; r: number };
  /** Private hut front-yard centers (huddle anchors). Buildings draw above. */
  huts: { x: number; y: number; r: number }[];
}

export const NUM_HUTS = 3;

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function computeLayout(w: number, h: number): WorldLayout {
  const m = Math.min(w, h);
  const rx = clamp(m * 0.28, 80, 225);
  const pond = { x: w * 0.3, y: h * 0.56, rx, ry: rx * 0.58 };
  const plaza = { x: w * 0.7, y: h * 0.6, ring: clamp(m * 0.19, 68, 140) };
  const stage = { x: w * 0.7, y: h * 0.23 };
  const ballotBox = { x: stage.x + 78, y: stage.y + 22 };
  const forum = { cx: stage.x, cy: stage.y + 52, r: clamp(m * 0.18, 78, 132) };
  // Hut yards live in the mid-field clearings: the React HUD overlays own the
  // top-left (agent cards) and top-right (pool gauge) corners, and the legend
  // owns the bottom-left — keep private huddles clear of all three.
  const huts = [
    { x: w * 0.46, y: clamp(h * 0.18, 130, h), r: 52 },
    { x: w * 0.5, y: h - clamp(h * 0.13, 100, h), r: 52 },
    { x: w - clamp(w * 0.11, 92, w), y: h - clamp(h * 0.17, 96, h), r: 52 },
  ];
  return { w, h, pond, plaza, stage, ballotBox, forum, huts };
}

/* ------------------------------------------------------------- packing ---- */

interface Slot {
  rf: number; // radial factor (× base radius)
  ang: number; // angle (radians)
}

/** Split n items across rings proportional to their radial factors so every
 * ring ends up with roughly equal angular spacing. */
function splitProp(n: number, factors: number[]): number[] {
  const total = factors.reduce((a, b) => a + b, 0);
  const raw = factors.map((f) => (n * f) / total);
  const counts = raw.map((v) => Math.floor(v));
  let rem = n - counts.reduce((a, b) => a + b, 0);
  const order = raw
    .map((v, i) => ({ i, frac: v - Math.floor(v) }))
    .sort((a, b) => b.frac - a.frac);
  for (let j = 0; rem > 0; j++, rem--) counts[order[j % order.length].i]++;
  return counts;
}

/** Full-circle concentric-ring slots (length n), one per global index. */
function buildRings(n: number, factors: number[]): Slot[] {
  const counts = splitProp(n, factors);
  const out: Slot[] = [];
  for (let r = 0; r < factors.length; r++) {
    const c = counts[r];
    const phase = -Math.PI / 2 + r * 0.6;
    for (let k = 0; k < c; k++) {
      out.push({ rf: factors[r], ang: phase + ((k + (r % 2) * 0.5) * Math.PI * 2) / Math.max(c, 1) });
    }
  }
  return out;
}

/** Idle plaza slots: one readable ring up to 11 agents, then two. */
function plazaSlots(n: number): Slot[] {
  return buildRings(n, n <= 11 ? [1.0] : [0.62, 1.05]);
}

/** Hut-huddle slots: single member centered; small groups one ring; large
 * groups two concentric rings so pills stay legible. */
function huddleSlots(n: number): Slot[] {
  if (n <= 1) return [{ rf: 0, ang: 0 }];
  return buildRings(n, n <= 6 ? [1.0] : [0.55, 1.0]);
}

/** Stacked-arc slots spanning [a0,a1] (length n): one row up to 10, else two.
 * The back (higher) row is filled first so the front row never crowds. */
function arcSlots(n: number, a0: number, a1: number): { row: number; ang: number }[] {
  const rows = n <= 10 ? 1 : 2;
  const base = Math.floor(n / rows);
  const counts = new Array<number>(rows).fill(base);
  let rem = n - base * rows;
  for (let r = rows - 1; rem > 0; r--, rem--) counts[r]++;
  const out: { row: number; ang: number }[] = [];
  for (let r = 0; r < rows; r++) {
    const c = counts[r];
    for (let k = 0; k < c; k++) {
      const t = c === 1 ? 0.5 : k / (c - 1);
      out.push({ row: r, ang: a0 + (a1 - a0) * t });
    }
  }
  return out;
}

/* ---------------------------------------------------------- hut assign ---- */

/** Stable within a phase: channel numbers are globally monotonic, so a
 * channel keeps its hut for its whole life. */
export function hutIndexFor(channel: string): number {
  const m = /_(\d+)\s*$/.exec(channel);
  if (m) return parseInt(m[1], 10) % NUM_HUTS;
  let h = 0;
  for (let i = 0; i < channel.length; i++) h = (h * 31 + channel.charCodeAt(i)) | 0;
  return Math.abs(h) % NUM_HUTS;
}

/** Per-frame hut assignment for every open private channel. Each channel
 * prefers hutIndexFor(channel) and keeps it when free; otherwise it
 * linear-probes to the next free hut, so up to NUM_HUTS concurrent channels
 * always get distinct huts instead of pixel-stacking their huddles. Pure
 * function of the frame. */
export function assignHuts(frame: TurnFrame): Map<string, number> {
  const open = Object.entries(frame.channels.members)
    .filter(([ch, m]) => ch !== 'public' && m.length > 0)
    .map(([ch]) => ch);
  const num = (ch: string): number => {
    const m = /_(\d+)\s*$/.exec(ch);
    return m ? parseInt(m[1], 10) : Number.POSITIVE_INFINITY;
  };
  open.sort((a, b) => {
    const na = num(a);
    const nb = num(b);
    if (na !== nb) return na - nb;
    return a < b ? -1 : a > b ? 1 : 0;
  });
  const counts = new Array<number>(NUM_HUTS).fill(0);
  const out = new Map<string, number>();
  for (const ch of open) {
    const pref = hutIndexFor(ch);
    let idx = -1;
    for (let d = 0; d < NUM_HUTS; d++) {
      const cand = (pref + d) % NUM_HUTS;
      if (counts[cand] === 0) {
        idx = cand;
        break;
      }
    }
    if (idx < 0) {
      idx = 0;
      for (let i = 1; i < NUM_HUTS; i++) if (counts[i] < counts[idx]) idx = i;
    }
    counts[idx]++;
    out.set(ch, idx);
  }
  return out;
}

/* -------------------------------------------------------------- targets --- */

/** Where every agent should stand for a given frame. */
export function agentTargets(
  frame: TurnFrame,
  agents: AgentInfo[],
  L: WorldLayout
): Record<string, Pt> {
  const out: Record<string, Pt> = {};
  const n = Math.max(agents.length, 1);

  if (frame.phaseName === 'election') {
    // Stacked arcs in front of the town-hall stage, facing it.
    const slots = arcSlots(n, Math.PI * 0.17, Math.PI * 0.83);
    agents.forEach((a, i) => {
      const s = slots[i];
      out[a.id] = {
        x: L.forum.cx + Math.cos(s.ang) * L.forum.r * (1.12 + s.row * 0.4),
        y: L.forum.cy + Math.sin(s.ang) * L.forum.r * (0.8 + s.row * 0.32),
      };
    });
    return out;
  }

  if (frame.phaseName === 'harvesting') {
    // Stacked arcs along the near (right) bank of the pond.
    const slots = arcSlots(n, -0.98, 0.98);
    agents.forEach((a, i) => {
      const s = slots[i];
      const rowOff = s.row * 42;
      out[a.id] = {
        x: L.pond.x + Math.cos(s.ang) * (L.pond.rx + 32 + rowOff),
        y: L.pond.y + Math.sin(s.ang) * (L.pond.ry + 28 + rowOff),
      };
    });
    return out;
  }

  // Free interaction: public plaza rings / private hut front yards.
  const hutByChannel = assignHuts(frame);
  const plaza = plazaSlots(n);
  agents.forEach((a, i) => {
    const ch = frame.channels.byAgent[a.id] ?? 'public';
    const members = ch !== 'public' ? frame.channels.members[ch] : undefined;
    if (!members || members.length === 0) {
      const s = plaza[i] ?? { rf: 1, ang: -Math.PI / 2 + (i * Math.PI * 2) / n };
      out[a.id] = {
        x: L.plaza.x + Math.cos(s.ang) * L.plaza.ring * s.rf,
        y: L.plaza.y + Math.sin(s.ang) * L.plaza.ring * s.rf * 0.82,
      };
    } else {
      const idx = hutByChannel.get(ch) ?? hutIndexFor(ch);
      const hut = L.huts[idx];
      // Residual 4+ concurrent-channel case: two channels can share a hut;
      // nudge each channel's huddle center by arrival order so tokens never
      // coincide exactly.
      let shared = 0;
      let order = 0;
      for (const [c2, i2] of hutByChannel) {
        if (i2 !== idx) continue;
        if (c2 === ch) order = shared;
        shared++;
      }
      const cx = hut.x + (shared > 1 ? (order === 0 ? -16 : 16) : 0);
      const m = members.length;
      const k = Math.max(members.indexOf(a.id), 0);
      const s = huddleSlots(m)[k] ?? { rf: 0, ang: 0 };
      const hutRad = Math.min(34 + m * 5, 92);
      out[a.id] = {
        x: cx + Math.cos(s.ang) * hutRad * s.rf,
        y: hut.y + Math.sin(s.ang) * hutRad * s.rf * 0.85,
      };
    }
  });
  return out;
}

export interface HutOccupancy {
  channel: string;
  members: string[];
}

/** Which private channel (if any) lights each hut for this frame. */
export function hutOccupancy(frame: TurnFrame): (HutOccupancy | null)[] {
  const out: (HutOccupancy | null)[] = Array.from({ length: NUM_HUTS }, () => null);
  if (frame.phaseName === 'election' || frame.phaseName === 'harvesting') return out;
  const hutByChannel = assignHuts(frame);
  for (const [ch, members] of Object.entries(frame.channels.members)) {
    if (ch === 'public' || members.length === 0) continue;
    const idx = hutByChannel.get(ch) ?? hutIndexFor(ch);
    const cur = out[idx];
    if (!cur) out[idx] = { channel: ch, members: [...members] };
    else cur.members.push(...members);
  }
  return out;
}
