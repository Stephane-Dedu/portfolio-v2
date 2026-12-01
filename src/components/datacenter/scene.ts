// The hall: a raised-floor aisle of racks, one rack per post. Scrolling the list walks
// the camera down the aisle; hovering a post walks up to its rack, lights it from above
// and pulls its tag out of the rack front as a cloud of points.

import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  DataTexture,
  DirectionalLight,
  Float32BufferAttribute,
  FloatType,
  Fog,
  HalfFloatType,
  HemisphereLight,
  InstancedMesh,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshStandardMaterial,
  NearestFilter,
  NoToneMapping,
  Object3D,
  PerspectiveCamera,
  PlaneGeometry,
  Points,
  Quaternion,
  RGBAFormat,
  Scene,
  ShaderMaterial,
  SpotLight,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { readPalette, type Palette } from '../../lib/palette';
import { glyphPoints } from './glyphs';
import {
  AISLE_X,
  dataRoute,
  FLOOR_HALF,
  fillRack,
  frontX,
  Hall,
  HALL_START,
  hash,
  powerRoute,
  RACK_D,
  RACK_H,
  RACK_W,
  rackCenter,
  rackStart,
  TILE,
  TRAY_X,
  TRAY_Y,
  U,
  U_BASE,
  VENT_X,
  z,
  type Post,
  type Route,
} from './layout';
import {
  beamDustMaterial,
  beamMaterial,
  dustMaterial,
  FinishShader,
  floorMaterial,
  glyphMaterial,
  ledMaterial,
  ReflectionShader,
  setBeamLook,
  setDustLook,
  setGlyphLook,
  setLedLook,
  setTrailLook,
  setWashLook,
  setWireLook,
  sparkMaterial,
  trailMaterial,
  washMaterial,
  wireMaterial,
  type Look,
} from './materials';

const DEG = Math.PI / 180;
const EYE_Y = 2.6;
const PITCH_REST = -7 * DEG;
const READ_LINE = 0.45; // the post crossing 45% of the viewport is the one being read
const GLYPH_POINTS = 1600;
const BEAM_DUST = 420;
const BEAM_R0 = 0.07;
const BEAM_R1 = 0.62;
const SPOTS = 3;
const REVEAL_TIME = 2.8;
const WALL_X = 5.12;
const WALL_H = 4.8;
const REFLECTION_SCALE = 0.35;
const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const nearFade = (depth: number, glow: number) => {
  const far = smooth(1, 2.8, depth);
  return far + (smooth(0.25, 1.5, depth) - far) * glow;
};

// ---------- Geometry ----------

class LineBuilder {
  pos: number[] = [];
  rack: number[] = [];
  layer: number[] = [];
  line(x1: number, y1: number, d1: number, x2: number, y2: number, d2: number, layer: number, rack = -1) {
    this.pos.push(x1, y1, z(d1), x2, y2, z(d2));
    this.rack.push(rack, rack);
    this.layer.push(layer, layer);
  }
  /** Long runs are cut in short pieces so fog and the near fade are evaluated along them. */
  run(x: number, y: number, d1: number, d2: number, layer: number, rack = -1) {
    for (let d = d1; d < d2 - 0.001; d += 1.2) this.line(x, y, d, x, y, Math.min(d + 1.2, d2), layer, rack);
  }
  geometry() {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.pos, 3));
    g.setAttribute('aRack', new Float32BufferAttribute(this.rack, 1));
    g.setAttribute('aLayer', new Float32BufferAttribute(this.layer, 1));
    return g;
  }
}

class LedBuilder {
  pos: number[] = [];
  rack: number[] = [];
  kind: number[] = [];
  seed: number[] = [];
  led(x: number, y: number, d: number, kind: number, rack: number) {
    this.pos.push(x, y, z(d));
    this.rack.push(rack);
    this.kind.push(kind);
    this.seed.push(this.seed.length + 1);
  }
  geometry() {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.pos, 3));
    g.setAttribute('aRack', new Float32BufferAttribute(this.rack, 1));
    g.setAttribute('aKind', new Float32BufferAttribute(this.kind, 1));
    g.setAttribute('aSeed', new Float32BufferAttribute(this.seed, 1));
    return g;
  }
}

