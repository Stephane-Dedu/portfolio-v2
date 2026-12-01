// A leader line from the top of the sculpture to a small readout naming what it is:
// up at 45°, then out toward the edge of the screen. On every change it retracts, the
// readout decodes its new text, and the line draws itself out again.

import { gsap } from 'gsap';
import * as THREE from 'three/webgpu';

const RISE = 38;
const RUN = 120;
const NS = 'http://www.w3.org/2000/svg';

export class Leader {
  private line: SVGPolylineElement;
  private label: HTMLSpanElement;
  private drawn = { t: 0 };
  private text = '';
  private top = 3;
  private dir = 1;
  private point = new THREE.Vector3();
  private labelWidth = 0;

  constructor(private root: HTMLElement) {
    root.replaceChildren();
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'absolute inset-0 size-full overflow-visible');
    this.line = document.createElementNS(NS, 'polyline');
    this.line.setAttribute('fill', 'none');
    this.line.setAttribute('stroke', 'rgb(231 233 237 / 0.45)');
    this.line.setAttribute('stroke-width', '1');
    svg.append(this.line);
    this.label = document.createElement('span');
    this.label.className = 'label over-scene absolute top-0 left-0 whitespace-nowrap text-fg';
    root.append(svg, this.label);
  }

  /** Point at a new sculpture: retract, decode the new text, draw out again. */
  set(text: string, top: number, side: 'left' | 'right' | 'center', instant = false) {
    this.top = top;
    this.dir = side === 'left' ? -1 : 1;
    if (text === this.text) return;
    this.text = text;
    const swap = () => {
      if (instant) this.label.textContent = text;
      else gsap.to(this.label, { duration: 0.7, scrambleText: { text, chars: '▪▫/\\_<>01#', speed: 0.6 } });
      this.labelWidth = 0;
    };
    if (instant) {
      swap();
      this.drawn.t = 1;
      return;
    }
    gsap
      .timeline({ overwrite: true })
      .to(this.drawn, { t: 0, duration: 0.28, ease: 'power2.in' })
      .call(swap)
      .to(this.drawn, { t: 1, duration: 0.75, ease: 'power3.out' }, '+=0.35');
  }

  update(camera: THREE.Camera, width: number, height: number) {
    const visible = width >= 900 && this.text;
    this.root.style.opacity = visible ? '1' : '0';
    if (!visible) return;
    const p = this.point.set(0, this.top + 0.18, 0).project(camera);
    const x0 = ((p.x + 1) / 2) * width;
    const y0 = ((1 - p.y) / 2) * height;
    if (!this.labelWidth) this.labelWidth = this.label.offsetWidth;
    // Go the other way when the readout would run off the screen
    const reach = RISE + RUN + 10 + this.labelWidth;
    let dir = this.dir;
    if (dir > 0 && x0 + reach > width - 16) dir = -1;
    else if (dir < 0 && x0 - reach < 16) dir = 1;
    const x1 = x0 + dir * RISE;
    const y1 = y0 - RISE;
    const x2 = x1 + dir * RUN;
    // Draw only the part of the path the timeline has reached
    const first = Math.hypot(RISE, RISE);
    const total = first + RUN;
    let along = this.drawn.t * total;
    const pts = [`${x0},${y0}`];
    if (along <= first) {
      const k = along / first;
      pts.push(`${x0 + (x1 - x0) * k},${y0 + (y1 - y0) * k}`);
    } else {
      along -= first;
      pts.push(`${x1},${y1}`, `${x1 + dir * along},${y1}`);
    }
    this.line.setAttribute('points', pts.join(' '));
    const lx = dir > 0 ? x2 + 10 : x2 - 10 - this.labelWidth;
    this.label.style.transform = `translate(${lx.toFixed(1)}px, ${(y1 - 7).toFixed(1)}px)`;
    this.label.style.opacity = String(Math.max(0, this.drawn.t * 1.4 - 0.4));
  }
}
