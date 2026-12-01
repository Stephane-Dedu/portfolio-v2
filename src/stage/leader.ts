// A leader line from a point of the sculpture to a small readout naming what it is:
// up at 45°, then out toward the edge of the screen. Changing sculpture, it retracts, the
// readout decodes its new text, and the line draws itself out again; moving within the same
// sculpture (a hovered step), it slides over to the new point instead.

import { gsap } from 'gsap';
import * as THREE from 'three/webgpu';

const RISE = 38;
const RUN = 120;
const NS = 'http://www.w3.org/2000/svg';

export type LeaderMode = 'instant' | 'redraw' | 'slide';

export class Leader {
  private line: SVGPolylineElement;
  private label: HTMLSpanElement;
  private drawn = { t: 0 };
  private text = '';
  private dir = 1;
  /** Where the line starts, in the sculpture's own space (before it turns) */
  readonly at = new THREE.Vector3(0, 3, 0);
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

  set(text: string, at: [number, number, number], side: 'left' | 'right' | 'center', mode: LeaderMode) {
    this.dir = side === 'left' ? -1 : 1;
    const [x, y, z] = at;
    const decode = () =>
      gsap.to(this.label, { duration: 0.7, scrambleText: { text, chars: '▪▫/\\_<>01#', speed: 0.6 }, overwrite: true });

    if (mode === 'instant') {
      this.at.set(x, y, z);
      this.label.textContent = text;
      this.drawn.t = 1;
    } else if (mode === 'slide') {
      // Same sculpture: keep the line drawn and glide to the new point
      gsap.to(this.at, { x, y, z, duration: 0.9, ease: 'power3.inOut', overwrite: true });
      if (text !== this.text) decode();
    } else if (text !== this.text) {
      gsap
        .timeline({ overwrite: true })
        .to(this.drawn, { t: 0, duration: 0.28, ease: 'power2.in' })
        .call(() => {
          this.at.set(x, y, z);
          decode();
        })
        .to(this.drawn, { t: 1, duration: 0.75, ease: 'power3.out' }, '+=0.35');
    } else this.at.set(x, y, z);
    this.text = text;
  }

  /** `turn` maps the point from the sculpture's space to the world (its spin and slide). */
  update(camera: THREE.Camera, width: number, height: number, turn: (p: THREE.Vector3) => THREE.Vector3) {
    const visible = width >= 900 && this.text;
    this.root.style.opacity = visible ? '1' : '0';
    if (!visible) return;
    const p = turn(this.point.copy(this.at)).project(camera);
    const x0 = ((p.x + 1) / 2) * width;
    const y0 = ((1 - p.y) / 2) * height;
    this.labelWidth = this.label.offsetWidth;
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
