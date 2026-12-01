// Point clouds for the tag of each post. A pictogram and the tag name are drawn on an
// offscreen canvas, then its inked pixels are sampled into points in a 1 × 1 square
// centered on the origin (x right, y up), ready to be placed in the hall.

import { hash } from './layout';

const SIZE = 256;

type Draw = (ctx: CanvasRenderingContext2D) => void;

const polygon = (ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, n: number, rot = -Math.PI / 2) => {
  ctx.beginPath();
  for (let i = 0; i <= n; i++) {
    const a = rot + (i / n) * Math.PI * 2;
    ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
};

// Plain geometric pictograms, one per family of tags
const wheel: Draw = (ctx) => {
  const cx = 128, cy = 92, r = 58;
  polygon(ctx, cx, cy, r, 7);
  ctx.stroke();
  for (let i = 0; i < 7; i++) {
    const a = -Math.PI / 2 + (i / 7) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 14, cy + Math.sin(a) * 14);
    ctx.lineTo(cx + Math.cos(a) * (r - 14), cy + Math.sin(a) * (r - 14));
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(cx, cy, 30, 0, Math.PI * 2);
  ctx.stroke();
};

const cloud: Draw = (ctx) => {
  ctx.beginPath();
  ctx.moveTo(70, 130);
  ctx.arc(86, 110, 22, Math.PI * 0.55, Math.PI * 1.45);
  ctx.arc(118, 82, 34, Math.PI * 1.05, Math.PI * 1.85);
  ctx.arc(160, 96, 26, Math.PI * 1.3, Math.PI * 0.15);
  ctx.lineTo(70, 130);
  ctx.stroke();
};

const layers: Draw = (ctx) => {
  for (let i = 0; i < 3; i++) {
    const y = 66 + i * 26;
    ctx.beginPath();
    ctx.moveTo(128, y - 22);
    ctx.lineTo(186, y);
    ctx.lineTo(128, y + 22);
    ctx.lineTo(70, y);
    ctx.closePath();
    ctx.stroke();
  }
};

const shield: Draw = (ctx) => {
  ctx.beginPath();
  ctx.moveTo(128, 34);
  ctx.lineTo(178, 52);
  ctx.quadraticCurveTo(178, 122, 128, 148);
  ctx.quadraticCurveTo(78, 122, 78, 52);
  ctx.closePath();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(106, 92);
  ctx.lineTo(122, 108);
  ctx.lineTo(152, 76);
  ctx.stroke();
};

const loop: Draw = (ctx) => {
  ctx.beginPath();
  for (let i = 0; i <= 120; i++) {
    const t = (i / 120) * Math.PI * 2;
    const d = 1 + Math.sin(t) ** 2;
    ctx.lineTo(128 + (62 * Math.cos(t)) / d, 92 + (62 * Math.sin(t) * Math.cos(t)) / d);
  }
  ctx.stroke();
};

const chip: Draw = (ctx) => {
  ctx.strokeRect(92, 56, 72, 72);
  ctx.strokeRect(110, 74, 36, 36);
  for (let i = 0; i < 4; i++) {
    const o = 66 + i * 17;
    for (const [x1, y1, x2, y2] of [
      [o, 56, o, 40],
      [o, 128, o, 144],
      [92, o, 76, o],
      [164, o, 180, o],
    ]) {
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
  }
};

const PICTOGRAMS: Partial<Record<string, Draw>> = {
  kubernetes: wheel,
  k8s: wheel,
  helm: wheel,
  aws: cloud,
  cloud: cloud,
  gcp: cloud,
  azure: cloud,
  terraform: layers,
  iac: layers,
  architecture: layers,
  security: shield,
  devops: loop,
  cicd: loop,
  gpu: chip,
  llm: chip,
};

export type GlyphCloud = Float32Array; // xyz triples, z = 0

/** Sample `count` points from the tag's pictogram and name. */
export function glyphPoints(tag: string, count: number, fontFamily: string, seed: number): GlyphCloud {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const out = new Float32Array(count * 3);
  if (!ctx) return out;

  ctx.strokeStyle = ctx.fillStyle = '#fff';
  ctx.lineWidth = 7;
  ctx.lineJoin = ctx.lineCap = 'round';
  const pictogram = PICTOGRAMS[tag.toLowerCase()];
  pictogram?.(ctx);

  const label = tag.toLowerCase();
  let px = pictogram ? 34 : 54;
  ctx.font = `700 ${px}px ${fontFamily}`;
  while (ctx.measureText(label).width > SIZE - 24 && px > 14) ctx.font = `700 ${--px}px ${fontFamily}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, SIZE / 2, pictogram ? 204 : SIZE / 2);

  const { data } = ctx.getImageData(0, 0, SIZE, SIZE);
  const inked: number[] = [];
  for (let y = 0; y < SIZE; y += 1) {
    for (let x = 0; x < SIZE; x += 1) if (data[(y * SIZE + x) * 4 + 3] > 140) inked.push(x, y);
  }
  const n = inked.length / 2;
  if (!n) return out;
  for (let i = 0; i < count; i++) {
    const k = Math.floor(hash(seed, i, 1) * n) * 2;
    const jx = hash(seed, i, 2) - 0.5;
    const jy = hash(seed, i, 3) - 0.5;
    out[i * 3] = (inked[k] + jx) / SIZE - 0.5;
    out[i * 3 + 1] = 0.5 - (inked[k + 1] + jy) / SIZE;
    out[i * 3 + 2] = (hash(seed, i, 4) - 0.5) * 0.02;
  }
  return out;
}
