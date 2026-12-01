// The stage behind the overhauled pages. One scene for the whole page: a particle sculpture
// under an LED ceiling, in a shaft of light, over a reflective floor. The section on screen
// decides what the particles form (see tracker.ts) and where the camera stands.
//
// three/webgpu: WebGPU where available, WebGL 2 otherwise, same code (TSL node materials,
// compute for the particles, render pipeline with MRT for selective bloom).

import { gsap } from 'gsap';
import * as THREE from 'three/webgpu';
import {
  Fn,
  float,
  hash,
  length,
  mix,
  pass,
  pow,
  screenCoordinate,
  screenUV,
  smoothstep,
  uniform,
  vec2,
  vec3,
  vec4,
  fog,
  color,
  rangeFogFactor,
} from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { Particles, particleSize } from './particles';
import { buildShape, type Shape } from './shapes';
import type { Step } from './timeline';
import { Tracker, type Target } from './tracker';
import { Leader } from './leader';
import { World } from './world';

const BG = 0x0c0c0d;
const DEG = Math.PI / 180;

/** Camera pose per kind of block. Pan puts the sculpture beside the text. */
type Pose = { x: number; y: number; z: number; lookY: number; fov: number; rain: number; sky: number; spin: number };

/** Brand colors the particles take for each certification mark */
const BRAND: Record<string, number> = { kubernetes: 0x3d74ea, aws: 0xff9d1a, terraform: 0x9f6fe0 };
const POSES: Record<string, Omit<Pose, 'x'>> = {
  cloud: { y: 1.7, z: 10.5, lookY: 2.25, fov: 40, rain: 0.012, sky: 0, spin: 0.05 },
  cert: { y: 1.7, z: 8.4, lookY: 1.95, fov: 38, rain: 0, sky: 0, spin: 0 },
  project: { y: 1.9, z: 9.2, lookY: 1.75, fov: 38, rain: 0, sky: 0, spin: 0.1 },
  path: { y: 2.5, z: 9.4, lookY: 1.55, fov: 38, rain: 0, sky: 0, spin: 0 },
  writing: { y: 2, z: 9.2, lookY: 1.7, fov: 38, rain: 0, sky: 0, spin: 0.06 },
  rain: { y: 1.1, z: 10, lookY: 2.4, fov: 42, rain: 0.55, sky: 1, spin: 0.02 },
};

export async function startStage(canvas: HTMLCanvasElement, labels: HTMLElement) {
  const stage = new Stage(canvas, labels);
  await stage.start();
  return stage;
}

class Stage {
  private renderer: THREE.WebGPURenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(40, 1, 0.1, 80);
  private pipeline!: THREE.RenderPipeline;
  private particles!: Particles;
  private world!: World;
  private leader!: Leader;
  private marks = new Map<string, [number, number, number]>();
  private tracker = new Tracker();
  private shapes = new Map<string, Shape>();
  private target: Target | null = null;
  private pending: Target | null = null;
  private pendingSince = 0;
  private count = 0;
  private font = '"JetBrains Mono Variable", monospace';
  private posts = document.querySelectorAll('[data-shape="writing"] li').length;
  private timeline: Step[] = JSON.parse(document.querySelector<HTMLElement>('[data-timeline]')?.dataset.timeline ?? '[]');

  // Levers the timelines move; the loop reads them every frame
  private lever: Pose = { x: 0, ...POSES.cloud };
  private spinAngle = 0;
  private pointer = { x: 0, y: 0, tx: 0, ty: 0, moved: 0 };
  private bloomStrength: { value: number } = { value: 0.85 };
  private grain = uniform(0.012);
  // Darkens the half of the frame the text sits on: -1 text on the left, 1 on the right
  private scrim = uniform(0);
  private clock = 0;
  private last = 0;
  private frameTimes: number[] = [];
  private quality = 0;
  private reduce = matchMedia('(prefers-reduced-motion: reduce)');
  private visible = true;
  private raycaster = new THREE.Raycaster();
  private plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  private hit = new THREE.Vector3();

  // ?webgl forces the WebGL 2 backend, to check the fallback
  private forceWebGL = new URLSearchParams(location.search).has('webgl');

