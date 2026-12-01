// The particle sculpture: positions and velocities live on the GPU and are stepped by a
// compute shader (WebGPU compute, or transform feedback on the WebGL 2 fallback). Every
// particle springs toward its point of the current shape; when the shape changes, points
// switch targets in a sweep from the top down, churn on the way, and settle. Part of the
// hero cloud rains; the pointer pushes particles aside.
//
// Buffers are vec4 (xyz + one spare channel) so CPU uploads line up with the 16-byte
// stride storage arrays use on the GPU. Targets carry the point's shade in w.

import * as THREE from 'three/webgpu';
import {
  Fn,
  If,
  cos,
  dot,
  float,
  hash,
  instanceIndex,
  instancedArray,
  length,
  max,
  mix,
  mx_noise_vec3,
  normalize,
  sin,
  smoothstep,
  sqrt,
  step,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import type { Shape } from './shapes';

const toVec4 = (shape: Shape, out: Float32Array) => {
  const n = shape.shade.length;
  for (let i = 0; i < n; i++) {
    out[i * 4] = shape.pos[i * 3];
    out[i * 4 + 1] = shape.pos[i * 3 + 1];
    out[i * 4 + 2] = shape.pos[i * 3 + 2];
    out[i * 4 + 3] = shape.shade[i];
  }
  return out;
};

export class Particles {
  readonly count: number;
  readonly sprites: THREE.Sprite;
  readonly update: THREE.ComputeNode;
  readonly settle: THREE.ComputeNode;

  // Uniforms the stage drives
  readonly clock = uniform(0);
  readonly dt = uniform(0);
  readonly morphStart = uniform(-100);
  readonly stagger = uniform(0.9);
  readonly spin = uniform(0);
  readonly anchor = uniform(new THREE.Vector3());
  readonly pivot = uniform(new THREE.Vector3()); // the spin turns the shape around this point
  readonly rain = uniform(0); // share of particles raining
  readonly rainFromSky = uniform(0); // 1: drops fall from the ceiling, 0: from the shape
  readonly stiffness = uniform(40);
  readonly damping = uniform(9);
  readonly churn = uniform(2.4);
  readonly gravity = uniform(0);
  readonly pointer = uniform(new THREE.Vector3(0, -100, 0));
  readonly push = uniform(0);
  readonly size = uniform(0.02);
  readonly light = uniform(1); // stage light level, for the intro
  readonly tint = uniform(new THREE.Color(1, 1, 1));
  readonly tintAmount = uniform(0);
  readonly shaftCenter = uniform(new THREE.Vector3(0, 0, 0));

  // TSL typings are stricter than the runtime: storage buffers are kept loosely typed
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private targets: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private prevs: any;
  private targetArray: Float32Array;
  private prevArray: Float32Array;

  constructor(count: number, first: Shape) {
    this.count = count;
    const n = count;

    // Start as a loose sheet under the ceiling, so the intro can rain them down
    const start = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const d = Math.sqrt(Math.random()) * 2.4;
      start[i * 4] = Math.cos(a) * d;
      start[i * 4 + 1] = 4.4 + Math.random() * 0.5;
      start[i * 4 + 2] = Math.sin(a) * d;
      start[i * 4 + 3] = Math.random(); // seed
    }
    const positions = instancedArray(start, 'vec4');
    const velocities = instancedArray(n, 'vec4');
    this.targetArray = toVec4(first, new Float32Array(n * 4));
    this.prevArray = this.targetArray.slice();
    this.targets = instancedArray(this.targetArray, 'vec4');
    this.prevs = instancedArray(this.prevArray, 'vec4');
    const { targets, prevs } = this;
    const u = this;

    /** Where particle i should be right now: its point of the shape, spun and placed. */
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const goalOf = Fn(([i, s]: [any, any]) => {
      const rank = float(i).div(float(n));
      // Points switch to the new shape in a sweep from the top, a little random
      const delay = mix(s, rank.oneMinus(), 0.75).mul(u.stagger);
      const switched = step(delay, u.clock.sub(u.morphStart));
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const g: any = mix(prevs.element(i).xyz, targets.element(i).xyz, switched);
      const c = cos(u.spin);
      const sn = sin(u.spin);
      const q = g.sub(u.pivot);
      return vec3(q.x.mul(c).sub(q.z.mul(sn)), q.y, q.x.mul(sn).add(q.z.mul(c))).add(u.pivot).add(u.anchor);
    });

    this.update = Fn(() => {
      const i = instanceIndex;
      const state = positions.element(i);
      const vel = velocities.element(i);
      const s = state.w;
      const p = state.xyz.toVar();
      const v = vel.xyz.toVar();
      const goal = goalOf(i, s).toVar();

      If(s.lessThan(u.rain), () => {
        // Rain: fall, and start again from the cloud (or the ceiling)
        v.assign(vec3(0.05, mix(2.2, 3.4, hash(float(i))).negate(), 0));
        p.addAssign(v.mul(u.dt));
        If(p.y.lessThan(0.01), () => {
          // From the ceiling, each drop falls down the strand of one LED cell
          const cell = float(4.4 / 26);
          const cx = hash(float(i).add(7)).mul(26).floor().add(0.5).mul(cell).sub(2.2);
          const cz = hash(float(i).add(11)).mul(26).floor().add(0.5).mul(cell).sub(2.2);
          const sky = vec3(cx, float(4.75).add(hash(float(i).add(3)).mul(0.15)), cz);
          p.assign(mix(goal, sky, u.rainFromSky));
        });
      }).Else(() => {
        const toGoal = goal.sub(p);
        const dist = length(toGoal);
        // Churn: strong while flying, nothing once settled
        const noise = mx_noise_vec3(p.mul(1.25).add(vec3(0, u.clock.mul(0.3), s.mul(9)))).mul(u.churn).mul(dist.min(1.4));
        const acc = toGoal.mul(u.stiffness).sub(v.mul(u.damping)).add(noise).sub(vec3(0, u.gravity, 0)).toVar();
        // The pointer parts the particles
        const away = p.sub(u.pointer);
        const dp = length(away);
        acc.addAssign(away.div(dp.add(1e-4)).mul(u.push.mul(smoothstep(0.45, 0, dp))));
        v.addAssign(acc.mul(u.dt));
        p.addAssign(v.mul(u.dt));
        // The floor holds them
        If(p.y.lessThan(0), () => {
          p.assign(vec3(p.x, 0, p.z));
          v.assign(vec3(v.x.mul(0.6), v.y.abs().mul(0.15), v.z.mul(0.6)));
        });
      });
      state.assign(vec4(p, s));
      vel.assign(vec4(v, 0));
    })().compute(n);

    // Reduced motion: put every particle on its point at once
    this.settle = Fn(() => {
      const i = instanceIndex;
      const state = positions.element(i);
      state.assign(vec4(goalOf(i, state.w), state.w));
      velocities.element(i).assign(vec4(0));
    })().compute(n);

    // ---------- Rendering: lit spheres faked on camera-facing sprites ----------
    const material = new THREE.SpriteNodeMaterial({ transparent: false, depthWrite: true });
    const stateAttr = positions.toAttribute();
    const world = stateAttr.xyz;
    const seed = stateAttr.w;
    const shade = targets.toAttribute().w;
    material.positionNode = world;
    // Fast particles stretch along their fall: rain reads as streaks
    const velocity = velocities.toAttribute().xyz;
    const speed = length(velocity);
    const stretch = smoothstep(1.5, 3.2, velocity.y.negate()).mul(3.5).add(1);
    material.scaleNode = vec2(u.size.mul(seed.mul(0.8).add(0.55)), u.size.mul(seed.mul(0.8).add(0.55)).mul(stretch));

    const r2 = Fn(() => {
      const d = uv().sub(0.5).mul(2);
      return dot(d, d);
    });
    material.opacityNode = step(r2(), 1);
    material.alphaTest = 0.5;

    const inShaft = Fn(() => {
      const toShaft = length(world.xz.sub(u.shaftCenter.xz));
      return smoothstep(2.6, 0.4, toShaft).mul(smoothstep(-0.5, 4.2, world.y));
    });
    const glint = Fn(() => step(hash(float(instanceIndex).add(u.clock.mul(12).floor().mul(7.13))), 0.012));

    const albedo = mix(vec3(0.7, 0.78, 0.92), u.tint, u.tintAmount);
    material.colorNode = Fn(() => {
      const d = uv().sub(0.5).mul(2);
      const rr = dot(d, d);
      const normal = normalize(vec3(d.x, d.y, sqrt(max(float(1).sub(rr), 0))));
      // Key light from the ceiling, a cool rim from behind
      const key = max(dot(normal, normalize(vec3(-0.25, 0.85, 0.45))), 0);
      const rim = smoothstep(0.55, 1, rr).mul(0.35);
      const shaft = inShaft();
      const light = float(0.04).add(key.mul(mix(float(0.25), float(1.15), shaft))).mul(mix(float(0.55), float(1.25), shade)).mul(u.light);
      // Brand-colored marks keep some color in the shadows, or the tone curve greys them out
      const base = albedo.mul(light).add(vec3(0.42, 0.55, 1).mul(rim).mul(u.light)).add(u.tint.mul(u.tintAmount).mul(0.22).mul(u.light));
      // Glints, and points in flight between two shapes, run past 1 so the bloom takes them
      const flight = smoothstep(1.2, 4.5, speed).mul(smoothstep(1.5, 3, velocity.y.negate()).oneMinus());
      return vec4(base.add(glint().mul(shaft).mul(2.6)).add(vec3(0.55, 0.7, 1.4).mul(flight)), 1);
    })();

    this.sprites = new THREE.Sprite(material);
    this.sprites.count = n;
    this.sprites.frustumCulled = false;
  }

  /** Morph toward a new shape, starting now. */
  setShape(shape: Shape, now: number) {
    // The previous target becomes the starting point of the sweep
    this.prevArray.set(this.targetArray);
    toVec4(shape, this.targetArray);
    this.prevs.value.needsUpdate = true;
    this.targets.value.needsUpdate = true;
    this.morphStart.value = now;
  }
}

/** Sprite size that keeps the sculptures about as dense whatever the particle count. */
export const particleSize = (count: number) => 0.021 * Math.sqrt(65536 / count);
