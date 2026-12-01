// Which sculpture the stage should show: the [data-shape] block nearest the middle of the
// viewport, unless the pointer (or keyboard focus) is on one, which wins.

export type Side = 'left' | 'right' | 'center';
export type Target = { shape: string; side: Side; label: string; el: HTMLElement };

export class Tracker {
  readonly items: Target[];
  private hovered: Target | null = null;
  private cleanups: (() => void)[] = [];

  constructor(root: ParentNode = document) {
    this.items = [...root.querySelectorAll<HTMLElement>('[data-shape]')].map((el) => ({
      el,
      shape: el.dataset.shape ?? 'cloud',
      side: (el.dataset.side as Side) ?? 'center',
      label: el.dataset.label ?? '',
    }));
    for (const item of this.items) {
      // Only small blocks (a certification row) take over on hover; whole sections don't
      if (item.el.tagName !== 'LI') continue;
      const enter = () => (this.hovered = item);
      const leave = () => this.hovered === item && (this.hovered = null);
      item.el.addEventListener('pointerenter', enter);
      item.el.addEventListener('pointerleave', leave);
      item.el.addEventListener('focusin', enter);
      item.el.addEventListener('focusout', leave);
      this.cleanups.push(() => {
        item.el.removeEventListener('pointerenter', enter);
        item.el.removeEventListener('pointerleave', leave);
        item.el.removeEventListener('focusin', enter);
        item.el.removeEventListener('focusout', leave);
      });
    }
  }

  /** The block the stage should follow right now. */
  current(): Target {
    if (this.hovered?.el.getClientRects().length) return this.hovered;
    const mid = window.innerHeight * 0.5;
    let best = this.items[0];
    let bestDistance = Infinity;
    for (const item of this.items) {
      // Filtered out (hidden): not a candidate
      if (!item.el.getClientRects().length) continue;
      const r = item.el.getBoundingClientRect();
      if (r.bottom < 0 || r.top > window.innerHeight) continue;
      // Distance from the middle line to the block (0 when the line crosses it)
      const d = r.top > mid ? r.top - mid : r.bottom < mid ? mid - r.bottom : 0;
      // Prefer the smaller block when the line crosses several (a row inside its section)
      const score = d + (d === 0 ? r.height * 1e-4 : 0);
      if (score < bestDistance) {
        bestDistance = score;
        best = item;
      }
    }
    return best;
  }

  destroy() {
    this.cleanups.forEach((f) => f());
  }
}