function buildHall(hall: Hall) {
  const lines = new LineBuilder();
  const leds = new LedBuilder();
  const end = hall.length + 4;

  // Overhead: cable trays with their rungs, containment rails over the racks
  for (const side of [1, -1]) {
    const r = side * 1.95;
    const i = side * 2.41;
    lines.run(r, TRAY_Y, HALL_START, end, 1);
    lines.run(i, TRAY_Y, HALL_START, end, 1);
    for (let d = HALL_START; d <= end + 0.01; d += 0.55) lines.line(r, TRAY_Y, d, i, TRAY_Y, d, 1);
    lines.run(side * 2.75, 2.95, HALL_START, end, 1);
    lines.run(side * 2.75, 3.02, HALL_START, end, 1);
    // Building columns along the walls, each with a vertical LED strip on its face
    const x = side * 4.7;
    for (let d = 2; d < end; d += 6) {
      lines.line(x, 0, d, x, 4.6, d, 4);
      lines.line(x, 0, d + 0.5, x, 4.6, d + 0.5, 4);
      lines.line(x, 4.6, d, x, 4.6, d + 0.5, 4);
      for (let y = 0.35; y < 4.2; y += 0.035) leds.led(x - side * 0.01, y, d + 0.25, 3, -1);
    }
    // A cove light along the top of the wall
    for (let d = HALL_START; d < end; d += 0.06) leds.led(side * (WALL_X - 0.02), 4.42, d, 3, -1);
  }

  hall.racks.forEach((rack, n) => {
    const { side, slot } = rack;
    const a = frontX(side) - side * 0.004; // just proud of the door so lines win the depth test
    const back = side * (AISLE_X + RACK_D);
    const l0 = rackStart(slot);
    const l1 = l0 + RACK_W;
    const m = (l0 + l1) / 2;
    // Frame
    lines.line(a, 0, l0, a, RACK_H, l0, 2, n);
    lines.line(a, 0, l1, a, RACK_H, l1, 2, n);
    lines.line(a, RACK_H, l0, a, RACK_H, l1, 2, n);
    lines.line(a, 0, l0, a, 0, l1, 2, n);
    lines.line(back, RACK_H, l0, back, RACK_H, l1, 2, n);
    lines.line(a, RACK_H, l0, back, RACK_H, l0, 2, n);
    lines.line(a, RACK_H, l1, back, RACK_H, l1, 2, n);
    lines.line(back, 0, l0, back, RACK_H, l0, 2, n);
    lines.line(a, 0, l0, back, 0, l0, 2, n);
    // Side panels, seen through the gaps and at the head of the row: a recessed panel,
    // two stiffeners and a block of vent slots
    for (const d of [l0 - 0.003, l1 + 0.003]) {
      const i0 = frontX(side) + side * 0.08;
      const i1 = back - side * 0.08;
      lines.line(i0, 0.1, d, i1, 0.1, d, 3, n);
      lines.line(i0, RACK_H - 0.1, d, i1, RACK_H - 0.1, d, 3, n);
      lines.line(i0, 0.1, d, i0, RACK_H - 0.1, d, 3, n);
      lines.line(i1, 0.1, d, i1, RACK_H - 0.1, d, 3, n);
      for (const y of [RACK_H * 0.36, RACK_H * 0.68]) lines.line(i0, y, d, i1, y, d, 3, n);
      for (let k = 0; k < 7; k++) {
        const y = RACK_H - 0.22 - k * 0.045;
        lines.line(i0 + side * 0.12, y, d, i0 + side * 0.5, y, d, 3, n);
      }
      // Three status lights by the front edge
      for (let k = 0; k < 3; k++) leds.led(frontX(side) + side * 0.05, RACK_H - 0.24 - k * 0.05, d, 0, n);
    }
    // The panel at the head of the row carries a light strip along its front edge
    const head = slot === 0 ? l0 - 0.004 : slot === hall.slots - 1 ? l1 + 0.004 : null;
    if (head !== null) for (let y = 0.15; y < RACK_H - 0.12; y += 0.03) leds.led(frontX(side) + side * 0.025, y, head, 3, n);
    // On top: a brush grommet where the drop comes in, and the cables fanning out to the front
    const gx = side * TRAY_X;
    lines.line(gx - 0.1, RACK_H + 0.002, m - 0.12, gx + 0.1, RACK_H + 0.002, m - 0.12, 3, n);
    lines.line(gx - 0.1, RACK_H + 0.002, m + 0.12, gx + 0.1, RACK_H + 0.002, m + 0.12, 3, n);
    lines.line(gx - 0.1, RACK_H + 0.002, m - 0.12, gx - 0.1, RACK_H + 0.002, m + 0.12, 3, n);
    lines.line(gx + 0.1, RACK_H + 0.002, m - 0.12, gx + 0.1, RACK_H + 0.002, m + 0.12, 3, n);
    for (const spread of [-0.22, 0, 0.22]) {
      lines.line(gx, RACK_H + 0.006, m, frontX(side) + side * 0.12, RACK_H + 0.006, m + spread, 1, n);
    }
    // Drop from the tray and the power whip box
    lines.line(side * TRAY_X, TRAY_Y, m, side * TRAY_X, RACK_H, m, 1, n);
    const h = side * 2.7;
    lines.line(h, 2.95, m - 0.08, h, 2.95, m + 0.08, 1, n);
    lines.line(h, 2.95, m - 0.08, h, 2.79, m - 0.08, 1, n);
    lines.line(h, 2.95, m + 0.08, h, 2.79, m + 0.08, 1, n);
    lines.line(h, 2.79, m - 0.08, h, 2.79, m + 0.08, 1, n);
    lines.line(h, 2.79, m + 0.03, h, RACK_H, m + 0.03, 1, n);
    // Mounting rails and the equipment in them
    const g0 = l0 + 0.1;
    const g1 = l1 - 0.1;
    const top = U_BASE + 47 * U;
    lines.line(a, U_BASE, g0, a, top, g0, 3, n);
    lines.line(a, U_BASE, g1, a, top, g1, 3, n);
    const units = fillRack(rack.kind, slot * 2 + (side === 1 ? 1 : 0));
    const edges = new Set<number>();
    for (const u of units) edges.add(u.u).add(u.u + u.size);
    for (const e of edges) lines.line(a, U_BASE + e * U, g0, a, U_BASE + e * U, g1, 3, n);
    const width = g1 - g0;
    const ax = a - side * 0.006;
    for (const u of units) {
      const y0 = U_BASE + u.u * U;
      const y1 = y0 + u.size * U;
      const ym = (y0 + y1) / 2;
      switch (u.type) {
        case 'switch':
          for (let i = 0; i < 16; i++) leds.led(ax, ym, g0 + 0.12 + (i / 15) * (width - 0.14), 2, n);
          break;
        case 'server':
          leds.led(ax, ym, g0 + 0.02, 0, n);
          leds.led(ax, ym, g0 + 0.04, 0, n);
          if (u.size === 2) lines.line(a, ym, g0 + 0.16, a, ym, g1 - 0.02, 3, n);
          break;
        case 'gpu': {
          const fan = y1 - (y1 - y0) * 0.28;
          lines.line(a, fan, g0, a, fan, g1, 3, n);
          for (let i = 0; i < 8; i++) {
            const d = g0 + 0.05 + ((i + 0.5) / 8) * (width - 0.05);
            lines.line(a, y0 + 0.02, d, a, fan - 0.015, d, 3, n);
            leds.led(ax, fan - 0.03, d + 0.012, 1, n);
          }
          leds.led(ax, (fan + y1) / 2, g0 + 0.02, 0, n);
          break;
        }
        case 'storage':
          for (let i = 1; i < 7; i++) {
            const d = g0 + (i / 7) * width;
            lines.line(a, y0 + 0.008, d, a, y1 - 0.008, d, 3, n);
          }
          for (let i = 0; i < 7; i++) leds.led(ax, y1 - 0.014, g0 + ((i + 0.5) / 7) * width, 0, n);
          break;
        case 'jbod':
          for (let i = 1; i < 4; i++) lines.line(a, y0 + (i / 4) * (y1 - y0), g0, a, y0 + (i / 4) * (y1 - y0), g1, 3, n);
          for (let i = 0; i < 4; i++) leds.led(ax, y0 + ((i + 0.5) / 4) * (y1 - y0), g1 - 0.02, 0, n);
      }
    }
  });

  return { wires: lines.geometry(), leds: leds.geometry() };
}

