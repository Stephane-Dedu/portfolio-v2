// The path as a sculpture: two lanes running through time into the depth of the room, work
// on the left and school on the right (like the two columns of the text). The past comes
// toward the viewer, what is ahead recedes into the fog.
// Each step of the path is a slab on its lane, a little higher than the one before; what is
// past is solid, what is still ahead is only outlined. Where a job and a degree run at the
// same time (an apprenticeship), stitches tie the two lanes together, and a thin column
// marks today. Each step carries its emblem; the step being read gets a large one floating
// above it and its slab lights up.
//
// Points are split in two groups that keep their index ranges in every variant: the
// structure (identical positions in all variants, only its shading changes) and the emblems.
// Morphing from one step to another then only moves the emblem points.

import type { Emblem } from '../lib/site';
import { Cloud, extrude, raster, rng, type Shape, type Sink } from './shapes';

export type Step = { id: string; lane: 'work' | 'school'; start: string; end?: string; emblem: Emblem };

const LENGTH = 6.2; // timeline length, world units
// Laid out with time along x and lanes along z, then turned so time runs into the room
const LANE_Z = { work: 0.62, school: -0.62 };
/** (time, height, lane) → world: lanes to x (work on the left), time away from the viewer */
const turn = (x: number, y: number, z: number): [number, number, number] => [-z, y, -x];
const DEPTH = 0.6;
const BASE = { work: 0.42, school: 0.72 }; // first slab height on each lane
const RISE = 0.42; // each later step on a lane stands this much higher
const STRUCTURE = 0.7; // share of points for the structure
const TAU = Math.PI * 2;

const year = (ym: string) => {
  const [y, m] = ym.split('-').map(Number);
  return y + ((m || 1) - 1) / 12;
};
const today = () => {
  const d = new Date();
  return d.getFullYear() + d.getMonth() / 12 + d.getDate() / 365;
};

// ---------- Emblems, drawn in a unit box: base at y = 0, about 1 tall, facing +z ----------

type Draw = (count: number, r: () => number, out: Sink, font: string) => void;

const sphere = (out: Sink, r: () => number, cx: number, cy: number, cz: number, rad: number, shade: number) => {
  const u = r() * 2 - 1;
  const a = r() * TAU;
  const s = Math.sqrt(1 - u * u);
  out.add(cx + rad * s * Math.cos(a), cy + rad * u, cz + rad * s * Math.sin(a), shade * (0.75 + 0.35 * Math.max(0, u)));
};

const segment = (out: Sink, r: () => number, a: number[], b: number[], thick: number, shade: number) => {
  const t = r();
  out.add(
    a[0] + (b[0] - a[0]) * t + (r() - 0.5) * thick,
    a[1] + (b[1] - a[1]) * t + (r() - 0.5) * thick,
    a[2] + (b[2] - a[2]) * t + (r() - 0.5) * thick,
    shade,
  );
};

/** SRE: an uptime gauge, needle near the top of its range. */
const gauge: Draw = (count, r, out) => {
  const cy = 0.3;
  const R = 0.5;
  for (let i = 0; i < count; i++) {
    const p = r();
    if (p < 0.5) {
      // The arc, as a thick band
      const a = Math.PI * r();
      const rr = R + (r() - 0.5) * 0.09;
      out.add(Math.cos(a) * rr, cy + Math.sin(a) * rr, (r() - 0.5) * 0.12, 0.85);
    } else if (p < 0.68) {
      // Ticks inside the arc
      const k = Math.floor(r() * 11);
      const a = Math.PI * (k / 10);
      const rr = 0.33 + r() * 0.07;
      out.add(Math.cos(a) * rr, cy + Math.sin(a) * rr, (r() - 0.5) * 0.04, 0.7);
    } else if (p < 0.9) {
      // The needle, at about 92% of the range
      const a = Math.PI * 0.08;
      segment(out, r, [0, cy, 0.02], [Math.cos(a) * 0.42, cy + Math.sin(a) * 0.42, 0.02], 0.035, 1.1);
    } else {
      sphere(out, r, 0, cy, 0.02, 0.06, 1);
    }
  }
};