  constructor(
    private canvas: HTMLCanvasElement,
    private labels: HTMLElement,
  ) {
    const { forceWebGL } = this;
    this.renderer = new THREE.WebGPURenderer({ canvas, antialias: false, powerPreference: 'high-performance', forceWebGL });
  }

  async start() {
    const { renderer, scene, camera } = this;
    const small = matchMedia('(max-width: 767px), (pointer: coarse)').matches;
    const countFor = (webgpu: boolean) => (small ? 16384 : webgpu ? 98304 : 65536);
    // The GPU device takes a moment to come up: build the first sculpture meanwhile (the
    // biggest piece of CPU work here), sized for the backend we expect, and again if it differs
    const ready = renderer.init();
    this.count = countFor('gpu' in navigator && !this.forceWebGL);
    this.shapeFor(this.tracker.current());
    await ready;
    const webgpu = Boolean((renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend);
    if (countFor(webgpu) !== this.count) {
      this.count = countFor(webgpu);
      this.shapes.clear();
      this.marks.clear();
    }
    this.canvas.dataset.backend = webgpu ? 'webgpu' : 'webgl2';
    this.canvas.dataset.particles = String(this.count);

    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.95;
    scene.background = new THREE.Color(BG);
    scene.fogNode = fog(color(BG), rangeFogFactor(13, 34));

    this.world = new World(small ? 900 : 2200);
    scene.add(this.world.group);

    const first = this.shapeFor(this.tracker.current());
    this.particles = new Particles(this.count, first);
    this.particles.size.value = particleSize(this.count);
    scene.add(this.particles.sprites);
    this.target = this.tracker.current();

    // Post: bloom on what runs hot (LEDs, glints, dust in the light), then grade and grain
    const scenePass = pass(scene, camera);
    const base = scenePass.getTextureNode('output');
    const bloomed = bloom(base, 0.55, 0.5, 0.9);
    this.bloomStrength = bloomed.strength;
    const frame = this.grainFrame;
    const graded = Fn(() => {
      const c = base.rgb.add(bloomed.rgb).toVar();
      // Vignette into the stage color
      const d = length(screenUV.sub(0.5).mul(vec2(1.25, 1)));
      c.mulAssign(pow(float(1).sub(smoothstep(0.3, 0.95, d)), 0.75));
      // Scrim under the text column, so the copy keeps its contrast over the scene
      const x = screenUV.x;
      const left = this.scrim.negate().max(0).mul(smoothstep(0.58, 0.04, x));
      const right = this.scrim.max(0).mul(smoothstep(0.42, 0.96, x));
      c.mulAssign(float(1).sub(left.add(right).mul(0.42)));
      // Grain, strongest in the midtones, refreshed at 24 fps
      const n = hash(screenCoordinate.x.add(screenCoordinate.y.mul(1931.7)).add(frame.mul(97.3)))
        .add(hash(screenCoordinate.y.add(screenCoordinate.x.mul(719.3)).add(frame.mul(13.1))))
        .sub(1);
      const lum = c.dot(vec3(0.2126, 0.7152, 0.0722)).min(1);
      c.addAssign(n.mul(this.grain).mul(mix(0.4, 1, lum.mul(lum.oneMinus()).mul(4))));
      return vec4(c, 1);
    })();
    this.pipeline = new THREE.RenderPipeline(renderer, graded);

    this.resize();
    new ResizeObserver(() => this.resize()).observe(this.canvas);
    new IntersectionObserver(([e]) => (this.visible = e.isIntersecting)).observe(this.canvas);
    window.addEventListener('pointermove', this.onPointer, { passive: true });
    this.reduce.addEventListener('change', () => this.render());
    window.addEventListener('scroll', () => this.reduce.matches && this.render(), { passive: true });

    await renderer.compileAsync(scene, camera);
    this.applyPose(this.target, true);
    this.leader = new Leader(this.labels);
    this.leader.set(this.target.label, this.markOf(this.target), this.target.side, 'instant');

    if (this.reduce.matches) {
      this.world.level.value = 1;
      this.world.shaft.value = 1;
      this.world.reveal.value = 1;
      this.render();
    } else {
      this.intro();
      this.last = performance.now();
      renderer.setAnimationLoop(this.loop);
    }
    this.canvas.style.opacity = '1';
  }

  private grainFrame = uniform(0);

  /** Where the leader line starts on this sculpture */
  private markOf(target: Target) {
    this.shapeFor(target);
    return this.marks.get(target.shape) ?? [0, 3, 0];
  }

  /** From the sculpture's own space to the world: its spin around the pivot, then its slide */
  private placeOnSculpture = (p: THREE.Vector3) => {
    const { spin, pivot, anchor } = this.particles;
    const c = Math.cos(spin.value);
    const s = Math.sin(spin.value);
    const qx = p.x - pivot.value.x;
    const qz = p.z - pivot.value.z;
    return p.set(
      qx * c - qz * s + pivot.value.x + anchor.value.x,
      p.y + anchor.value.y,
      qx * s + qz * c + pivot.value.z + anchor.value.z,
    );
  };

  private shapeFor(target: Target) {
    let shape = this.shapes.get(target.shape);
    if (!shape) {
      shape = buildShape(target.shape, this.count, this.font, this.posts, this.timeline);
      this.shapes.set(target.shape, shape);
      let top = 0;
      for (let i = 1; i < shape.pos.length; i += 3) top = Math.max(top, shape.pos[i]);
      this.marks.set(target.shape, shape.mark ?? [0, top + 0.18, 0]);
    }
    return shape;
  }

  /** Arrival: the ceiling comes on cell by cell, the shaft fills, particles rain into shape. */
  private intro() {
    const { world, particles } = this;
    world.level.value = 0;
    world.shaft.value = 0;
    world.reveal.value = 0;
    particles.light.value = 0.25;
    particles.stiffness.value = 0;
    particles.gravity.value = 3;
    particles.churn.value = 4;
    const tl = gsap.timeline();
    tl.to(world.level, { value: 1, duration: 2.2, ease: 'power2.in' }, 0)
      .to(world.shaft, { value: 1, duration: 2.4, ease: 'power2.out' }, 0.5)
      .to(world.reveal, { value: 1, duration: 3.4, ease: 'power2.inOut' }, 0.2)
      .to(particles.light, { value: 1, duration: 2, ease: 'power2.out' }, 0.6)
      .to(particles.gravity, { value: 0, duration: 1.6, ease: 'power2.out' }, 0.9)
      .to(particles.stiffness, { value: 40, duration: 2.2, ease: 'power3.inOut' }, 0.7)
      .to(particles.churn, { value: 2.4, duration: 2, ease: 'power2.out' }, 1.2);
    // Played faster than written: the room is up in about 2.4 s instead of 3.6 s
    tl.timeScale(1.5);
  }

  private poseFor(target: Target): Pose {
    const kind = target.shape.split(':')[0];
    const base = POSES[kind] ?? POSES.project;
    const narrow = window.innerWidth < 900;
    // Place the sculpture in the half of the frame without text, whatever the screen width
    const half = base.z * Math.tan((base.fov * DEG) / 2) * (window.innerWidth / window.innerHeight);
    const away = target.side === 'right' ? -0.44 : target.side === 'left' ? 0.44 : kind === 'cloud' ? -0.48 : 0;
    const pan = narrow ? 0 : away * half;
    if (!narrow) return { ...base, x: pan };
    // Narrow screens: the sculpture stands in the top third, wider lens, text reads below it
    const z = base.z + 2;
    const fov = base.fov + 10;
    return { ...base, x: 0, z, fov, lookY: 1.8 - 0.42 * z * Math.tan((fov * DEG) / 2) };
  }

  private applyPose(target: Target, instant = false) {
    const pose = this.poseFor(target);
    gsap.to(this.lever, { ...pose, duration: instant ? 0 : 2, ease: 'power3.inOut', overwrite: true });
    gsap.to(this.particles.rain, { value: pose.rain, duration: instant ? 0 : 1.2, overwrite: true });
    // A long sculpture (the path) slides so the part in focus comes under the light
    const [fx, , fz] = this.shapeFor(target).focus ?? [0, 0, 0];
    this.particles.pivot.value.set(fx, 0, fz);
    gsap.to(this.particles.anchor.value, { x: -fx, z: -fz, duration: instant ? 0 : 1.6, ease: 'power3.inOut', overwrite: true });
    // Text on the far side of the sculpture gets a scrim; none on narrow screens or centered blocks
    const narrow = window.innerWidth < 900;
    const scrim = narrow ? 0 : target.side === 'right' ? -1 : target.side === 'left' ? 1 : target.shape === 'cloud' ? -0.75 : 0;
    gsap.to(this.scrim, { value: scrim, duration: instant ? 0 : 1.6, ease: 'power2.inOut', overwrite: true });
    // Certification marks take their brand color
    const [kind, icon] = target.shape.split(':');
    const brand = kind === 'cert' ? BRAND[icon] : undefined;
    if (brand !== undefined) {
      const c = new THREE.Color(brand);
      gsap.to(this.particles.tint.value, { r: c.r, g: c.g, b: c.b, duration: instant ? 0 : 0.6, overwrite: true });
    }
    gsap.to(this.particles.tintAmount, { value: brand === undefined ? 0 : 1, duration: instant ? 0 : 0.9, overwrite: true });
    gsap.to(this.particles.rainFromSky, { value: pose.sky, duration: instant ? 0 : 0.6, overwrite: true });
  }

  /** Follow the section on screen; wait a beat so scrolling past a block doesn't morph to it. */
  private follow(now: number) {
    const next = this.tracker.current();
    if (next === this.target) {
      this.pending = null;
      return;
    }
    if (next !== this.pending) {
      this.pending = next;
      this.pendingSince = now;
    }
    if (now - this.pendingSince < 140) return;
    // Moving between entries of one list (certifications, steps of the path, the projects
    // page) only changes the hovered part: no room dip, and the leader glides instead of redrawing
    const family = (t: Target) => t.shape.split(':')[0];
    const within =
      this.target !== null && family(this.target) === family(next) && this.target.el.tagName === 'LI' && next.el.tagName === 'LI';
    this.target = next;
    this.pending = null;
    this.particles.setShape(this.shapeFor(next), this.clock);
    this.applyPose(next);
    if (!within) this.change();
    this.leader.set(next.label, this.markOf(next), next.side, within ? 'slide' : 'redraw');
  }

  /** Between two sculptures the room dips: LEDs drop out, the light sags, then all comes back; the floor rings. */
  private change() {
    const { world, particles } = this;
    gsap
      .timeline({ overwrite: true })
      .to(world.level, { value: 0.45, duration: 0.35, ease: 'power2.out' }, 0)
      .to(particles.light, { value: 0.75, duration: 0.35, ease: 'power2.out' }, 0)
      .to(world.level, { value: 1, duration: 1.1, ease: 'power2.inOut' }, 0.55)
      .to(particles.light, { value: 1, duration: 1.1, ease: 'power2.inOut' }, 0.55)
      .call(() => (world.ripple.value = this.clock), undefined, 1.1);
  }

  private onPointer = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') return;
    this.pointer.tx = (e.clientX / window.innerWidth) * 2 - 1;
    this.pointer.ty = (e.clientY / window.innerHeight) * 2 - 1;
    this.pointer.moved = 1;
  };