/** Suspended dust along the aisle, plus air rising from every perforated tile. */
function buildDust(hall: Hall) {
  const pos: number[] = [];
  const vel: number[] = [];
  const seed: number[] = [];
  const type: number[] = [];
  const life: number[] = [];
  for (let i = 0; i < 900; i++) {
    pos.push((hash(i, 1, 9) - 0.5) * 3.4, 0.1 + hash(i, 2, 9) * 3.1, -hash(i, 3, 9) * 26);
    vel.push(0, 0, 0);
    seed.push(hash(i, 4, 9));
    type.push(0);
    life.push(1);
  }
  // A thinner layer over the racks, up to the cove lights
  for (let i = 0; i < 320; i++) {
    pos.push((hash(i, 1, 19) - 0.5) * 9.4, 2.5 + hash(i, 2, 19) * 1.9, -hash(i, 3, 19) * 26);
    vel.push(0, 0, 0);
    seed.push(hash(i, 4, 19));
    type.push(0);
    life.push(1);
  }
  let k = 0;
  for (const side of [1, -1]) {
    const inner = side * VENT_X;
    const outer = side * AISLE_X;
    for (let d = 0; d < hall.length; d += TILE) {
      if (!hall.inRack(d + TILE / 2)) continue;
      for (let j = 0; j < 4; j++, k++) {
        const x = inner + (outer - inner) * hash(k, 1, 5);
        pos.push(x, 0.05 + hash(k, 2, 5) * 0.2, z(d + hash(k, 3, 5) * TILE));
        vel.push(side * (0.02 + hash(k, 4, 5) * 0.03), 0.38 + hash(k, 5, 5) * 0.3, 0);
        seed.push(hash(k, 6, 5));
        type.push(1);
        life.push(3.2 + hash(k, 7, 5) * 2);
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('aVel', new Float32BufferAttribute(vel, 3));
  g.setAttribute('aSeed', new Float32BufferAttribute(seed, 1));
  g.setAttribute('aType', new Float32BufferAttribute(type, 1));
  g.setAttribute('aLife', new Float32BufferAttribute(life, 1));
  return g;
}

// ---------- Traffic ----------

const TRAIL = 0.9;
const TRAIL_STEPS = 7;
const MAX_PACKETS = 40;

type Packet = {
  pts: Route;
  cum: number[];
  length: number;
  s: number;
  speed: number;
  rack: number;
  kind: 'data' | 'power';
  hot: boolean;
  arrived: boolean;
};

const packet = (pts: Route, rack: number, kind: Packet['kind'], speed: number, hot: boolean): Packet => {
  const cum = [0];
  for (let i = 3; i < pts.length; i += 3) {
    cum.push(cum[cum.length - 1] + Math.hypot(pts[i] - pts[i - 3], pts[i + 1] - pts[i - 2], pts[i + 2] - pts[i - 1]));
  }
  return { pts, cum, length: cum[cum.length - 1], s: 0, speed, rack, kind, hot, arrived: false };
};

const along = (p: Packet, s: number, out: Vector3) => {
  const { pts, cum } = p;
  const t = clamp(s, 0, p.length);
  let i = 1;
  while (i < cum.length - 1 && cum[i] < t) i++;
  const f = (t - cum[i - 1]) / (cum[i] - cum[i - 1] || 1);
  const j = (i - 1) * 3;
  out.set(pts[j] + (pts[j + 3] - pts[j]) * f, pts[j + 1] + (pts[j + 4] - pts[j + 1]) * f, pts[j + 2] + (pts[j + 5] - pts[j + 2]) * f);
};

class Traffic {
  packets: Packet[] = [];
  private nextAmbient = 0;
  private nextPower = 0;
  private nextHot = 0;
  private hotRack = -1;

  constructor(
    private hall: Hall,
    private pulseAt: Float32Array,
    private surgeAt: Float32Array,
  ) {}

  clear() {
    this.packets.length = 0;
  }

  setHot(rack: number) {
    if (rack !== this.hotRack) {
      this.hotRack = rack;
      this.nextHot = 0;
    }
  }

  update(dt: number, time: number, camD: number) {
    const { packets } = this;
    for (let i = packets.length - 1; i >= 0; i--) {
      const p = packets[i];
      p.s += p.speed * dt;
      if (!p.arrived && p.s >= p.length) {
        p.arrived = true;
        (p.kind === 'power' ? this.surgeAt : this.pulseAt)[p.rack] = time;
      }
      if (p.s >= p.length + TRAIL) packets.splice(i, 1);
    }
    if (packets.length >= MAX_PACKETS) return;
    if (this.hotRack >= 0 && time >= this.nextHot) {
      packets.push(packet(dataRoute(this.hall, this.hotRack, camD - 1.5), this.hotRack, 'data', 10, true));
      this.nextHot = time + 0.85;
    }
    if (time >= this.nextAmbient) {
      this.nextAmbient = time + 0.25 + Math.random() * 0.55;
      const r = this.pickAhead(camD, 1.5, 18);
      if (r >= 0) packets.push(packet(dataRoute(this.hall, r, camD - 1.5), r, 'data', 6 + Math.random() * 3, false));
    }
    if (time >= this.nextPower) {
      this.nextPower = time + 0.3 + Math.random() * 0.5;
      const r = this.pickAhead(camD, 3, 14);
      if (r >= 0) packets.push(packet(powerRoute(this.hall, r, Math.random() < 0.6), r, 'power', 2.6 + Math.random(), false));
    }
  }

  private pickAhead(camD: number, near: number, far: number) {
    const ahead: number[] = [];
    this.hall.racks.forEach((r, i) => {
      const c = rackCenter(r.slot);
      if (c > camD + near && c < camD + far) ahead.push(i);
    });
    return ahead.length ? ahead[Math.floor(Math.random() * ahead.length)] : -1;
  }
}

// ---------- Scene ----------

type Beam = {
  rack: number;
  apex: Vector3;
  dir: Vector3;
  length: number;
  target: Vector3;
  mesh: Mesh<BoxGeometry, ShaderMaterial>;
  dust: Points<BufferGeometry, ShaderMaterial>;
  fixture: Mesh<BoxGeometry, MeshBasicMaterial>;
  level: number;
};

type Glyph = { rack: number; points: Points<BufferGeometry, ShaderMaterial>; tag: string };

const toColor = (rgb: [number, number, number]) => new Color().setRGB(rgb[0], rgb[1], rgb[2], SRGBColorSpace);

export class DatacenterScene {
  private renderer: WebGLRenderer;
  private composer: EffectComposer;
  private bloom: UnrealBloomPass;
  private finish: ShaderPass;
  private scene = new Scene();
  private camera = new PerspectiveCamera(50, 1, 0.1, 60);
  private hall: Hall;
  private traffic: Traffic;

  // Per-rack state, mirrored into a float texture the shaders read
  private glow: Float32Array;
  private morph: Float32Array;
  private pulseAt: Float32Array;
  private surgeAt: Float32Array;
  private rackData: Float32Array;
  private rackTex: DataTexture;

  private wires: ShaderMaterial;
  private leds: ShaderMaterial;
  private dust: ShaderMaterial;
  private trails: LineSegments<BufferGeometry, ShaderMaterial>;
  private sparks: Points<BufferGeometry, ShaderMaterial>;
  private beams: Beam[] = [];
  private glyphs: Glyph[] = [];
  private spots: SpotLight[] = [];
  private hemi = new HemisphereLight();
  private rim = new DirectionalLight();
  private floor: ReturnType<typeof floorMaterial>;
  private floorMesh!: Mesh;
  private reflector: Reflector;
  private reveal = 0;
  private frameCount = 0;
  private rackBody = new MeshStandardMaterial({ roughness: 0.55, metalness: 0.35, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  private pillarBody = new MeshStandardMaterial({ roughness: 0.9, metalness: 0 });
  private wallBody = new MeshLambertMaterial();
  /** Large, matte, at the edge of the frame: not worth a second render in the floor mirror */
  private walls: Mesh[] = [];
  private wash = washMaterial();

  private labels: { el: HTMLSpanElement; text: string; size: number; width: number }[] = [];
  private fontFamily: string;

  // Camera and interaction
  private camD = 0;
  private yaw = 0;
  private pitch = PITCH_REST;
  private roll = 0;
  private sway = 0;
  private focal = 600;
  private focusDistance = 2;
  private restDistance = 3;
  private focus = 0;
  private time = 0;
  private hovered = -1;
  private pointer = { x: 0, y: 0, tx: 0, ty: 0, vx: 0 };
  private items: HTMLElement[];
  private column: HTMLElement | null;
  private width = 0;
  private height = 0;
  private dpr = 1;
  private maxDpr = 1.5;
  private slowFrames = 0;
  /** 0 everything · 1 no reflections · 2 no bloom · 3+ lower resolution */
  private quality = 0;
  private look!: Look;

  private raf = 0;
  private last = 0;
  private visible = true;
  private ready = false;
  private disposed = false;
  private stillQueued = false;
  private motion = matchMedia('(prefers-reduced-motion: reduce)');
  private canHover = matchMedia('(hover: hover)');
  private resizeObserver = new ResizeObserver(() => this.resize());
  private visibilityObserver: IntersectionObserver;
  private themeObserver = new MutationObserver(() => {
    this.applyPalette(readPalette());
    this.queueStill();
  });
  private cleanups: (() => void)[] = [];
  private tmp = new Vector3();
  private tmp2 = new Vector3();

  constructor(
    private canvas: HTMLCanvasElement,
    private overlay: HTMLElement,
    posts: Post[],
  ) {
    this.renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.toneMapping = NoToneMapping;
    this.renderer.outputColorSpace = SRGBColorSpace;

    this.hall = new Hall(posts);
    const n = this.hall.racks.length;
    this.glow = new Float32Array(n);
    this.morph = new Float32Array(n);
    this.pulseAt = new Float32Array(n).fill(-10);
    this.surgeAt = new Float32Array(n).fill(-10);
    this.rackData = new Float32Array(n * 4);
    this.rackTex = new DataTexture(this.rackData, n, 1, RGBAFormat, FloatType);
    this.rackTex.minFilter = this.rackTex.magFilter = NearestFilter;
    this.rackTex.needsUpdate = true;
    this.traffic = new Traffic(this.hall, this.pulseAt, this.surgeAt);

    this.fontFamily = getComputedStyle(canvas).fontFamily;
    this.camera.rotation.order = 'YXZ';
    this.scene.fog = new Fog(0x000000, 2.5, 21);

    // Post-processing: render, bloom, to sRGB, then grain, fringe and vignette
    const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(this.renderer, target);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new Vector2(256, 256), 0.85, 0.55, 0.82);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.finish = new ShaderPass(FinishShader);
    this.composer.addPass(this.finish);

    // Lighting: a dim sky, a cold rim from the far end of the aisle, and a few spots
    // that follow whichever racks are lit
    this.scene.add(this.hemi);
    this.rim.position.set(0.6, 3, -40);
    this.rim.target.position.set(0, 0, 0);
    this.scene.add(this.rim, this.rim.target);
    for (let i = 0; i < SPOTS; i++) {
      const spot = new SpotLight(0xffffff, 0, 0, 0.55, 1, 2);
      this.scene.add(spot, spot.target);
      this.spots.push(spot);
    }

    // Geometry
    const { wires, leds } = buildHall(this.hall);
    this.wires = wireMaterial(this.rackTex);
    const wireLines = new LineSegments(wires, this.wires);
    wireLines.frustumCulled = false;
    this.leds = ledMaterial(this.rackTex);
    const ledPoints = new Points(leds, this.leds);
    ledPoints.frustumCulled = false;
    this.dust = dustMaterial();
    const dust = new Points(buildDust(this.hall), this.dust);
    dust.frustumCulled = false;

    const length = this.hall.length + 4 - HALL_START;
    this.floor = floorMaterial(this.hall.length);
    const floor = new Mesh(new PlaneGeometry(FLOOR_HALF * 2, length), this.floor.material);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0, z(HALL_START + length / 2));
    this.floorMesh = floor;

    // The glossy part of the floor: a mirror rendered at a third of the resolution, added on top
    this.reflector = new Reflector(new PlaneGeometry(FLOOR_HALF * 2, length), {
      shader: ReflectionShader,
      textureWidth: 256,
      textureHeight: 256,
      clipBias: 0.003,
      multisample: 0,
    });
    this.reflector.rotation.x = -Math.PI / 2;
    this.reflector.position.set(0, 0.002, z(HALL_START + length / 2));
    const mirror = this.reflector.material as ShaderMaterial;
    mirror.transparent = true;
    mirror.depthWrite = false;
    mirror.blending = AdditiveBlending;
    this.reflector.renderOrder = 1;
    // Neither the floor itself nor the raymarched beams (set up for the real camera) belong in the mirror
    const reflect = this.reflector.onBeforeRender.bind(this.reflector);
    const skipInMirror = () => [floor, ...this.walls, ...this.beams.map((b) => b.mesh)];
    this.reflector.onBeforeRender = (...args) => {
      for (const o of skipInMirror()) o.visible = false;
      reflect(...args);
      for (const o of skipInMirror()) o.visible = true;
    };

    const bodies = new InstancedMesh(new BoxGeometry(RACK_D, RACK_H, RACK_W), this.rackBody, n);
    const place = new Object3D();
    this.hall.racks.forEach((r, i) => {
      place.position.set(r.side * (AISLE_X + RACK_D / 2), RACK_H / 2, z(rackCenter(r.slot)));
      place.updateMatrix();
      bodies.setMatrixAt(i, place.matrix);
    });
    const pillarsAt: number[] = [];
    for (let d = 2; d < this.hall.length + 4; d += 6) pillarsAt.push(d);
    const pillars = new InstancedMesh(new BoxGeometry(0.4, 4.6, 0.5), this.pillarBody, pillarsAt.length * 2);
    pillarsAt.forEach((d, i) => {
      for (const [k, side] of [1, -1].entries()) {
        place.position.set(side * 4.9, 2.3, z(d + 0.25));
        place.updateMatrix();
        pillars.setMatrixAt(i * 2 + k, place.matrix);
      }
    });

    // Walls behind the columns, so the hall reads as a room, lit softly around each column's strip
    const washGeometry = new PlaneGeometry(2.6, 4.6);
    for (const side of [1, -1]) {
      const wall = new Mesh(new PlaneGeometry(length, WALL_H), this.wallBody);
      wall.rotation.y = -side * (Math.PI / 2);
      wall.position.set(side * WALL_X, WALL_H / 2, z(HALL_START + length / 2));
      this.scene.add(wall);
      this.walls.push(wall);
      for (const d of pillarsAt) {
        const wash = new Mesh(washGeometry, this.wash);
        wash.rotation.y = -side * (Math.PI / 2);
        wash.position.set(side * (WALL_X - 0.01), 2.3, z(d + 0.25));
        wash.renderOrder = 1;
        this.scene.add(wash);
        this.walls.push(wash);
      }
    }

    this.scene.add(floor, this.reflector, bodies, pillars, wireLines, ledPoints, dust);

    // A luminaire and a shaft of light over every post's rack, aimed at the foot of its door
    this.hall.postRack.forEach((rack, i) => {
      const { side, slot } = this.hall.racks[rack];
      const c = rackCenter(slot);
      const apex = new Vector3(side * 1.02, 3.22, z(c));
      const target = new Vector3(side * 1.74, 0, z(c));
      const dir = target.clone().sub(apex);
      const length = dir.length();
      dir.normalize();
      const orient = new Quaternion().setFromUnitVectors(new Vector3(0, -1, 0), dir);

      const box = new BoxGeometry(BEAM_R1 * 2, length, BEAM_R1 * 2);
      box.translate(0, -length / 2, 0);
      const material = beamMaterial();
      material.uniforms.uLength.value = length;
      material.uniforms.uR0.value = BEAM_R0;
      material.uniforms.uR1.value = BEAM_R1;
      const mesh = new Mesh(box, material);
      mesh.position.copy(apex);
      mesh.quaternion.copy(orient);
      mesh.renderOrder = 2;
      mesh.frustumCulled = false;

      // Motes falling through the shaft, placed in its own cylindrical coordinates
      const cyl = new Float32Array(BEAM_DUST * 3);
      const seeds = new Float32Array(BEAM_DUST);
      for (let k = 0; k < BEAM_DUST; k++) {
        cyl[k * 3] = hash(i, k, 31);
        cyl[k * 3 + 1] = hash(i, k, 32) * Math.PI * 2;
        cyl[k * 3 + 2] = Math.sqrt(hash(i, k, 33));
        seeds[k] = hash(i, k, 34);
      }
      const dustGeometry = new BufferGeometry();
      dustGeometry.setAttribute('position', new BufferAttribute(new Float32Array(BEAM_DUST * 3), 3));
      dustGeometry.setAttribute('aCyl', new BufferAttribute(cyl, 3));
      dustGeometry.setAttribute('aSeed', new BufferAttribute(seeds, 1));
      const dustMat = beamDustMaterial();
      const u = dustMat.uniforms;
      u.uApex.value.copy(apex);
      u.uAxis.value.copy(dir);
      u.uSide.value.set(1, 0, 0).applyQuaternion(orient);
      u.uFront.value.set(0, 0, 1).applyQuaternion(orient);
      u.uLength.value = length;
      u.uR0.value = BEAM_R0;
      u.uR1.value = BEAM_R1;
      const beamDust = new Points(dustGeometry, dustMat);
      beamDust.frustumCulled = false;
      beamDust.renderOrder = 3;

      const fixture = new Mesh(new BoxGeometry(0.16, 0.035, 0.5), new MeshBasicMaterial());
      fixture.position.copy(apex).add(new Vector3(0, 0.02, 0));
      this.scene.add(mesh, beamDust, fixture);
      this.beams.push({ rack, apex, dir, length, target, mesh, dust: beamDust, fixture, level: 0 });
    });

    // Packets: trails as line segments, heads as glowing points
    const trailGeometry = new BufferGeometry();
    trailGeometry.setAttribute('position', new BufferAttribute(new Float32Array(MAX_PACKETS * TRAIL_STEPS * 6), 3));
    trailGeometry.setAttribute('aAlpha', new BufferAttribute(new Float32Array(MAX_PACKETS * TRAIL_STEPS * 2), 1));
    this.trails = new LineSegments(trailGeometry, trailMaterial());
    this.trails.frustumCulled = false;
    this.trails.renderOrder = 3;
    const sparkGeometry = new BufferGeometry();
    sparkGeometry.setAttribute('position', new BufferAttribute(new Float32Array(MAX_PACKETS * 3), 3));
    sparkGeometry.setAttribute('aAlpha', new BufferAttribute(new Float32Array(MAX_PACKETS), 1));
    this.sparks = new Points(sparkGeometry, sparkMaterial());
    this.sparks.frustumCulled = false;
    this.sparks.renderOrder = 3;
    this.scene.add(this.trails, this.sparks);

    this.buildGlyphs(posts);
    this.buildLabels(posts);

    // Interaction: the list drives the camera
    this.items = [...document.querySelectorAll<HTMLElement>('[data-dc-post]')];
    this.column = document.querySelector<HTMLElement>('[data-dc-column]');
    for (const el of this.items) {
      const i = Number(el.dataset.dcPost);
      const enter = () => this.setHovered(i);
      const leave = () => this.hovered === i && this.setHovered(-1);
      el.addEventListener('pointerenter', enter);
      el.addEventListener('pointerleave', leave);
      el.addEventListener('focus', enter);
      el.addEventListener('blur', leave);
      this.cleanups.push(() => {
        el.removeEventListener('pointerenter', enter);
        el.removeEventListener('pointerleave', leave);
        el.removeEventListener('focus', enter);
        el.removeEventListener('blur', leave);
      });
    }
    this.visibilityObserver = new IntersectionObserver(([entry]) => {
      this.visible = entry.isIntersecting;
      this.schedule();
    });
    this.resizeObserver.observe(canvas);
    this.visibilityObserver.observe(canvas);
    this.themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    this.motion.addEventListener('change', this.onMotion);
    window.addEventListener('pointermove', this.onPointerMove, { passive: true });
    window.addEventListener('scroll', this.onScroll, { passive: true });
    document.addEventListener('visibilitychange', this.onPageVisibility);
    canvas.addEventListener('webglcontextlost', this.onContextLost);

    this.applyPalette(readPalette());
    this.resize();
    this.camD = this.cameraD(this.readingIndex(), this.restDistance);
  }

  /**
   * Compile every shader first (in parallel where the browser supports it) so the first
   * frames don't stall the page, then start rendering and fade the hall in.
   */
  async start() {
    try {
      await this.renderer.compileAsync(this.scene, this.camera);
    } catch {
      // Compiles on the first frame instead
    }
    if (this.disposed) return;
    this.ready = true;
    this.step(this.motion.matches ? Infinity : 0);
    this.schedule();
    requestAnimationFrame(() => {
      this.canvas.style.opacity = '1';
      this.overlay.style.opacity = '1';
    });
  }

  destroy() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.resizeObserver.disconnect();
    this.visibilityObserver.disconnect();
    this.themeObserver.disconnect();
    this.motion.removeEventListener('change', this.onMotion);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('scroll', this.onScroll);
    document.removeEventListener('visibilitychange', this.onPageVisibility);
    this.canvas.removeEventListener('webglcontextlost', this.onContextLost);
    this.cleanups.forEach((f) => f());
    this.scene.traverse((o) => {
      const mesh = o as Mesh;
      mesh.geometry?.dispose();
      const m = mesh.material;
      if (Array.isArray(m)) m.forEach((x) => x.dispose());
      else m?.dispose();
    });
    this.rackTex.dispose();
    this.reflector.dispose();
    this.composer.dispose();
    this.renderer.dispose();
    this.overlay.replaceChildren();
  }

  // ---------- Build helpers ----------

  private buildGlyphs(posts: Post[]) {
    posts.forEach((post, i) => {
      const rack = this.hall.postRack[i];
      const { side, slot } = this.hall.racks[rack];
      const l0 = rackStart(slot);
      // At rest the points sit on the rack door, like light through its perforations.
      // They are stored top to bottom: point k of the door flies to point k of the glyph,
      // also sorted top to bottom, so each point keeps its height rank and the morph flows.
      const heights = Array.from({ length: GLYPH_POINTS }, (_, k) => 0.12 + hash(i, k, 21) * (RACK_H - 0.24)).sort((a, b) => b - a);
      const from = new Float32Array(GLYPH_POINTS * 3);
      const seeds = new Float32Array(GLYPH_POINTS);
      const order = new Float32Array(GLYPH_POINTS);
      for (let k = 0; k < GLYPH_POINTS; k++) {
        from[k * 3] = frontX(side) - side * 0.012;
        from[k * 3 + 1] = heights[k];
        from[k * 3 + 2] = z(l0 + 0.04 + hash(i, k, 22) * (RACK_W - 0.08));
        seeds[k] = hash(i, k, 23);
        order[k] = 1 - k / (GLYPH_POINTS - 1);
      }
      const geometry = new BufferGeometry();
      geometry.setAttribute('position', new BufferAttribute(from, 3));
      geometry.setAttribute('aTo', new BufferAttribute(from.slice(), 3));
      geometry.setAttribute('aSeed', new BufferAttribute(seeds, 1));
      geometry.setAttribute('aOrder', new BufferAttribute(order, 1));
      const material = glyphMaterial();
      material.uniforms.uAisle.value.set(-side, 0, 0);
      const points = new Points(geometry, material);
      points.frustumCulled = false;
      points.renderOrder = 4;
      this.scene.add(points);
      this.glyphs.push({ rack, points, tag: post.tag || post.name });
    });
    // The tag needs the mono font; sample once it's there (or with the fallback after a while)
    const build = () => {
      if (this.disposed) return;
      this.glyphs.forEach((g, i) => this.placeGlyph(g, glyphPoints(g.tag, GLYPH_POINTS, this.fontFamily, i + 1)));
      this.queueStill();
    };
    const font = `700 32px ${this.fontFamily}`;
    Promise.race([document.fonts?.load(font) ?? Promise.resolve(), new Promise((r) => setTimeout(r, 1500))]).then(build, build);
  }

  /**
   * The tag floats over the front edge of its rack, turned toward the camera so it reads
   * from the focus position, and small enough to stay in the margin beside the column.
   */
  private placeGlyph(g: Glyph, cloud: Float32Array) {
    const { side, slot } = this.hall.racks[g.rack];
    const center = new Vector3(side * 1.74, 2.8, z(rackCenter(slot)));
    const normal = new Vector3(-side * 0.8, -0.15, 1).normalize();
    const up = new Vector3(0, 1, 0);
    const right = new Vector3().crossVectors(up, normal).normalize();
    up.crossVectors(normal, right).normalize();
    const size = 0.74;
    const world: [number, number, number][] = [];
    for (let k = 0; k < GLYPH_POINTS; k++) {
      const x = cloud[k * 3] * size;
      const y = cloud[k * 3 + 1] * size;
      const d = cloud[k * 3 + 2];
      world.push([
        center.x + right.x * x + up.x * y + normal.x * d,
        center.y + right.y * x + up.y * y + normal.y * d,
        center.z + right.z * x + up.z * y + normal.z * d,
      ]);
    }
    world.sort((a, b) => b[1] - a[1]);
    const to = g.points.geometry.getAttribute('aTo') as BufferAttribute;
    world.forEach(([x, y, w], k) => to.setXYZ(k, x, y, w));
    to.needsUpdate = true;
  }

  private buildLabels(posts: Post[]) {
    this.overlay.replaceChildren();
    this.labels = posts.map(() => {
      const el = document.createElement('span');
      el.className = 'absolute top-0 left-0 whitespace-nowrap font-mono text-accent will-change-transform';
      el.style.opacity = '0';
      this.overlay.append(el);
      return { el, text: '', size: 0, width: 0 };
    });
  }

  // ---------- Theme ----------

  private applyPalette(p: Palette) {
    const look: Look = {
      dark: p.dark,
      accent: toColor(p.accent),
      ok: toColor(p.ok),
      ink: toColor(p.ink),
      bg: toColor(p.bg),
    };
    this.look = look;
    const { dark, bg, ink, accent } = look;
    this.renderer.setClearColor(bg, 1);
    (this.scene.fog as Fog).color.copy(bg);

    // Dark: brushed metal in a dark room. Light: matte white racks in an evenly lit room,
    // close to the page so the accent wiring carries the drawing
    this.rackBody.color.copy(bg).lerp(ink, dark ? 0.06 : 0.035);
    this.rackBody.metalness = dark ? 0.35 : 0;
    this.rackBody.roughness = dark ? 0.55 : 0.9;
    this.pillarBody.color.copy(bg).lerp(ink, dark ? 0.035 : 0.02);
    this.wallBody.color.copy(bg).lerp(ink, dark ? 0.018 : 0.012);
    this.floor.material.color.copy(bg).lerp(ink, dark ? 0.03 : 0);
    this.floor.material.metalness = dark ? 0.1 : 0;
    this.floor.uniforms.uLine.value.copy(dark ? accent : ink);
    this.floor.uniforms.uLineA.value = dark ? 0.16 : 0.07;
    this.floor.uniforms.uHoleA.value = dark ? 0.28 : 0.12;
    this.floor.uniforms.uDarken.value = dark ? 0 : 1;

    const white = new Color(1, 1, 1);
    this.hemi.color.copy(dark ? accent : white).lerp(white, dark ? 0.3 : 0);
    this.hemi.groundColor.copy(dark ? new Color(0, 0, 0) : white).multiplyScalar(dark ? 1 : 0.9);
    // Physical units: a hemisphere light of intensity π returns the albedo on a face it fully lights
    this.hemi.intensity = dark ? 0.35 : Math.PI * 1.02;
    this.rim.color.copy(accent).lerp(white, 0.4);
    this.rim.intensity = dark ? 0.5 : 0.08;
    for (const s of this.spots) s.color.copy(accent).lerp(new Color(1, 1, 1), dark ? 0.55 : 0.75);

    setWireLook(this.wires, look);
    setWashLook(this.wash, look);
    setLedLook(this.leds, look);
    setDustLook(this.dust, look);
    setTrailLook(this.trails.material, look, 2.2);
    setTrailLook(this.sparks.material, look, 3.5);
    for (const b of this.beams) {
      setBeamLook(b.mesh.material, look);
      setDustLook(b.dust.material, look);
      b.dust.material.uniforms.uGain.value = dark ? 2.6 : 1;
      b.fixture.material.color.copy(dark ? accent : ink);
    }
    for (const g of this.glyphs) setGlyphLook(g.points.material, look);

    // Light only adds up on the dark floor; on paper the mirror would just grey it
    this.reflector.visible = dark && this.quality < 1;
    (this.reflector.material as ShaderMaterial).uniforms.uStrength.value = 1.3;
    this.bloom.enabled = dark && this.quality < 2;
    const finish = this.finish.uniforms;
    finish.uBg.value.setRGB(p.bg[0], p.bg[1], p.bg[2]); // display-referred: the pass runs after sRGB encoding
    finish.uGrain.value = dark ? 0.035 : 0.018;
    finish.uVignette.value = dark ? 0.6 : 0.5;
    finish.uFringe.value = dark ? 0.003 : 0.0015;
  }

  // ---------- Layout ----------

  private resize() {
    const box = this.canvas.getBoundingClientRect();
    if (box.width < 1 || box.height < 1) return;
    const w = box.width;
    const h = box.height;
    this.width = w;
    this.height = h;
    // Phones mostly see the hall through the text column: no need for a sharp render there
    this.maxDpr = Math.min(window.devicePixelRatio || 1, w < 768 ? 1 : 1.5, Math.sqrt(2.6e6 / (w * h)));
    this.dpr = Math.max(0.6, this.maxDpr);
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(this.dpr);
    this.composer.setSize(w, h);

    // Lens: focal length in CSS pixels, horizon at 31% from the top
    const f = Math.min(h * 0.7, w * 1.1);
    const oy = h * 0.31;
    const fullH = 2 * (h - oy);
    this.focal = f;
    this.camera.fov = (2 * Math.atan(fullH / 2 / f)) / DEG;
    this.camera.aspect = w / fullH;
    this.camera.setViewOffset(w, fullH, 0, fullH / 2 - oy, w, h);
    this.camera.updateProjectionMatrix();

    // Stand back far enough for the lit rack to frame the column
    const col = this.column?.getBoundingClientRect();
    const half = col && col.width ? col.width / 2 : w / 2;
    const margin = w / 2 - half;
    const wide = w >= 1024 && margin > 140;
    this.focusDistance = (f * AISLE_X) / (wide ? half + margin * 0.5 : w * 0.36);
    this.restDistance = (f * AISLE_X) / (wide ? half + margin * 0.08 : w * 0.26);

    for (const m of this.pointMaterials()) {
      m.uniforms.uScale.value = f;
      m.uniforms.uDpr.value = this.dpr;
    }
    this.sizeReflection();
    this.queueStill();
  }

  private pointMaterials() {
    return [
      this.leds,
      this.dust,
      this.sparks.material,
      ...this.glyphs.map((g) => g.points.material),
      ...this.beams.map((b) => b.dust.material),
    ];
  }

  private sizeReflection() {
    const w = Math.max(64, Math.round(this.width * this.dpr * REFLECTION_SCALE));
    const h = Math.max(64, Math.round(this.height * this.dpr * REFLECTION_SCALE));
    this.reflector.getRenderTarget().setSize(w, h);
    (this.reflector.material as ShaderMaterial).uniforms.uTexel.value.set(1 / w, 1 / h);
  }

  private readingIndex() {
    const { items } = this;
    if (!items.length) return 0;
    const line = window.innerHeight * READ_LINE;
    const boxes = items.map((el) => {
      const r = el.getBoundingClientRect();
      return { c: r.top + r.height / 2, h: r.height || 1 };
    });
    const first = boxes[0];
    const last = boxes[boxes.length - 1];
    if (line <= first.c) return Math.max(-1.5, (line - first.c) / first.h);
    if (line >= last.c) return Math.min(items.length - 0.5, items.length - 1 + (line - last.c) / last.h);
    for (let i = 0; i < boxes.length - 1; i++) {
      if (line <= boxes[i + 1].c) return i + (line - boxes[i].c) / (boxes[i + 1].c - boxes[i].c);
    }
    return items.length - 1;
  }

  /** Posts take every other slot, so post i stands at slot 2i. */
  private cameraD(index: number, distance: number) {
    return rackCenter(index * 2) - distance;
  }

  // ---------- Loop ----------

  private setHovered(i: number) {
    this.hovered = i;
    this.traffic.setHot(i >= 0 && !this.motion.matches ? this.hall.postRack[i] : -1);
    this.queueStill();
  }

  private schedule() {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    if (this.disposed || !this.ready || !this.visible || document.hidden || this.motion.matches) return;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  private frame = (now: number) => {
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.time += dt;
    this.adapt(dt);
    this.step(dt);
    this.raf = requestAnimationFrame(this.frame);
  };

  /** On machines that can't hold ~40 fps: drop the reflections, then the bloom, then resolution. */
  private adapt(dt: number) {
    this.slowFrames = dt > 1 / 40 ? this.slowFrames + 1 : Math.max(0, this.slowFrames - 0.5);
    if (this.slowFrames < 45) return;
    this.slowFrames = 0;
    this.quality++;
    if (this.quality === 1) this.reflector.visible = false;
    else if (this.quality === 2) this.bloom.enabled = false;
    else if (this.dpr > 0.65) {
      this.dpr = Math.max(0.6, this.dpr * 0.8);
      this.renderer.setPixelRatio(this.dpr);
      this.composer.setPixelRatio(this.dpr);
      this.composer.setSize(this.width, this.height);
      for (const m of this.pointMaterials()) m.uniforms.uDpr.value = this.dpr;
      this.sizeReflection();
    }
  }

  private step(dt: number) {
    const still = !Number.isFinite(dt);
    const k = (rate: number) => (still ? 1 : ease(rate, dt));
    const { hall, hovered, pointer, glow, morph } = this;

    const reading = this.readingIndex();
    const goal = hovered >= 0 ? this.cameraD(hovered, this.focusDistance) : this.cameraD(reading, this.restDistance);
    this.camD += (goal - this.camD) * k(hovered >= 0 ? 2.6 : 3);
    // Pointer parallax: soft near the center, firmer toward the edges, with a slight bank
    // into fast horizontal moves
    const px = pointer.x;
    pointer.x += (pointer.tx - pointer.x) * k(2.5);
    pointer.y += (pointer.ty - pointer.y) * k(2.5);
    pointer.vx = still || dt <= 0 ? 0 : (pointer.x - px) / dt;
    const shape = (v: number) => v * (0.5 + 0.5 * v * v);
    this.yaw = shape(pointer.x) * 2.4 * DEG;
    this.pitch = PITCH_REST - shape(pointer.y) * 1.4 * DEG;
    this.roll += (Math.tanh(pointer.vx / 2) * 0.8 * DEG - this.roll) * k(4);
    this.sway = still ? 0 : Math.sin(this.time * 0.23) * 0.04;
    // The hall draws itself down the aisle on arrival
    if (!still) this.reveal = Math.min(1, this.reveal + dt / REVEAL_TIME);
    this.focus += (+(hovered >= 0) - this.focus) * k(5);

    const read = Math.round(clamp(reading, 0, hall.postRack.length - 1));
    const touch = !this.canHover.matches;
    for (let i = 0; i < glow.length; i++) {
      const post = hall.racks[i].post;
      const g = post < 0 ? 0 : hovered >= 0 ? +(post === hovered) : post === read ? 0.35 : 0;
      glow[i] += (g - glow[i]) * k(6);
      // The tag assembles on hover; touch screens have no hover, so the post being read shows it
      const m = post >= 0 && (post === hovered || (touch && hovered < 0 && post === read)) ? 1 : 0;
      morph[i] += (m - morph[i]) * k(m > morph[i] ? 1.6 : 2.4);
    }

    const cam = this.camera;
    cam.position.set(this.sway, EYE_Y, z(this.camD));
    cam.rotation.set(this.pitch, -this.yaw, -this.roll);
    cam.updateMatrixWorld();

    if (!still) this.traffic.update(dt, this.time, this.camD);
    this.frameCount++;
    this.updateRacks();
    this.updateBeams(k);
    this.updatePackets();
    this.updateGlyphs();

    const t = this.time;
    // Reduced motion (or a still frame) skips the arrival: the hall is just there
    const front = this.reveal >= 1 || this.motion.matches ? 1e4 : this.camD - 1 + 44 * this.reveal ** 2.2;
    this.wires.uniforms.uFocus.value = this.focus;
    this.wires.uniforms.uReveal.value = front;
    this.leds.uniforms.uReveal.value = front;
    this.leds.uniforms.uTime.value = t;
    this.leds.uniforms.uFocus.value = this.focus;
    this.dust.uniforms.uTime.value = t;
    this.dust.uniforms.uCamD.value = this.camD;
    this.floor.uniforms.uTime.value = t;
    this.finish.uniforms.uTime.value = t;

    this.composer.render();
    this.updateLabels();
  }

  private updateRacks() {
    const { rackData, glow, pulseAt, surgeAt, morph } = this;
    for (let i = 0; i < glow.length; i++) {
      rackData[i * 4] = glow[i];
      rackData[i * 4 + 1] = pulseAt[i];
      rackData[i * 4 + 2] = surgeAt[i];
      rackData[i * 4 + 3] = morph[i];
    }
    this.rackTex.needsUpdate = true;
  }

  private updateBeams(k: (rate: number) => number) {
    const { dark } = this.look;
    const rest = dark ? 0.1 : 0.05;
    const span = dark ? 0.75 : 0.3;
    for (const b of this.beams) {
      const target = rest + this.glow[b.rack] * span;
      b.level += (target - b.level) * k(4);
      const energy = Math.max(0, b.level - rest) / span;
      const beam = b.mesh.material.uniforms;
      beam.uIntensity.value = b.level;
      beam.uTime.value = this.time;
      beam.uFrame.value = this.frameCount;
      // The shader marches in the beam's own space
      beam.uCamLocal.value.copy(this.camera.position);
      b.mesh.worldToLocal(beam.uCamLocal.value);
      const dust = b.dust.material.uniforms;
      dust.uEnergy.value = 0.08 + energy;
      dust.uTime.value = this.time;
      if (dark) b.fixture.material.color.copy(this.look.accent).multiplyScalar(0.6 + b.level * 5);
      else b.fixture.material.color.copy(this.look.bg).lerp(this.look.ink, 0.12 + b.level * 0.4);
    }
    // Real spot lights follow the brightest beams, so the doors and the floor under them light up
    const lit = [...this.beams].sort((a, b) => b.level - a.level);
    const peak = dark ? 22 : 7;
    this.spots.forEach((spot, i) => {
      const b = lit[i];
      if (!b) {
        spot.intensity = 0;
        return;
      }
      spot.position.copy(b.apex);
      spot.target.position.copy(b.target);
      spot.target.updateMatrixWorld();
      spot.intensity = (Math.max(0, b.level - rest) / span) * peak;
    });
  }

  private updatePackets() {
    const pos = this.trails.geometry.getAttribute('position') as BufferAttribute;
    const alpha = this.trails.geometry.getAttribute('aAlpha') as BufferAttribute;
    const head = this.sparks.geometry.getAttribute('position') as BufferAttribute;
    const headAlpha = this.sparks.geometry.getAttribute('aAlpha') as BufferAttribute;
    const a = this.tmp;
    const b = this.tmp2;
    let seg = 0;
    let heads = 0;
    for (const p of this.traffic.packets) {
      const fade = p.arrived ? 1 - (p.s - p.length) / TRAIL : 1;
      const power = p.kind === 'power';
      const weight = p.hot ? 1 : power ? 0.9 : 0.75;
      for (let i = 0; i < TRAIL_STEPS; i++) {
        const s0 = p.s - (i / TRAIL_STEPS) * TRAIL;
        const s1 = p.s - ((i + 1) / TRAIL_STEPS) * TRAIL;
        if (s0 <= 0) break;
        along(p, s0, a);
        along(p, Math.max(0, s1), b);
        const v = (1 - i / TRAIL_STEPS) * fade * weight;
        pos.setXYZ(seg * 2, a.x, a.y, a.z);
        pos.setXYZ(seg * 2 + 1, b.x, b.y, b.z);
        alpha.setX(seg * 2, v);
        alpha.setX(seg * 2 + 1, v * (1 - 1 / TRAIL_STEPS));
        seg++;
      }
      if (!p.arrived) {
        along(p, p.s, a);
        head.setXYZ(heads, a.x, a.y, a.z);
        headAlpha.setX(heads, (p.hot ? 1 : 0.6) * weight);
        heads++;
      }
    }
    this.trails.geometry.setDrawRange(0, seg * 2);
    this.sparks.geometry.setDrawRange(0, heads);
    pos.needsUpdate = alpha.needsUpdate = head.needsUpdate = headAlpha.needsUpdate = true;
  }

  private updateGlyphs() {
    for (const g of this.glyphs) {
      const u = g.points.material.uniforms;
      u.uMorph.value = this.morph[g.rack];
      u.uGlow.value = this.glow[g.rack];
      u.uTime.value = this.time;
    }
  }

  private updateLabels() {
    const { hall, camera, width, height, focal } = this;
    const p = this.tmp;
    hall.postRack.forEach((rack, i) => {
      const label = this.labels[i];
      if (!label) return;
      const r = hall.racks[rack];
      const g = this.glow[rack];
      p.set(frontX(r.side), RACK_H + 0.06, z(rackStart(r.slot) + RACK_W - 0.02));
      const depth = -p.clone().applyMatrix4(camera.matrixWorldInverse).z;
      const fade = 1 - smooth(3, 7 + 15 * g, depth);
      const alpha = depth < 0.6 ? 0 : (0.5 + 0.5 * g) * fade * nearFade(depth, g) * (1 - 0.5 * this.focus * (1 - g));
      if (alpha < 0.03) {
        label.el.style.opacity = '0';
        return;
      }
      const post = hall.posts[i];
      const text = g > 0.5 && post.tag ? `${post.name} · ${post.tag}` : post.name;
      const size = Math.round(clamp((focal * 0.05) / depth, 9, 12.5) * 2) / 2;
      if (text !== label.text || size !== label.size) {
        label.el.textContent = text;
        label.el.style.fontSize = `${size}px`;
        label.el.style.fontWeight = g > 0.5 ? '600' : '500';
        label.text = text;
        label.size = size;
        label.width = label.el.offsetWidth;
      }
      p.project(camera);
      let x = ((p.x + 1) / 2) * width;
      const y = ((1 - p.y) / 2) * height;
      x = r.side === 1 ? Math.min(x, width - label.width - 8) : Math.max(x, label.width + 8) - label.width;
      label.el.style.opacity = alpha.toFixed(3);
      label.el.style.transform = `translate(${x.toFixed(1)}px, ${(y - size * 1.4).toFixed(1)}px)`;
    });
  }

  private queueStill() {
    if (this.disposed || !this.ready || this.stillQueued) return;
    if (!this.motion.matches && this.raf && this.visible) return;
    this.stillQueued = true;
    requestAnimationFrame(() => {
      this.stillQueued = false;
      if (!this.disposed) this.step(Infinity);
    });
  }

  private onMotion = () => {
    if (this.motion.matches) {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
      this.traffic.clear();
      this.queueStill();
    } else this.schedule();
  };

  private onScroll = () => {
    if (this.motion.matches) this.queueStill();
  };

  private onPageVisibility = () => this.schedule();

  private onContextLost = (e: Event) => {
    e.preventDefault();
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.disposed = true;
  };

  private onPointerMove = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') return;
    this.pointer.tx = (e.clientX / window.innerWidth - 0.5) * 2;
    this.pointer.ty = (e.clientY / window.innerHeight - 0.5) * 2;
  };
}

