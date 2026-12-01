// Hover marker for the lists tied to the sculpture. Hovering an entry lays a patch of
// stippled dots behind its left edge, dense at the edge and thinning out to the right;
// moving to another entry, the same dots flow over to it, each on its own spring and a
// little after the one above it; leaving the list, they fade out. Each entry's stipple
// comes from its own seed, so a resting patch never flickers: only the dots' bodies move.

type Dot = { x: number; y: number; vx: number; vy: number; tx: number; ty: number; a: number; ta: number; start: number };

const COUNT = 150;
const SIZE = 1.5; // CSS px, square like a print dot
const GRID = 3; // dots sit on a 3px grid so the patch reads as a stipple, not noise
const REACH = 34; // how far left of the text the patch starts
const SPAN = 0.2; // share of the entry's width it reaches over
const STAGGER = 0.16; // seconds between the first and the last dot leaving
const STIFFNESS = 150;
const DAMPING = 19;

const rng = (seed: number) => {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
};

export function attachDots(group: HTMLElement) {
  const items = [...group.querySelectorAll<HTMLElement>('[data-hover-list] > li')];
  const ctx0 = document.createElement('canvas').getContext('2d');
  if (!items.length || !ctx0) return;

  const canvas = ctx0.canvas;
  canvas.setAttribute('aria-hidden', 'true');
  canvas.className = 'pointer-events-none absolute top-0 -z-10';
  group.prepend(canvas);
  const ctx = ctx0;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const ink = getComputedStyle(document.documentElement).getPropertyValue('--fg').trim() || '#ececea';
  const dots: Dot[] = Array.from({ length: COUNT }, () => ({ x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0, a: 0, ta: 0, start: 0 }));
  const pad = REACH + 8;
  let width = 0;
  let height = 0;
  let dpr = 1;
  let clock = 0;
  let frame = 0;
  let last = 0;
  let active: HTMLElement | null = null;
  let leaveTimer = 0;

  /** The stipple for an entry, in canvas coordinates, sorted top to bottom. */
  const targetsFor = (el: HTMLElement) => {
    const g = group.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const x0 = r.left - g.left + pad - REACH;
    const x1 = r.left - g.left + pad + r.width * SPAN;
    const y0 = r.top - g.top + 4;
    const y1 = r.bottom - g.top - 4;
    const random = rng(items.indexOf(el) * 7919 + 101);
    const out: { x: number; y: number; a: number }[] = [];
    while (out.length < COUNT) {
      const u = random();
      const v = random();
      // Fewer dots the further right
      if (random() > (1 - u) ** 2.4) continue;
      out.push({
        x: Math.round((x0 + u * (x1 - x0)) / GRID) * GRID,
        y: Math.round((y0 + v * (y1 - y0)) / GRID) * GRID,
        a: 0.18 + 0.5 * (1 - u) * (0.7 + 0.3 * random()),
      });
    }
    return out.sort((p, q) => p.y - q.y || p.x - q.x);
  };

  const visible = () => dots.some((d) => d.a > 0.01);

  const aim = (el: HTMLElement) => {
    const fresh = !visible();
    const targets = targetsFor(el);
    dots.forEach((d, i) => {
      const t = targets[i];
      d.tx = t.x;
      d.ty = t.y;
      d.ta = t.a;
      d.start = clock + (i / COUNT) * STAGGER;
      // Appearing from nothing: start just left of the patch and slide in while fading up
      if (fresh || reduce.matches) {
        d.x = t.x - (reduce.matches ? 0 : 10);
        d.y = t.y;
        d.vx = d.vy = 0;
        if (reduce.matches) d.a = t.a;
      }
    });
    wake();
  };

  const release = () => {
    for (const d of dots) d.ta = 0;
    if (reduce.matches) for (const d of dots) d.a = 0;
    wake();
  };

  const draw = () => {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = ink;
    const s = Math.max(1, Math.round(SIZE * dpr));
    for (const d of dots) {
      if (d.a < 0.01) continue;
      ctx.globalAlpha = d.a;
      // Whole device pixels: crisp square dots
      ctx.fillRect(Math.round(d.x * dpr), Math.round(d.y * dpr), s, s);
    }
    ctx.globalAlpha = 1;
  };

  const tick = (now: number) => {
    frame = 0;
    const dt = last ? Math.min((now - last) / 1000, 0.032) : 0.016;
    last = now;
    clock += dt;
    let moving = false;
    for (const d of dots) {
      if (clock >= d.start) {
        d.vx += ((d.tx - d.x) * STIFFNESS - d.vx * DAMPING) * dt;
        d.vy += ((d.ty - d.y) * STIFFNESS - d.vy * DAMPING) * dt;
        d.x += d.vx * dt;
        d.y += d.vy * dt;
      }
      d.a += (d.ta - d.a) * Math.min(1, dt * (d.ta > d.a ? 7 : 5));
      if (Math.abs(d.tx - d.x) + Math.abs(d.ty - d.y) > 0.05 || Math.abs(d.vx) + Math.abs(d.vy) > 0.05 || Math.abs(d.ta - d.a) > 0.004) {
        moving = true;
      }
    }
    draw();
    if (moving) frame = requestAnimationFrame(tick);
    else last = 0;
  };

  const wake = () => {
    if (reduce.matches) {
      draw();
      return;
    }
    if (!frame) frame = requestAnimationFrame(tick);
  };

  const resize = () => {
    const r = group.getBoundingClientRect();
    width = r.width + pad;
    height = r.height;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.style.left = `${-pad}px`;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    if (active) {
      // Layout moved: put the patch back on its entry without a flight
      const targets = targetsFor(active);
      dots.forEach((d, i) => Object.assign(d, { x: targets[i].x, y: targets[i].y, tx: targets[i].x, ty: targets[i].y }));
    }
    draw();
  };

  for (const el of items) {
    const enter = () => {
      clearTimeout(leaveTimer);
      if (active === el) return;
      active = el;
      aim(el);
    };
    el.addEventListener('pointerenter', enter);
    el.addEventListener('focusin', enter);
  }
  // Leaving one entry for the next doesn't count; leaving the list does
  const leave = () => {
    clearTimeout(leaveTimer);
    leaveTimer = window.setTimeout(() => {
      active = null;
      release();
    }, 120);
  };
  group.addEventListener('pointerleave', leave);
  group.addEventListener('focusout', (e) => {
    if (!group.contains(e.relatedTarget as Node | null)) leave();
  });
  new ResizeObserver(resize).observe(group);
}