/** Backend & agents: a hub and five agents around it, wired together. */
const agents: Draw = (count, r, out) => {
  const hub = [0, 0.52, 0];
  const sats = Array.from({ length: 5 }, (_, k) => {
    const a = Math.PI / 2 + (k / 5) * TAU;
    return [Math.cos(a) * 0.44, 0.52 + Math.sin(a) * 0.4, Math.sin(a * 2) * 0.08];
  });
  for (let i = 0; i < count; i++) {
    const p = r();
    if (p < 0.3) sphere(out, r, hub[0], hub[1], hub[2], 0.15, 1);
    else if (p < 0.65) {
      const s = sats[Math.floor(r() * 5)];
      sphere(out, r, s[0], s[1], s[2], 0.075, 0.9);
    } else if (p < 0.88) segment(out, r, hub, sats[Math.floor(r() * 5)], 0.02, 0.75);
    else {
      const k = Math.floor(r() * 5);
      segment(out, r, sats[k], sats[(k + 1) % 5], 0.015, 0.5);
    }
  }
};

/** DevOps: the infinity loop, as a twisted tube. */
const loop: Draw = (count, r, out) => {
  for (let i = 0; i < count; i++) {
    const t = r() * TAU;
    const d = 1 + Math.sin(t) ** 2;
    const x = (0.62 * Math.cos(t)) / d;
    const y = 0.5 + (0.62 * Math.sin(t) * Math.cos(t)) / d;
    const z = 0.1 * Math.sin(t);
    const u = r() * 2 - 1;
    const a = r() * TAU;
    const s = Math.sqrt(1 - u * u) * 0.065;
    out.add(x + s * Math.cos(a), y + u * 0.065, z + s * Math.sin(a), 0.6 + 0.4 * Math.max(0, u));
  }
};

