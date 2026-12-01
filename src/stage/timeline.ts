// The path as a sculpture: a staircase, one step per job and degree in the order they
// started, each step a little higher than the one before and carrying its emblem. The step
// being read lights up and a large version of its emblem floats above it.
//
// Every part keeps its own range of points in every variant: the stairs (same positions
// everywhere, only the hovered step's shading changes) and each emblem. Moving from one step
// to another then only moves the emblem that rises and the one that settles back.

import type { Emblem } from '../lib/site';
import { box, Cloud, extrude, raster, rng, type Shape, type Sink } from './shapes';

export type Step = { id: string; lane: 'work' | 'school'; start: string; end?: string; emblem: Emblem };

const WIDTH = 0.95; // one step
const DEPTH = 1;
const FIRST = 0.35; // height of the first step
const RISE = 0.5; // each step stands this much higher than the previous one
const STRUCTURE = 0.72; // share of points for the stairs
const TAU = Math.PI * 2;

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
  const r = rng(505);
  // Oldest first; a degree before the job that started the same month
  const ordered = [...steps].sort((a, b) => a.start.localeCompare(b.start) || (a.lane === 'school' ? -1 : 1));
  const count = ordered.length;
  const x0 = -((count - 1) * WIDTH) / 2;

  const S = Math.round(n * STRUCTURE);
  const per = Math.floor((n - S) / count);
  const stairs = new Cloud();
  const emblems: Shape[] = [];
  let mark: [number, number, number] | undefined;
  ordered.forEach((step, i) => {
    const x = x0 + i * WIDTH;
    const h = FIRST + i * RISE;
    const on = step.id === active;
    // Each step keeps its own shade whatever is hovered; only the hovered one lights up
    const shade = on ? 1.8 : 0.4 + (i / Math.max(1, count - 1)) * 0.35;
    // Same number of candidates for every variant, so the stairs never move
    box(stairs, r, 22000, x, h / 2, 0, WIDTH * 0.97, h, DEPTH, shade, 0.55);
    // Its own seed per emblem, so a resting emblem is drawn the same in every variant
    const er = rng(900 + i);
    const own = new Cloud();
    const size = i === count - 1 ? n - S - per * (count - 1) : per;
    if (on) {
      emblem(step.emblem, size, er, own, font, [x, h + 0.45, 0], 0.85, 1.25);
      mark = [x, h + 0.45 + 0.95, 0];
    } else emblem(step.emblem, size, er, own, font, [x, h + 0.03, 0], 0.45, 0.85);
    emblems.push(own.finish(size, er));
  });

  return { ...compose([stairs.finish(S, r), ...emblems]), mark };
}

/** Concatenate groups, each already sorted by height, so each keeps its index range. */
function compose(parts: Shape[]): Shape {
  const n = parts.reduce((a, p) => a + p.shade.length, 0);
  const pos = new Float32Array(n * 3);
  const shade = new Float32Array(n);
  let o = 0;
  for (const p of parts) {
    pos.set(p.pos, o * 3);
    shade.set(p.shade, o);
    o += p.shade.length;
  }
  return { pos, shade };
}
