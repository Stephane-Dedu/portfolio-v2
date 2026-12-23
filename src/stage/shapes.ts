// Sculptures for the particles, generated in code: every shape is N points standing on the
// floor (y = 0 at its base, about 3 units tall, centered on x/z), sorted by height so point k
// of one shape flies to point k of the next and morphs flow instead of scrambling.
// Each point also carries a shade (0..1) used for light and glints.

import { CERT_ICONS } from '../lib/cert-icons';
import type { CertIconName } from '../lib/site';
import { houndShape } from './hound';
import { timelineShape, type Step } from './timeline';

/**
 * focus: the point of the shape to bring under the light, when it isn't the middle.
 * mark: where the leader line starts, when it isn't the top of the shape.
 */
export type Shape = { pos: Float32Array; shade: Float32Array; focus?: [number, number, number]; mark?: [number, number, number] };
/** Anything points can be added to */
export type Sink = { add(x: number, y: number, z: number, shade?: number): void };

const TAU = Math.PI * 2;

export function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Collects points, then resamples to exactly n and sorts by height. */
export class Cloud {
  x: number[] = [];
  y: number[] = [];
  z: number[] = [];
  s: number[] = [];
  add(x: number, y: number, z: number, shade = 0.5) {
    this.x.push(x);
    this.y.push(y);
    this.z.push(z);
    this.s.push(shade);
  }
  finish(n: number, random: () => number): Shape {
    const m = this.x.length;
    const idx = Array.from({ length: n }, (_, k) => (m >= n ? Math.floor((k / n) * m) : Math.floor(random() * m)));
    idx.sort((a, b) => this.y[a] - this.y[b]);
    const pos = new Float32Array(n * 3);
    const shade = new Float32Array(n);
    idx.forEach((i, k) => {
      pos[k * 3] = this.x[i];
      pos[k * 3 + 1] = this.y[i];
      pos[k * 3 + 2] = this.z[i];
      shade[k] = this.s[i];
    });
    return { pos, shade };
  }
}

// ---------- Box surfaces, the building block of the hard-edged sculptures ----------

/** Points on the surface of a box, more of them along the edges so the volume reads. */
export function box(c: Sink, r: () => number, count: number, cx: number, cy: number, cz: number, w: number, h: number, d: number, shade = 0.5, edge = 0.35) {
  const faces = [
    [w * h, 0],
    [w * h, 1],
    [w * d, 2],
    [w * d, 3],
    [h * d, 4],
    [h * d, 5],
  ];
  const total = faces.reduce((a, f) => a + f[0], 0);
  for (let i = 0; i < count; i++) {
    let u = r() - 0.5;
    let v = r() - 0.5;
    // Pull some points onto the edges
    if (r() < edge) r() < 0.5 ? (u = Math.sign(u) * 0.5) : (v = Math.sign(v) * 0.5);
    let pick = r() * total;
    let face = 0;
    for (const [area, f] of faces) {
      if ((pick -= area) <= 0) {
        face = f;
        break;
      }
    }
    let x = 0;
    let y = 0;
    let z = 0;
    let s = shade;
    switch (face) {
      case 0: x = u * w; y = v * h; z = d / 2; break;
      case 1: x = u * w; y = v * h; z = -d / 2; s *= 0.7; break;
      case 2: x = u * w; y = h / 2; z = v * d; s = Math.min(1, s * 1.35); break;
      case 3: x = u * w; y = -h / 2; z = v * d; s *= 0.5; break;
      case 4: x = w / 2; y = u * h; z = v * d; s *= 0.85; break;
      default: x = -w / 2; y = u * h; z = v * d; s *= 0.85;
    }
    c.add(cx + x, cy + y, cz + z, s);
  }
}

// ---------- Hero: a cumulus, flat underneath, billowing on top ----------