  private resize() {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (!w || !h) return;
    const cap = [1.5, 1.25, 1, 0.85, 0.7][Math.min(this.quality, 4)];
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, cap));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    // The framing depends on the aspect: place the sculpture again
    if (this.target && this.particles) this.applyPose(this.target);
    if (this.reduce.matches) this.render();
  }

  private loop = () => {
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    if (!this.visible || document.hidden) return;
    this.clock += dt;
    this.govern(dt);
    this.follow(now);
    this.step(dt);
    this.pipeline.render();
    this.leader.update(this.camera, this.canvas.clientWidth, this.canvas.clientHeight, this.placeOnSculpture);
  };

  /** Hold ~45 fps: lower resolution first, then the mirror, then the bloom. */
  private govern(dt: number) {
    const t = this.frameTimes;
    t.push(dt);
    if (t.length < 120) return;
    const sorted = [...t].sort((a, b) => a - b);
    const p90 = sorted[Math.floor(sorted.length * 0.9)];
    t.length = 0;
    if (p90 < 1 / 42 || this.quality >= 5) return;
    this.quality++;
    if (this.quality === 3) this.world.setReflections(false);
    if (this.quality === 4) this.bloomStrength.value = 0;
    this.resize();
  }

  private step(dt: number) {
    const { camera, lever, particles, world, pointer } = this;
    // Pointer: eased, so the camera only drifts
    pointer.x += (pointer.tx - pointer.x) * (1 - Math.exp(-2.5 * dt));
    pointer.y += (pointer.ty - pointer.y) * (1 - Math.exp(-2.5 * dt));
    pointer.moved *= Math.exp(-1.5 * dt);
    const shape = (v: number) => v * (0.5 + 0.5 * v * v);

    // Camera: level, with a vertical lens shift to frame the lever height (verticals stay
    // vertical, like an architecture shot), swung around a pivot by the pointer
    const yaw = shape(pointer.x) * 1.2 * DEG;
    const pitch = shape(pointer.y) * 0.7 * DEG;
    const look = new THREE.Vector3(lever.x, lever.y, 0);
    const offset = new THREE.Vector3(0, 0, lever.z);
    offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), -yaw);
    offset.applyAxisAngle(new THREE.Vector3(1, 0, 0), pitch);
    camera.position.copy(look).add(offset);
    camera.lookAt(look);
    const shift = (lever.lookY - lever.y) / (lever.z * Math.tan((lever.fov * DEG) / 2));
    const w = this.canvas.clientWidth || 1;
    const h = this.canvas.clientHeight || 1;
    camera.fov = lever.fov;
    camera.setViewOffset(w, h, 0, (-shift * h) / 2, w, h);

    // Particles: round shapes turn; flat ones (marks, slabs, sheets) only sway, so they stay legible
    const id = this.target?.shape ?? 'cloud';
    const turns = id === 'cloud' || id === 'rain' || id === 'project:portfolio';
    if (turns) this.spinAngle += (id === 'project:portfolio' ? 0.14 : lever.spin) * dt;
    else {
      const wrapped = Math.atan2(Math.sin(this.spinAngle), Math.cos(this.spinAngle));
      this.spinAngle = wrapped * Math.exp(-1.2 * dt);
    }
    const sway = turns ? 0 : Math.sin(this.clock * 0.32) * (id.startsWith('cert') ? 0.28 : id.startsWith('path') ? 0.22 : 0.42);
    particles.spin.value = this.spinAngle + sway;
    this.raycaster.setFromCamera(new THREE.Vector2(pointer.tx, -pointer.ty), camera);
    if (this.raycaster.ray.intersectPlane(this.plane, this.hit)) particles.pointer.value.copy(this.hit);
    particles.push.value = 2.2 * pointer.moved;
    particles.clock.value = this.clock;
    particles.dt.value = Math.min(dt, 1 / 30);
    world.clock.value = this.clock;
    world.frame.value += 1;
    this.grainFrame.value = Math.floor(this.clock * 24);

    this.renderer.compute(particles.update);
  }

  /** Reduced motion: no loop; settle the particles on their shape and draw once. */
  private render() {
    if (!this.reduce.matches || !this.pipeline) return;
    const next = this.tracker.current();
    if (next !== this.target) {
      this.target = next;
      this.particles.setShape(this.shapeFor(next), -100);
      const pose = this.poseFor(next);
      Object.assign(this.lever, pose);
      this.particles.rain.value = 0;
      const [fx, , fz] = this.shapeFor(next).focus ?? [0, 0, 0];
      this.particles.pivot.value.set(fx, 0, fz);
      this.particles.anchor.value.set(-fx, 0, -fz);
      this.leader.set(next.label, this.markOf(next), next.side, 'instant');
    }
    this.step(0);
    this.renderer.compute(this.particles.settle);
    this.pipeline.render();
    this.leader?.update(this.camera, this.canvas.clientWidth, this.canvas.clientHeight, this.placeOnSculpture);
  }
}