/** Software engineering: </> */
const code: Draw = (count, r, out, font) => {
  const mark = raster((ctx) => {
    ctx.font = `700 150px ${font}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('</>', 160, 160);
  });
  extrude(out, r, count, mark, 1.35, 0.2, 0.5, 0.85);
};

const EMBLEMS: Record<Emblem, Draw> = { gauge, agents, loop, code };

/** Add `count` points of an emblem, scaled and moved into place. */
const emblem = (kind: Emblem, count: number, r: () => number, out: Sink, font: string, at: number[], scale: number, glow: number) =>
  EMBLEMS[kind](count, r, { add: (x, y, z, s = 0.6) => out.add(at[0] + x * scale, at[1] + y * scale, at[2] + z * scale, s * glow) }, font);

// ---------- The sculpture ----------

export function timelineShape(n: number, steps: Step[], active: string | null, font: string): Shape {
  const r = rng(808);
  const now = today();
  const t0 = Math.min(...steps.map((s) => year(s.start))) - 0.15;
  const t1 = Math.max(...steps.map((s) => (s.end ? year(s.end) : now + 1)), now + 0.6) + 0.15;
  const x = (t: number) => ((t - (t0 + t1) / 2) / (t1 - t0)) * LENGTH;
  const xNow = x(now);

  // Heights: each step a little higher than the previous one on its lane
  const laid = steps.map((s) => ({ ...s, from: year(s.start), to: s.end ? year(s.end) : t1 }));
  const height = new Map<string, number>();
  for (const lane of ['work', 'school'] as const) {
    laid
      .filter((s) => s.lane === lane)
      .sort((a, b) => a.from - b.from)
      .forEach((s, i) => height.set(s.id, BASE[lane] + i * RISE));
  }
  const top = Math.max(...height.values());

  // ---------- Structure: same points in every variant, only the shading follows the focus ----------
  const cloud = new Cloud();
  const structure: Sink = { add: (x, y, z, s) => cloud.add(...turn(x, y, z), s) };
  const lit = (id: string) => (id === active ? 1.3 : active ? 0.6 : 0.75);
  for (const s of laid) {
    const h = height.get(s.id)!;
    const z0 = LANE_Z[s.lane];
    const xa = x(s.from) + 0.025;
    const xb = x(s.to) - 0.025;
    const pastEnd = Math.min(xb, xNow);
    // Past: a solid slab, denser on its edges
    if (pastEnd > xa) slab(structure, r, xa, pastEnd, h, z0, lit(s.id), 9000, 0.35);
    // Ahead: only the outline, dim
    if (xb > Math.max(xa, xNow)) slab(structure, r, Math.max(xa, xNow), xb, h, z0, lit(s.id) * 0.45, 1500, 1);
  }
  // Stitches where a job and a degree run at the same time
  const work = laid.filter((s) => s.lane === 'work');
  const school = laid.filter((s) => s.lane === 'school');
  for (const w of work) {
    for (const sc of school) {
      const a = Math.max(w.from, sc.from);
      const b = Math.min(w.to, sc.to);
      if (b <= a) continue;
      const hw = height.get(w.id)!;
      const hs = height.get(sc.id)!;
      const on = w.id === active || sc.id === active;
      for (let xs = x(a) + 0.08; xs < x(b) - 0.04; xs += 0.15) {
        const ahead = xs > xNow;
        const per = ahead ? 45 : 110;
        for (let k = 0; k < per; k++) {
          const u = r();
          const y = hw + (hs - hw) * u + 4 * 0.3 * u * (1 - u);
          const z = LANE_Z.work - DEPTH / 2 + (LANE_Z.school + DEPTH / 2 - (LANE_Z.work - DEPTH / 2)) * u;
          structure.add(xs + (r() - 0.5) * 0.015, y, z, (on ? 1.15 : 0.7) * (ahead ? 0.45 : 1));
        }
      }
    }
  }
  // Today: a thin column between the lanes, with a ring at its top
  for (let k = 0; k < 2600; k++) {
    if (r() < 0.75) structure.add(xNow + (r() - 0.5) * 0.02, r() * (top + 0.9), (r() - 0.5) * 0.02, 1.1);
    else {
      const a = r() * TAU;
      structure.add(xNow + Math.cos(a) * 0.09, top + 0.9, Math.sin(a) * 0.09, 1.2);
    }
  }
  // Years: a short rung on the floor between the lanes
  for (let yr = Math.ceil(t0); yr <= t1; yr++) {
    for (let k = 0; k < 220; k++) structure.add(x(yr) + (r() - 0.5) * 0.012, 0.01, (r() - 0.5) * 0.5, 0.65);
  }

  // ---------- Emblems: small on their slabs, the focused one large above its own ----------
  const S = Math.round(n * STRUCTURE);
  const E = n - S;
  const emblems = new Cloud();
  let focus: [number, number, number] = [0, 0, 0];
  for (const s of laid) {
    const h = height.get(s.id)!;
    const xa = x(s.from);
    const xb = Math.min(x(s.to), Math.max(xNow, xa + 0.6));
    const cx = (xa + xb) / 2;
    const z0 = LANE_Z[s.lane];
    if (s.id === active) {
      focus = turn(cx, 0, z0);
      emblem(s.emblem, Math.round(E * 0.62), r, emblems, font, turn(cx, top + 0.55, z0), 1.05, 1.25);
    } else {
      const share = active ? (E * 0.38) / Math.max(1, laid.length - 1) : E / laid.length;
      emblem(s.emblem, Math.round(share), r, emblems, font, turn(cx, h + 0.03, z0), active ? 0.36 : 0.5, active ? 0.6 : 0.85);
    }
  }

  return compose([cloud.finish(S, r), emblems.finish(E, r)], focus);
}

/** Points on a slab: top and the face toward the viewer carry most of them. */
function slab(out: Sink, r: () => number, xa: number, xb: number, h: number, z0: number, shade: number, perUnit: number, edge: number) {
  const w = xb - xa;
  const count = Math.round(perUnit * w * (h + DEPTH));
  // top, the two long sides, the near end (faces the viewer once turned), the far end
  const faces = [w * DEPTH * 1.3, w * h * 0.55, w * h * 0.55, h * DEPTH * 1.2, h * DEPTH * 0.5];
  const total = faces.reduce((a, b) => a + b, 0);
  for (let i = 0; i < count; i++) {
    let u = r();
    let v = r();
    if (r() < edge) r() < 0.5 ? (u = Math.round(u)) : (v = Math.round(v));
    let pick = r() * total;
    let face = 0;
    while ((pick -= faces[face]) > 0 && face < faces.length - 1) face++;
    switch (face) {
      case 0: out.add(xa + u * w, h, z0 - DEPTH / 2 + v * DEPTH, shade * 1.15); break;
      case 1: out.add(xa + u * w, v * h, z0 + DEPTH / 2, shade * 0.75); break;
      case 2: out.add(xa + u * w, v * h, z0 - DEPTH / 2, shade * 0.75); break;
      case 3: out.add(xa, v * h, z0 - DEPTH / 2 + u * DEPTH, shade); break;
      default: out.add(xb, v * h, z0 - DEPTH / 2 + u * DEPTH, shade * 0.55);
    }
  }
}

/** Concatenate groups, each already sorted by height, so each keeps its index range. */
function compose(parts: Shape[], focus: [number, number, number]): Shape {
  const n = parts.reduce((a, p) => a + p.shade.length, 0);
  const pos = new Float32Array(n * 3);
  const shade = new Float32Array(n);
  let o = 0;
  for (const p of parts) {
    pos.set(p.pos, o * 3);
    shade.set(p.shade, o);
    o += p.shade.length;
  }
  return { pos, shade, focus };
}