export function cloudShape(n: number): Shape {
  const r = rng(11);
  const c = new Cloud();
  const puffs: [number, number, number, number][] = [];
  for (let i = 0; i < 26; i++) {
    const a = r() * TAU;
    const d = Math.sqrt(r()) * 1.45;
    const rad = 0.45 + r() * 0.55 * (1 - d / 2.2);
    puffs.push([Math.cos(a) * d * 1.3, 1.6 + rad * 0.6 + r() * 0.35 * (1.6 - d), Math.sin(a) * d * 0.75, rad]);
  }
  puffs.push([0, 2.15, 0, 0.95], [-0.7, 2, 0.1, 0.8], [0.75, 2.05, -0.1, 0.85], [0.2, 2.6, 0, 0.7]);
  const base = 1.25;
  for (let i = 0; i < n * 2.2; i++) {
    const [px, py, pz, pr] = puffs[Math.floor(r() * puffs.length)];
    // Mostly on the surface of each puff, some inside for body
    const u = r() * 2 - 1;
    const t = r() * TAU;
    const rr = pr * (r() < 0.8 ? 1 : Math.cbrt(r()));
    const s = Math.sqrt(1 - u * u);
    const x = px + rr * s * Math.cos(t);
    let y = py + rr * u;
    const z = pz + rr * s * Math.sin(t);
    if (y < base) {
      if (r() < 0.85) continue;
      y = base + r() * 0.04;
    }
    // Inside another puff: hidden, skip most of them
    let inside = false;
    for (const [qx, qy, qz, qr] of puffs) {
      if (qr === pr && qx === px) continue;
      if ((x - qx) ** 2 + (y - qy) ** 2 + (z - qz) ** 2 < (qr * 0.92) ** 2) {
        inside = true;
        break;
      }
    }
    if (inside && r() < 0.9) continue;
    // Lit from above: tops are bright, the flat base is in shadow
    c.add(x, y, z, Math.min(1, 0.25 + (y - base) * 0.55 + u * 0.2));
  }
  return c.finish(n, r);
}

// ---------- Marks from SVG paths: rasterized, then extruded into a slab ----------

export const raster = (draw: (ctx: CanvasRenderingContext2D) => void, size = 320) => {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = '#fff';
  ctx.strokeStyle = '#fff';
  draw(ctx);
  const { data } = ctx.getImageData(0, 0, size, size);
  const inked: number[] = [];
  const edge: number[] = [];
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= size || y >= size ? 0 : data[(y * size + x) * 4 + 3]);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (at(x, y) < 128) continue;
      inked.push(x, y);
      if (at(x + 1, y) < 128 || at(x - 1, y) < 128 || at(x, y + 1) < 128 || at(x, y - 1) < 128) edge.push(x, y);
    }
  }
  return { inked, edge, size };
};

/** Extrude a rasterized mark: faces front and back, walls along its outline. */
export function extrude(c: Sink, r: () => number, count: number, ras: ReturnType<typeof raster>, scale: number, depth: number, lift: number, shade = 0.6) {
  const { inked, edge, size } = ras;
  if (!inked.length) return;
  for (let i = 0; i < count; i++) {
    const wall = r() < 0.3 && edge.length;
    const src = wall ? edge : inked;
    const k = Math.floor(r() * (src.length / 2)) * 2;
    const x = ((src[k] + r() - 0.5) / size - 0.5) * scale;
    const y = (0.5 - (src[k + 1] + r() - 0.5) / size) * scale + lift;
    const z = wall ? (r() - 0.5) * depth : (r() < 0.62 ? 0.5 : -0.5) * depth;
    c.add(x, y, z, wall ? shade * 0.75 : z > 0 ? shade : shade * 0.6);
  }
}

