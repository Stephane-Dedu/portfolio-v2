// Hover marker for the lists tied to the sculpture: a single dot in the left margin, level
// with the first line of the hovered entry. Moving to another entry it doesn't slide: its
// head leaves first on a quick spring along an arc that bulges out into the margin, its tail
// follows on a slower one, so the dot stretches into a curved drop, then gathers itself back
// into a dot at the new entry with a little wobble. It pops in on the first hover and shrinks
// away when the pointer leaves the list.

const RADIUS = 3.2; // CSS px
const GAP = 18; // distance from the text to the dot
const HEAD = { k: 150, c: 21 };
const TAIL = { k: 105, c: 18, delay: 0.05 };

type Point = { x: number; y: number };
type Spring = { p: number; v: number };

const step = (s: Spring, target: number, k: number, c: number, dt: number) => {
  s.v += ((target - s.p) * k - s.v * c) * dt;
  s.p += s.v * dt;
};

export function attachMarker(group: HTMLElement) {
  const items = [...group.querySelectorAll<HTMLElement>('[data-hover-list] > li')];
  const ctx = document.createElement('canvas').getContext('2d');
  if (!items.length || !ctx) return;

  const canvas = ctx.canvas;
  canvas.setAttribute('aria-hidden', 'true');
  canvas.className = 'pointer-events-none absolute top-0 -z-10';
  group.prepend(canvas);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const ink = getComputedStyle(document.documentElement).getPropertyValue('--fg').trim() || '#ececea';
  const pad = GAP + RADIUS * 4 + 70; // room for the arc out into the margin
  let width = 0;
  let height = 0;
  let dpr = 1;

  // The flight: a cubic from `from` to `to`, bulging left; head and tail are positions on it
  let from: Point = { x: 0, y: 0 };
  let to: Point = { x: 0, y: 0 };
  let bulge = 0;
  const head: Spring = { p: 1, v: 0 };
  const tail: Spring = { p: 1, v: 0 };
  const size: Spring = { p: 0, v: 0 }; // 0 hidden, 1 shown; overshoots for the wobble
  let sizeTarget = 0;
  let tailStart = 0;
  let arrived = true;
  let clock = 0;
  let frame = 0;
  let last = 0;
  let active: HTMLElement | null = null;
  let leaveTimer = 0;

  const at = (u: number): Point => {
    const t = Math.min(1, Math.max(0, u));
    const dy = to.y - from.y;
    const p1 = { x: from.x - bulge, y: from.y + dy * 0.2 };
    const p2 = { x: to.x - bulge, y: to.y - dy * 0.2 };
    const a = (1 - t) ** 3;
    const b = 3 * (1 - t) ** 2 * t;
    const c = 3 * (1 - t) * t * t;
    const d = t ** 3;
    return { x: a * from.x + b * p1.x + c * p2.x + d * to.x, y: a * from.y + b * p1.y + c * p2.y + d * to.y };
  };

  /** Where the dot sits for an entry: in the margin, level with its first line */
  const anchor = (el: HTMLElement): Point => {
    const g = group.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    // Level with the entry's title if it marks one, else its first line
    const head = el.querySelector<HTMLElement>('[data-marker-anchor]') ?? (el.firstElementChild as HTMLElement | null);
    const first = head?.getBoundingClientRect() ?? r;
    const line = Math.min(first.height, 48);
    return { x: r.left - g.left + pad - GAP, y: first.top - g.top + line / 2 };
  };

  const fly = (el: HTMLElement) => {
    const target = anchor(el);
    if (size.p < 0.05 || reduce.matches) {
      // Nothing on screen yet: appear in place
      from = to = target;
      head.p = tail.p = 1;
      head.v = tail.v = 0;
      if (reduce.matches) size.p = 1;
    } else {
      // Leave from where the dot is now (the middle of the drop if it was still flying)
      const h = at(head.p);
      const t = at(tail.p);
      from = { x: (h.x + t.x) / 2, y: (h.y + t.y) / 2 };
      to = target;
      head.p = tail.p = 0;
      tail.v = 0;
      head.v = 0;
      bulge = Math.min(64, Math.abs(to.y - from.y) * 0.35 + 8);
      tailStart = clock + TAIL.delay;
      arrived = false;
    }
    sizeTarget = 1;
    wake();
  };

  const hide = () => {
    sizeTarget = 0;
    if (reduce.matches) size.p = 0;
    wake();
  };

  const draw = () => {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const r = RADIUS * Math.max(0, size.p);
    if (r < 0.05) return;
    ctx.fillStyle = ink;
    const h = head.p;
    const t = Math.min(tail.p, h);
    if (h - t < 0.002) {
      const p = at(h);
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    // The drop: overlapping discs along the arc, thin at the tail, full at the head;
    // as many as its length needs to stay one continuous shape
    const a = at(t);
    const b = at(h);
    const length = Math.hypot(b.x - a.x, b.y - a.y) * 1.25 + bulge * (h - t);
    const samples = Math.min(600, Math.max(8, Math.ceil(length / (r * 0.3))));
    ctx.beginPath();
    for (let i = 0; i <= samples; i++) {
      const k = i / samples;
      const p = at(t + (h - t) * k);
      const rr = r * (0.35 + 0.65 * k);
      ctx.moveTo(p.x + rr, p.y);
      ctx.arc(p.x, p.y, rr, 0, Math.PI * 2);
    }
    ctx.fill();
  };

  const tick = (now: number) => {
    frame = 0;
    const dt = last ? Math.min((now - last) / 1000, 0.032) : 0.016;
    last = now;
    clock += dt;
    step(head, 1, HEAD.k, HEAD.c, dt);
    if (clock >= tailStart) step(tail, 1, TAIL.k, TAIL.c, dt);
    // When the tail catches up, the dot lands: a kick to the size spring makes it wobble
    if (!arrived && tail.p > 0.97) {
      arrived = true;
      size.v += 9;
    }
    step(size, sizeTarget, 240, 14, dt);
    draw();
    const moving =
      Math.abs(1 - head.p) + Math.abs(head.v) > 0.0005 ||
      Math.abs(1 - tail.p) + Math.abs(tail.v) > 0.0005 ||
      Math.abs(sizeTarget - size.p) + Math.abs(size.v) > 0.001;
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
      // Layout moved: put the dot back on its entry without a flight
      from = to = anchor(active);
      head.p = tail.p = 1;
    }
    draw();
  };

  for (const el of items) {
    const enter = () => {
      clearTimeout(leaveTimer);
      if (active === el) return;
      active = el;
      fly(el);
    };
    el.addEventListener('pointerenter', enter);
    el.addEventListener('focusin', enter);
  }
  // Moving from one entry to the next doesn't count; leaving the list does
  const leave = () => {
    clearTimeout(leaveTimer);
    leaveTimer = window.setTimeout(() => {
      active = null;
      hide();
    }, 140);
  };
  group.addEventListener('pointerleave', leave);
  group.addEventListener('focusout', (e) => {
    if (!group.contains(e.relatedTarget as Node | null)) leave();
  });
  new ResizeObserver(resize).observe(group);
}
