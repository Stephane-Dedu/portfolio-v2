// The room around the sculpture: a dark reflective floor with its grid, an LED ceiling panel
// whose cells light up one by one, the shaft of light it casts (raymarched), and the dust
// caught in it. Everything is TSL so it runs on WebGPU and on the WebGL 2 fallback.

import * as THREE from 'three/webgpu';
import {
  Fn,
  Loop,
  abs,
  cameraPosition,
  color,
  exp,
  float,
  fract,
  fwidth,
  hash,
  instanceIndex,
  length,
  max,
  min,
  mix,
  mx_noise_float,
  normalize,
  positionWorld,
  pow,
  reflector,
  screenCoordinate,
  sin,
  smoothstep,
  step,
  uniform,
  uv,
  vec2,
  vec3,
} from 'three/tsl';

export const CEILING_Y = 4.9;
const PANEL = 4.4; // LED panel size
const CELLS = 26;
const SHAFT_STEPS = 8;

export class World {
  readonly group = new THREE.Group();
  readonly clock = uniform(0);
  readonly frame = uniform(0);
  readonly level = uniform(0); // ceiling LEDs lit, 0..1
  readonly shaft = uniform(0); // shaft intensity
  readonly reveal = uniform(1); // floor grid drawn out to this radius (world units / 40)
  readonly ripple = uniform(-100); // clock time of the last ripple from the sculpture
  readonly reflection: ReturnType<typeof reflector>;
  private reflectionStrength = uniform(1);
  readonly center = new THREE.Vector3(0, 0, 0);