export function certShape(n: number, icon: CertIconName, code: string, font: string): Shape {
  const r = rng(icon.length * 31 + code.charCodeAt(0));
  const c = new Cloud();
  const def = CERT_ICONS[icon];
  const [, , vw, vh] = def.viewBox.split(/\s+/).map(Number);
  const mark = raster((ctx) => {
    const s = 280 / Math.max(vw, vh);
    ctx.translate((320 - vw * s) / 2, (320 - vh * s) / 2);
    ctx.scale(s, s);
    for (const d of def.paths) ctx.fill(new Path2D(d));
  });
  extrude(c, r, Math.round(n * 1.6), mark, 2.6, 0.32, 1.95, 0.7);
  const label = raster((ctx) => {
    ctx.font = `600 120px ${font}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(code, 160, 160);
  });
  extrude(c, r, Math.round(n * 0.35), label, 1.5, 0.12, 0.28, 0.55);
  return c.finish(n, r);
}

// ---------- Projects ----------

/** Fissure: a monolith split by a jagged crack, the two halves drifting apart. */
function fissureShape(n: number): Shape {
  const r = rng(101);
  const c = new Cloud();
  const W = 1.3;
  const H = 3.1;
  const D = 0.55;
  // The crack: x offset of the split line at a given height
  const crack = (y: number) => 0.08 * Math.sin(y * 7.1) + 0.12 * Math.sin(y * 2.3 + 1) + 0.05 * Math.sin(y * 17);
  for (let i = 0; i < n * 2; i++) {
    const y = r() * H;
    const cut = crack(y);
    const side = r() < 0.5 ? -1 : 1;
    const gap = 0.07 + y * 0.035;
    const face = r();
    let x: number;
    let z: number;
    let s = 0.6;
    if (face < 0.55) {
      // Front and back faces of each half
      x = side < 0 ? -W / 2 + r() * (W / 2 + cut) : cut + r() * (W / 2 - cut);
      z = (r() < 0.6 ? 0.5 : -0.5) * D;
      s = z > 0 ? 0.65 : 0.4;
    } else if (face < 0.75) {
      // The crack walls, lit from inside
      x = cut;
      z = (r() - 0.5) * D;
      s = 1;
    } else {
      // Outer sides
      x = side * (W / 2);
      z = (r() - 0.5) * D;
      s = 0.5;
    }
    // Halves lean away from each other
    const lean = side * (gap + y * 0.02);
    c.add(x + lean, y + 0.05, z, s);
  }
  // A thin plinth
  box(c, r, Math.round(n * 0.12), 0, 0.03, 0, W * 1.5, 0.06, D * 1.8, 0.45, 0.6);
  return c.finish(n, r);
}

/**
 * vLLM on EKS: a graphics card, fans toward the viewer. Shroud with two fan openings, swept
 * fan blades and hubs, heatsink fins along the top edge, a light bar, the PCIe bracket with
 * its ports, the board and its gold fingers below, a power connector on top.
 */
function gpuShape(n: number): Shape {
  const r = rng(202);
  const card = new Cloud();
  const L = 3.3; // length
  const H = 1.32; // height
  const T = 0.48; // thickness (two slots)
  const front = T / 2;
  const x0 = -L / 2 + 0.1; // the shroud starts just after the bracket
  const fans = [-0.58, 0.82].map((x) => ({ x, R: 0.52 }));
  const inFan = (x: number, y: number) => fans.some((f) => Math.hypot(x - f.x, y) < f.R + 0.015);

  // Shroud face, around the fan openings, with its outline drawn harder
  for (let i = 0; i < n * 0.42; i++) {
    let x = x0 + r() * (L / 2 - x0);
    let y = (r() - 0.5) * H;
    if (r() < 0.22) r() < 0.5 ? (y = Math.sign(y) * (H / 2)) : (x = r() < 0.5 ? x0 : L / 2);
    if (inFan(x, y)) continue;
    const edge = Math.abs(y) > H / 2 - 0.01 || x <= x0 + 0.01 || x >= L / 2 - 0.01;
    card.add(x, y, front, edge ? 0.95 : 0.55);
  }
  // Light bar along the top of the shroud
  for (let i = 0; i < n * 0.04; i++) card.add(0.05 + r() * (L / 2 - 0.3), H / 2 - 0.075 + (r() - 0.5) * 0.02, front + 0.004, 1.2);

  for (const f of fans) {
    // Rim of the opening, and the fan frame set just behind it
    for (let i = 0; i < n * 0.035; i++) {
      const a = r() * TAU;
      const rr = f.R + (r() - 0.5) * 0.025;
      card.add(f.x + Math.cos(a) * rr, Math.sin(a) * rr, front, 1);
    }
    // Nine swept blades, slightly pitched, set back from the face
    for (let i = 0; i < n * 0.1; i++) {
      const blade = Math.floor(r() * 9);
      const t = r();
      const u = r() - 0.5;
      const rr = 0.14 + t * (f.R - 0.19);
      const a = (blade / 9) * TAU + t * 0.95 + u * 0.36;
      card.add(f.x + Math.cos(a) * rr, Math.sin(a) * rr, front - 0.07 + u * 0.05, 0.8 + 0.15 * t);
    }
    // Hub, with a ring around its sticker
    for (let i = 0; i < n * 0.025; i++) {
      const a = r() * TAU;
      const rr = r() < 0.35 ? 0.135 : Math.sqrt(r()) * 0.13;
      card.add(f.x + Math.cos(a) * rr, Math.sin(a) * rr, front - 0.035, rr > 0.13 ? 1 : 0.7);
    }
  }

  // Heatsink fins seen through the top and bottom edges: thin plates every few millimetres
  for (let i = 0; i < n * 0.12; i++) {
    const x = x0 + 0.08 + Math.floor(r() * 52) * ((L / 2 - x0 - 0.16) / 52);
    const top = r() < 0.7;
    const y = (top ? 1 : -1) * (H / 2 - r() * 0.05);
    card.add(x, y, -T / 2 + 0.06 + r() * (T - 0.1), top ? 0.75 : 0.45);
  }
  // Back plate and the far end, dimmer
  for (let i = 0; i < n * 0.08; i++) card.add(x0 + r() * (L / 2 - x0), (r() - 0.5) * H, -T / 2, 0.38);
  for (let i = 0; i < n * 0.03; i++) card.add(L / 2, (r() - 0.5) * H, (r() - 0.5) * T, 0.5);

  // PCIe bracket: a plate across the end, taller than the card, with its ports and vents cut out
  const ports = [-0.32, -0.08, 0.16, 0.4].map((y) => ({ y, h: 0.12 }));
  for (let i = 0; i < n * 0.07; i++) {
    const y = -H / 2 - 0.16 + r() * (H + 0.2);
    const z = (r() - 0.5) * (T + 0.04);
    const port = ports.some((p) => Math.abs(y - p.y) < p.h / 2 && Math.abs(z - 0.08) < 0.11);
    const vent = y > 0.5 && Math.floor((z + 0.3) * 22) % 2 === 0;
    if (port || vent) continue;
    card.add(-L / 2, y, z, 0.62);
  }
  // Its tab bent over the top
  for (let i = 0; i < n * 0.01; i++) card.add(-L / 2 - r() * 0.14, H / 2 + 0.04, (r() - 0.5) * (T + 0.04), 0.6);

  // The board below the shroud and its gold fingers
  for (let i = 0; i < n * 0.05; i++) {
    const x = x0 + r() * (L / 2 - x0 - 0.05);
    const y = -H / 2 - r() * 0.09;
    const finger = x > -1.1 && x < 0.45 && y < -H / 2 - 0.03;
    if (finger && Math.floor((x + 1.1) * 38) % 2 === 1) continue;
    card.add(x, y, -T / 2 + 0.05, finger ? 1.15 : 0.5);
  }
  // Power connector on top, near the far end
  box(card, r, Math.round(n * 0.025), L / 2 - 0.55, H / 2 + 0.07, -0.04, 0.34, 0.14, 0.2, 0.65, 0.6);

  // Stand it in the air, leaning back a little so the fins show
  const out = new Cloud();
  const tilt = -0.1;
  const ct = Math.cos(tilt);
  const st = Math.sin(tilt);
  for (let i = 0; i < card.x.length; i++) {
    const y = card.y[i];
    const z = card.z[i];
    out.add(card.x[i], 1.72 + y * ct - z * st, y * st + z * ct, card.s[i]);
  }
  return out.finish(n, r);
}

/** Tenkaichi in the browser: a game controller, extruded from a drawing. */
function padShape(n: number): Shape {
  const r = rng(303);
  const c = new Cloud();
  const body = raster((ctx) => {
    ctx.beginPath();
    ctx.moveTo(80, 110);
    ctx.bezierCurveTo(120, 90, 200, 90, 240, 110);
    ctx.bezierCurveTo(290, 120, 305, 215, 285, 245);
    ctx.bezierCurveTo(268, 270, 240, 255, 225, 225);
    ctx.bezierCurveTo(205, 200, 115, 200, 95, 225);
    ctx.bezierCurveTo(80, 255, 52, 270, 35, 245);
    ctx.bezierCurveTo(15, 215, 30, 120, 80, 110);
    ctx.fill();
    // Cut the controls out so they read as holes
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillRect(78, 140, 14, 42);
    ctx.fillRect(64, 154, 42, 14);
    for (const [x, y] of [[236, 140], [254, 158], [218, 158], [236, 176]]) {
      ctx.beginPath();
      ctx.arc(x, y, 8, 0, TAU);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(130, 190, 14, 0, TAU);
    ctx.arc(190, 190, 14, 0, TAU);
    ctx.fill();
  });
  extrude(c, r, Math.round(n * 1.3), body, 3.2, 0.45, 1.75, 0.6);
  return c.finish(n, r);
}

/** sdedu.cloud: a globe of meridians and parallels, an orbit, and lit edge locations. */
function globeShape(n: number): Shape {
  const r = rng(404);
  const c = new Cloud();
  const R = 1.25;
  const cy = 1.65;
  for (let i = 0; i < n * 1.2; i++) {
    const lines = r() < 0.7;
    let lat: number;
    let lon: number;
    if (lines) {
      if (r() < 0.5) {
        lat = (Math.floor(r() * 9) / 8 - 0.5) * Math.PI;
        lon = r() * TAU;
      } else {
        lon = (Math.floor(r() * 16) / 16) * TAU;
        lat = (r() - 0.5) * Math.PI;
      }
    } else {
      const u = r() * 2 - 1;
      lat = Math.asin(u);
      lon = r() * TAU;
    }
    const x = R * Math.cos(lat) * Math.cos(lon);
    const y = R * Math.sin(lat);
    const z = R * Math.cos(lat) * Math.sin(lon);
    c.add(x, cy + y, z, lines ? 0.7 : 0.3);
  }
  // Orbit ring, tilted
  for (let i = 0; i < n * 0.2; i++) {
    const t = r() * TAU;
    const rr = R * 1.55 + (r() - 0.5) * 0.04;
    const x = Math.cos(t) * rr;
    const z = Math.sin(t) * rr;
    c.add(x, cy + z * 0.28 + x * 0.1, z * 0.96, 0.8);
  }
  // Edge locations: small bright clusters on the surface
  for (let e = 0; e < 18; e++) {
    const lat = (r() - 0.35) * 1.6;
    const lon = r() * TAU;
    for (let i = 0; i < n * 0.006; i++) {
      const j = 0.035;
      c.add(
        (R + 0.02) * Math.cos(lat) * Math.cos(lon) + (r() - 0.5) * j,
        cy + (R + 0.02) * Math.sin(lat) + (r() - 0.5) * j,
        (R + 0.02) * Math.cos(lat) * Math.sin(lon) + (r() - 0.5) * j,
        1,
      );
    }
  }
  return c.finish(n, r);
}

/** Fallback for a project without its own sculpture: a cube of cubes. */
function latticeShape(n: number, seed: number): Shape {
  const r = rng(seed);
  const c = new Cloud();
  for (let i = 0; i < 27; i++) {
    box(c, r, Math.round(n / 20), ((i % 3) - 1) * 0.8, 0.9 + Math.floor(i / 9) * 0.8, (Math.floor(i / 3) % 3 - 1) * 0.8, 0.5, 0.5, 0.5, 0.55, 0.5);
  }
  return c.finish(n, r);
}

// ---------- Writing: sheets fanned out in the air, lines of text on them ----------

function sheetsShape(n: number, count: number): Shape {
  const r = rng(606);
  const c = new Cloud();
  const sheets = Math.max(3, Math.min(7, count));
  for (let i = 0; i < n * 1.1; i++) {
    const k = Math.floor(r() * sheets);
    const t = sheets === 1 ? 0 : k / (sheets - 1) - 0.5;
    // Text rows: dense lines with gaps, and a frame
    let u = r() - 0.5;
    let v = r() - 0.5;
    const frame = r() < 0.25;
    if (frame) r() < 0.5 ? (u = Math.sign(u) * 0.5) : (v = Math.sign(v) * 0.5);
    else {
      const row = Math.floor((v + 0.5) * 14);
      v = (row + 0.5) / 14 - 0.5;
      if (row < 2 || (row % 4 === 3)) continue;
      u *= row === 2 ? 0.6 : 0.85;
    }
    const w = 1.5;
    const h = 2;
    // Fan: each sheet rotated about the y axis and slightly about z, staggered in depth
    const a = t * 1.25;
    const lx = u * w;
    const ly = v * h;
    const tilt = t * 0.25;
    const x = lx * Math.cos(a) + t * 1.6;
    const z = -lx * Math.sin(a) - Math.abs(t) * 0.6;
    const y = 1.6 + ly * Math.cos(tilt) + lx * Math.sin(tilt) * 0.2 - Math.abs(t) * 0.2;
    c.add(x, y, z, frame ? 0.85 : 0.55);
  }
  return c.finish(n, r);
}

// ---------- Rain: the particles let go and settle on the floor ----------

function puddleShape(n: number): Shape {
  const r = rng(707);
  const c = new Cloud();
  for (let i = 0; i < n; i++) {
    const a = r() * TAU;
    const d = Math.sqrt(r()) * 3.2;
    // Ripples: denser on rings
    const ring = Math.round(d / 0.45) * 0.45;
    const dd = r() < 0.6 ? ring + (r() - 0.5) * 0.05 : d;
    c.add(Math.cos(a) * dd, 0.01, Math.sin(a) * dd * 0.8, 0.35 + (r() < 0.6 ? 0.25 : 0));
  }
  return c.finish(n, r);
}

// ---------- Registry ----------

const PROJECTS: Record<string, (n: number) => Shape> = {
  livehound: houndShape,
  fissure: fissureShape,
  'vllm-eks': gpuShape,
  tenkaichi: padShape,
  portfolio: globeShape,
};

/** Build the shape a section asks for with its data-shape attribute. */
export function buildShape(id: string, n: number, font: string, posts: number, timeline: Step[] = []): Shape {
  const [kind, a, b] = id.split(':');
  switch (kind) {
    case 'cert':
      return certShape(n, a as CertIconName, b ?? '', font);
    case 'project':
      return (PROJECTS[a] ?? ((m: number) => latticeShape(m, a.length * 97)))(n);
    case 'path':
      return timelineShape(n, timeline, a ?? null, font);
    case 'writing':
      return sheetsShape(n, posts);
    case 'rain':
      return puddleShape(n);
    default:
      return cloudShape(n);
  }
}
