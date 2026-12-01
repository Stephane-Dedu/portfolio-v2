// Hero certifications: hovering one dissolves its small mark into points that rise and
// assemble a large version of the mark, with the certification code under it, above the
// list. Moving to another certification morphs the large mark into the next one; leaving
// the list sends the points back into the small mark. Same morph as the blog racks
// (points paired by height rank, staggered departures, an arc and some churn in flight),
// drawn on a 2D canvas so the home page doesn't need three.js.

import { CERT_COLORS, CERT_ICONS } from '../lib/cert-icons';
import type { CertIconName } from '../lib/site';

const N = 1500;
const SAMPLE = 256; // offscreen sampling canvas width, in px
const SAMPLE_H = SAMPLE + 40; // room for the code under the mark
const MARK = 196; // mark size on that canvas
const MARK_TOP = 6;
const MARK_CENTER = MARK_TOP + MARK / 2 - SAMPLE_H / 2; // mark center, relative to the shape center
const MORPH = 1.05; // seconds
const SPREAD = 0.55; // share of the morph each point spends in flight
const LEAVE_DELAY = 140; // ms before leaving the list counts, so moving between rows doesn't flicker

type Cert = { el: HTMLElement; icon: HTMLElement; name: CertIconName; code: string };
/** Points in a SAMPLE × SAMPLE box centered on 0, sorted top to bottom, with a flag for the code text. */
type Shape = { x: Float32Array; y: Float32Array; text: Uint8Array };

const hash = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const easeInOut = (p: number) => (p < 0.5 ? 4 * p * p * p : 1 - (-2 * p + 2) ** 3 / 2);