  constructor(dustCount: number) {
    const { clock, level, shaft } = this;

    // ---------- Floor ----------
    this.reflection = reflector({ resolutionScale: 0.35, generateMipmaps: true, bounces: false });
    this.reflection.target.rotateX(-Math.PI / 2);
    this.group.add(this.reflection.target);

    const floorMat = new THREE.MeshBasicNodeMaterial();
    const wp = positionWorld.xz;
    const grid = (scale: number, width: number) =>
      Fn(() => {
        const g = wp.mul(scale);
        const w = fwidth(g);
        const a = abs(fract(g.sub(0.5)).sub(0.5)).div(max(w, vec2(1e-4)));
        const line = float(1).sub(min(min(a.x, a.y).div(width), 1));
        // Fade a grid before its cells shrink to a few pixels: no moiré
        return line.mul(float(1).sub(smoothstep(0.08, 0.35, max(w.x, w.y))));
      })();
    const radius = length(wp);
    const reveal = smoothstep(this.reveal.mul(40), this.reveal.mul(40).sub(2), radius);
    // Slow rings rolling out from the sculpture
    const scan = mix(0.5, 1.5, pow(float(0.5).add(sin(radius.mul(0.35).sub(clock.mul(0.5))).mul(0.5)), 8));
    const pool = exp(radius.mul(radius).mul(-0.22)).mul(shaft);
    const V = normalize(cameraPosition.sub(positionWorld));
    const fresnel = float(0.04).add(pow(float(1).sub(max(V.y, 0)), 5).mul(0.96));
    // A ring runs out across the floor each time a sculpture forms
    const age = clock.sub(this.ripple);
    const ring = exp(abs(radius.sub(age.mul(3.2))).mul(-2.2)).mul(smoothstep(4.5, 0, age)).mul(step(0, age));
    const lines = grid(1, 1).mul(0.035).add(grid(0.2, 1.4).mul(0.09)).mul(scan.add(ring.mul(9))).mul(reveal);
    const reflected = this.reflection.rgb.mul(mix(0.35, 1, fresnel)).mul(this.reflectionStrength);
    floorMat.colorNode = vec3(0.011, 0.013, 0.017)
      .add(vec3(0.16, 0.18, 0.22).mul(pool))
      .add(vec3(0.55, 0.65, 0.9).mul(lines))
      .add(reflected);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), floorMat);
    floor.rotation.x = -Math.PI / 2;
    this.group.add(floor);

    // ---------- LED ceiling panel ----------
    const cell = PANEL / CELLS;
    const cellGeometry = new THREE.PlaneGeometry(cell * 0.78, cell * 0.78);
    cellGeometry.rotateX(Math.PI / 2); // facing down
    const ledMat = new THREE.MeshBasicNodeMaterial({ fog: false });
    const r = hash(float(instanceIndex));
    const flicker = step(0.04, hash(float(instanceIndex).add(clock.mul(9).floor())));
    // Cells come on in random order as the level rises; a few stay dim
    const on = step(r, level.mul(0.8)).mul(mix(0.35, 1, hash(float(instanceIndex).add(17)))).mul(flicker.mul(0.2).add(0.8));
    const ledColor = vec3(0.93, 0.95, 1).mul(on);
    // Lit cells run hot (past 1) so the bloom takes them
    ledMat.colorNode = ledColor.mul(1.25).add(vec3(0.02, 0.025, 0.03));
    const leds = new THREE.InstancedMesh(cellGeometry, ledMat, CELLS * CELLS);
    const m = new THREE.Matrix4();
    for (let i = 0; i < CELLS; i++) {
      for (let j = 0; j < CELLS; j++) {
        m.makeTranslation((i + 0.5) * cell - PANEL / 2, CEILING_Y, (j + 0.5) * cell - PANEL / 2);
        leds.setMatrixAt(i * CELLS + j, m);
      }
    }
    leds.frustumCulled = false;
    this.group.add(leds);
    // The panel's housing
    const housing = new THREE.Mesh(
      new THREE.BoxGeometry(PANEL + 0.16, 0.08, PANEL + 0.16),
      Object.assign(new THREE.MeshBasicNodeMaterial(), { colorNode: color(0x0b0d11) }),
    );
    housing.position.y = CEILING_Y + 0.05;
    this.group.add(housing);

    // ---------- The shaft, raymarched through its bounding box ----------
    const hw = PANEL / 2 + 0.25;
    const shaftMat = new THREE.MeshBasicNodeMaterial({
      side: THREE.BackSide,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const ign = (p: any) => fract(float(52.9829189).mul(fract(p.dot(vec2(0.06711056, 0.00583715)))));
    const shaftAlpha = Fn(() => {
      const ro = cameraPosition;
      const rd = normalize(positionWorld.sub(cameraPosition));
      const lo = vec3(-hw, 0, -hw);
      const hi = vec3(hw, CEILING_Y, hw);
      const inv = vec3(1).div(rd);
      const a = lo.sub(ro).mul(inv);
      const b = hi.sub(ro).mul(inv);
      const tmin = min(a, b);
      const tmax = max(a, b);
      const t0 = max(max(max(tmin.x, tmin.y), tmin.z), 0);
      const t1 = min(min(tmax.x, tmax.y), tmax.z);
      const span = max(t1.sub(t0), 0);
      const dt = span.div(SHAFT_STEPS);
      const jitter = ign(screenCoordinate.xy.add(this.frame.mod(64).mul(5.588)));
      const sum = float(0).toVar();
      Loop(SHAFT_STEPS, ({ i }) => {
        const p = ro.add(rd.mul(t0.add(dt.mul(float(i).add(jitter)))));
        // A soft square column under the panel, brightest just below it
        const edge = float(1)
          .sub(smoothstep(0.55, 1, abs(p.x).div(hw)))
          .mul(float(1).sub(smoothstep(0.55, 1, abs(p.z).div(hw))));
        const h = p.y.div(CEILING_Y);
        const fall = smoothstep(0, 0.12, h).mul(pow(h, 0.7));
        const streak = mx_noise_float(vec3(p.x.mul(2.6), p.y.mul(0.22).add(clock.mul(0.05)), p.z.mul(2.6))).mul(0.5).add(0.5);
        sum.addAssign(edge.mul(fall).mul(mix(0.35, 1.7, streak)));
      });
      const alpha = float(1).sub(exp(sum.mul(dt).mul(-0.065)));
      // Fade with distance like the fog would
      return alpha.mul(shaft).mul(float(1).sub(smoothstep(14, 30, t0)));
    })();
    shaftMat.colorNode = vec3(0.5, 0.58, 0.76);
    shaftMat.opacityNode = shaftAlpha;
    const shaftBox = new THREE.Mesh(new THREE.BoxGeometry(hw * 2, CEILING_Y, hw * 2), shaftMat);
    shaftBox.position.y = CEILING_Y / 2;
    shaftBox.renderOrder = 5;
    shaftBox.frustumCulled = false;
    this.group.add(shaftBox);

    // ---------- Dust in the light ----------
    const dustMat = new THREE.SpriteNodeMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
    const id = float(instanceIndex);
    const v = hash(id.add(3)).mul(0.6).add(0.7);
    const phase = hash(id.add(9)).mul(6.283);
    const fallSpeed = float(0.035).mul(v);
    const dustPos = vec3(
      hash(id).sub(0.5).mul(hw * 2.2).add(sin(clock.mul(0.21).mul(v).add(phase)).mul(0.18)),
      fract(hash(id.add(1)).sub(clock.mul(fallSpeed).div(CEILING_Y))).mul(CEILING_Y),
      hash(id.add(2)).sub(0.5).mul(hw * 2.2).add(sin(clock.mul(0.15).mul(v).add(phase.mul(1.7))).mul(0.18)),
    );
    const inLight = float(1)
      .sub(smoothstep(0.5, 1.05, abs(dustPos.x).div(hw)))
      .mul(float(1).sub(smoothstep(0.5, 1.05, abs(dustPos.z).div(hw))));
    const sparkle = mix(1, pow(float(0.5).add(sin(clock.mul(2.3).mul(v).add(phase)).mul(0.5)), 4).mul(2.5), 0.6);
    const dustAlpha = inLight.mul(sparkle).mul(shaft).mul(smoothstep(0, 0.6, dustPos.y));
    dustMat.positionNode = dustPos;
    dustMat.scaleNode = mix(0.008, 0.026, hash(id.add(5)));
    const d = uv().sub(0.5).mul(2);
    const soft = smoothstep(1, 0.1, d.dot(d));
    dustMat.colorNode = vec3(1.1, 1.17, 1.3);
    dustMat.opacityNode = soft.mul(dustAlpha).mul(0.9);
    const dust = new THREE.Sprite(dustMat);
    dust.count = dustCount;
    dust.frustumCulled = false;
    dust.renderOrder = 6;
    this.group.add(dust);
  }

  setReflections(on: boolean) {
    this.reflectionStrength.value = on ? 1 : 0;
    this.reflection.target.visible = on;
  }
}