function sampleShape(name: CertIconName, code: string, font: string): Shape {
  const canvas = document.createElement('canvas');
  canvas.width = SAMPLE;
  canvas.height = SAMPLE_H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const icon = CERT_ICONS[name];
  const [, , vw, vh] = icon.viewBox.split(/\s+/).map(Number);
  const scale = MARK / Math.max(vw, vh);
  ctx.save();
  ctx.translate((SAMPLE - vw * scale) / 2, MARK_TOP + (MARK - vh * scale) / 2);
  ctx.scale(scale, scale);
  ctx.fillStyle = '#fff';
  for (const d of icon.paths) ctx.fill(new Path2D(d));
  ctx.restore();
  const textTop = MARK_TOP + MARK + 12;
  ctx.font = `700 34px ${font}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#fff';
  ctx.fillText(code, SAMPLE / 2, textTop);

  const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const mark: number[] = [];
  const text: number[] = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] > 140) (y < textTop - 4 ? mark : text).push(x, y);
    }
  }
  // Most points draw the mark; the code gets enough to read
  const textShare = text.length ? 0.2 : 0;
  const points: [number, number, number][] = [];
  for (let k = 0; k < N; k++) {
    const isText = k < N * textShare;
    const pool = isText ? text : mark;
    const i = Math.floor(hash(k * 3.1 + (isText ? 7 : 1)) * (pool.length / 2)) * 2;
    points.push([pool[i] + hash(k + 0.5) - 0.5 - SAMPLE / 2, pool[i + 1] + hash(k + 0.7) - 0.5 - height / 2, isText ? 1 : 0]);
  }
  points.sort((a, b) => a[1] - b[1]);
  return {
    x: Float32Array.from(points, (p) => p[0]),
    y: Float32Array.from(points, (p) => p[1]),
    text: Uint8Array.from(points, (p) => p[2]),
  };
}

const rgba = (hex: string, a: number) => {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? [...h].map((c) => c + c).join('') : h;
  const n = Number.parseInt(full, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
};

/** A soft round sprite per color, so thousands of points glow without per-point gradients. */
function sprite(color: string, glow: boolean) {
  const size = 32;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, rgba(color, 1));
  g.addColorStop(glow ? 0.18 : 0.35, rgba(color, 1));
  g.addColorStop(glow ? 0.4 : 0.5, rgba(color, glow ? 0.3 : 0));
  g.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return c;
}

export function initCertHologram(canvas: HTMLCanvasElement) {
  const section = canvas.parentElement!;
  const stage = document.querySelector<HTMLElement>('[data-cert-stage]');
  const certs: Cert[] = [...document.querySelectorAll<HTMLElement>('[data-cert]')].map((el) => ({
    el,
    icon: el.querySelector<HTMLElement>('[data-cert-icon]')!,
    name: el.dataset.certIconName as CertIconName,
    code: el.dataset.certCode ?? '',
  }));
  const ctx = canvas.getContext('2d');
  if (!stage || !certs.length || !ctx) return;

  const enabled = matchMedia('(hover: hover) and (min-width: 1024px)');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const font = getComputedStyle(canvas).fontFamily;
  const shapes = new Map<string, Shape>();
  const shapeOf = (c: Cert) => {
    const key = `${c.name}:${c.code}`;
    if (!shapes.has(key)) shapes.set(key, sampleShape(c.name, c.code, font));
    return shapes.get(key)!;
  };

  // Particle state, in CSS px relative to the section
  const cx = new Float32Array(N);
  const cy = new Float32Array(N);
  const fx = new Float32Array(N);
  const fy = new Float32Array(N);
  const tx = new Float32Array(N);
  const ty = new Float32Array(N);
  let textNow: Uint8Array = new Uint8Array(N);
  let textNext: Uint8Array = new Uint8Array(N);
  const seed = Float32Array.from({ length: N }, (_, k) => hash(k * 1.37 + 0.11));
  // Mostly top first, a little random so the front isn't a hard line
  const delay = Float32Array.from({ length: N }, (_, k) => 0.7 * (k / (N - 1)) + 0.3 * seed[k]);

  let progress = 1;
  let alphaFrom = 0;
  let alphaTo = 0;
  let colorFrom = '#fff';
  let colorTo = '#fff';
  let active = -1;
  let last = -1;
  let leaveTimer = 0;
  let raf = 0;
  let prev = 0;
  let time = 0;
  let dark = false;
  let sprites = new Map<string, HTMLCanvasElement>();
  let width = 0;
  let height = 0;
  let dpr = 1;

  const spriteOf = (color: string) => {
    if (!sprites.has(color)) sprites.set(color, sprite(color, dark));
    return sprites.get(color)!;
  };
  let textColor = '#888888';
  let bgColor = '#000000';
  const readTheme = () => {
    dark = document.documentElement.dataset.theme === 'dark';
    const css = getComputedStyle(document.documentElement);
    textColor = css.getPropertyValue('--fg').trim() || '#888888';
    bgColor = css.getPropertyValue('--bg').trim() || '#000000';
    sprites = new Map();
  };
  const brand = (c: Cert) => (dark && c.name === 'terraform' ? '#a77bdb' : CERT_COLORS[c.name]);

  const resize = () => {
    const r = section.getBoundingClientRect();
    width = r.width;
    height = r.height;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
  };

  /** Where the large mark sits: centered over the list, in the space above its label. */
  const stageBox = () => {
    const s = section.getBoundingClientRect();
    const st = stage.getBoundingClientRect();
    const label = stage.querySelector<HTMLElement>('.label')?.getBoundingClientRect() ?? st;
    const top = Math.max(s.top + 12, st.top - 110);
    const bottom = label.top - 6;
    const size = Math.max(140, Math.min(280, (bottom - top) * 1.12));
    return { x: st.left + st.width / 2 - s.left, y: (top + bottom) / 2 - s.top, scale: size / SAMPLE_H, size };
  };
  /** The small mark: the shape scaled down so its mark sits exactly on the icon. */
  const iconBox = (c: Cert) => {
    const s = section.getBoundingClientRect();
    const r = c.icon.getBoundingClientRect();
    const scale = r.width / MARK;
    return { x: r.left + r.width / 2 - s.left, y: r.top + r.height / 2 - s.top - MARK_CENTER * scale, scale, size: r.width };
  };
  type Box = ReturnType<typeof stageBox>;
  // The large mark gets a soft patch of page color behind it, so it reads over the ASCII sky
  let halo: Box | null = null;
  const place = (shape: Shape, box: Box, outX: Float32Array, outY: Float32Array) => {
    for (let k = 0; k < N; k++) {
      outX[k] = box.x + shape.x[k] * box.scale;
      outY[k] = box.y + shape.y[k] * box.scale;
    }
  };

  const morphTo = (shape: Shape, box: Box, alpha: number, color: string) => {
    fx.set(cx);
    fy.set(cy);
    place(shape, box, tx, ty);
    if (alpha > 0) halo = box;
    textNow = textNext;
    textNext = shape.text;
    alphaFrom = currentAlpha();
    alphaTo = alpha;
    colorFrom = colorTo;
    colorTo = color;
    progress = motion.matches ? 1 : 0;
    run();
  };
  const currentAlpha = () => alphaFrom + (alphaTo - alphaFrom) * clamp01(progress);

  const enter = (i: number) => {
    window.clearTimeout(leaveTimer);
    if (!enabled.matches || i === active) return;
    const cert = certs[i];
    const shape = shapeOf(cert);
    // Coming from nothing: start inside the small mark the reader is pointing at
    if (currentAlpha() < 0.02) {
      place(shape, iconBox(cert), cx, cy);
      textNext = shape.text;
      colorTo = brand(cert);
    }
    active = i;
    last = i;
    morphTo(shape, stageBox(), 1, brand(cert));
  };
  const leave = () => {
    window.clearTimeout(leaveTimer);
    leaveTimer = window.setTimeout(() => {
      if (active < 0) return;
      active = -1;
      const cert = certs[last];
      morphTo(shapeOf(cert), iconBox(cert), 0, brand(cert));
    }, LEAVE_DELAY);
  };

  const draw = () => {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const alphaAll = currentAlpha();
    if (alphaAll <= 0.001 && progress >= 1) return false;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (halo) {
      const r = halo.size * 0.62;
      const g = ctx.createRadialGradient(halo.x, halo.y, 0, halo.x, halo.y, r);
      g.addColorStop(0, rgba(bgColor, 0.88 * alphaAll));
      g.addColorStop(0.6, rgba(bgColor, 0.7 * alphaAll));
      g.addColorStop(1, rgba(bgColor, 0));
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = g;
      ctx.fillRect(halo.x - r, halo.y - r, r * 2, r * 2);
    }
    ctx.globalCompositeOperation = dark ? 'lighter' : 'source-over';
    const spread = 1 - SPREAD;
    const settled = progress >= 1;
    for (let k = 0; k < N; k++) {
      const p = clamp01((progress - delay[k] * spread) / SPREAD);
      const e = easeInOut(p);
      const dx = tx[k] - fx[k];
      const dy = ty[k] - fy[k];
      let x = fx[k] + dx * e;
      let y = fy[k] + dy * e;
      // Bow out to one side or the other, and churn while in flight
      const len = Math.hypot(dx, dy) || 1;
      const arc = Math.sin(Math.PI * e) * Math.min(60, len * 0.25) * (0.4 + 0.6 * seed[k]) * (k % 2 ? 1 : -1);
      x += (-dy / len) * arc;
      y += (dx / len) * arc;
      const churn = Math.sqrt(Math.sin(Math.PI * p)) * 14;
      x += Math.sin(time * 2.1 + seed[k] * 91) * churn;
      y += Math.cos(time * 1.7 + seed[k] * 53) * churn;
      // Settled, the mark breathes a little
      if (settled && alphaTo > 0) y += Math.sin(time * 1.3 + seed[k] * 40) * 0.6;
      cx[k] = x;
      cy[k] = y;

      const isText = e < 0.5 ? textNow[k] : textNext[k];
      const color = isText ? textColor : e < 0.5 ? colorFrom : colorTo;
      const twinkle = 0.7 + 0.3 * Math.sin(time * (1.5 + seed[k] * 2) + seed[k] * 60);
      const glint = settled && hash(seed[k] * 917 + Math.floor(time * 12)) < 0.03 ? 1.8 : 1;
      const a = (alphaFrom + (alphaTo - alphaFrom) * e) * twinkle;
      if (a < 0.01) continue;
      ctx.globalAlpha = Math.min(1, a * (isText ? 0.9 : 1));
      const size = (dark ? 4.4 : 3.4) * glint * (0.8 + 0.4 * seed[k]);
      ctx.drawImage(spriteOf(color), x - size / 2, y - size / 2, size, size);
    }
    ctx.globalAlpha = 1;
    return true;
  };

  const frame = (now: number) => {
    const dt = Math.min(0.05, (now - prev) / 1000);
    prev = now;
    time += dt;
    progress = Math.min(1, progress + dt / MORPH);
    const visible = draw();
    // Keep breathing while a mark is up; stop once everything is back in the small mark
    raf = visible && !motion.matches ? requestAnimationFrame(frame) : 0;
  };
  const run = () => {
    if (motion.matches) {
      draw();
      return;
    }
    if (raf) return;
    prev = performance.now();
    raf = requestAnimationFrame(frame);
  };

  certs.forEach((c, i) => {
    c.el.addEventListener('pointerenter', () => enter(i));
    c.el.addEventListener('focus', () => enter(i));
    c.el.addEventListener('pointerleave', leave);
    c.el.addEventListener('blur', leave);
  });
  new ResizeObserver(() => {
    resize();
    // Keep a settled mark where it belongs after a resize
    if (active >= 0) {
      halo = stageBox();
      place(shapeOf(certs[active]), halo, tx, ty);
      fx.set(tx);
      fy.set(ty);
      cx.set(tx);
      cy.set(ty);
      progress = 1;
      run();
    } else draw();
  }).observe(section);
  new MutationObserver(() => {
    readTheme();
    run();
  }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  enabled.addEventListener('change', () => {
    if (!enabled.matches) {
      active = -1;
      alphaFrom = alphaTo = 0;
      progress = 1;
      draw();
    }
  });
  readTheme();
  resize();
}
