# The stage engine (`src/stage/engine.ts`)

One `Stage` per page, created by `startStage(canvas, labels)` from `page.ts` once the page is idle. It owns the renderer, scene, camera, post chain, the `World`, the `Particles`, the `Leader` and a `Tracker`.

## Renderer and scene

```ts
import * as THREE from 'three/webgpu';
const forceWebGL = new URLSearchParams(location.search).has('webgl'); // ?webgl tests the fallback
renderer = new THREE.WebGPURenderer({ canvas, antialias: false, powerPreference: 'high-performance', forceWebGL });
const ready = renderer.init();                     // the GPU device takes a moment to come up:
this.count = countFor('gpu' in navigator && !forceWebGL);
this.shapeFor(this.tracker.current());             // build the first sculpture meanwhile
await ready;
const webgpu = Boolean(renderer.backend.isWebGPUBackend);
// if the backend is not the one expected, reset count and drop the cached shapes
```

The first sculpture is the biggest piece of CPU work at start (the hero cloud is ~150 ms for 98 304 points), so it is built while `renderer.init()` waits on the GPU, not after.

| Setting | Value | Why |
| --- | --- | --- |
| `antialias` | `false` | Points and the post chain do not need MSAA; grain hides the rest |
| Particle count | 16 384 on `(max-width: 767px), (pointer: coarse)`, 98 304 on WebGPU, 65 536 on WebGL 2 | Compute is cheap on WebGPU; WebGL 2 runs it as transform feedback |
| Dust motes | 900 small screens, 2 200 otherwise | |
| Tone mapping | `ACESFilmicToneMapping`, exposure `0.95` | Rolls off hot values softly |
| Background | `0x0c0c0d` (the page `--bg`) | Rule 1 |
| Fog | `fog(color(BG), rangeFogFactor(13, 34))` | Floor and dust dissolve into the page color; LEDs, shaft and dust set `fog: false` |
| Camera | `PerspectiveCamera(40, 1, 0.1, 80)` | fov is driven by the pose |
| Debug | `canvas.dataset.backend`, `canvas.dataset.particles` | Read them in DevTools |

`await renderer.compileAsync(scene, camera)` runs before the first frame so shaders do not stall the intro. The canvas starts at `opacity: 0` and gets `opacity: 1` at the end of `start()`; the CSS transition (800 ms) is the fade-in.

## Post chain

```ts
const scenePass = pass(scene, camera);
const base = scenePass.getTextureNode('output');
const bloomed = bloom(base, 0.55, 0.5, 0.9);   // strength, radius, threshold
const graded = Fn(() => {
  const c = base.rgb.add(bloomed.rgb).toVar();
  // vignette into the stage color
  const d = length(screenUV.sub(0.5).mul(vec2(1.25, 1)));
  c.mulAssign(pow(float(1).sub(smoothstep(0.3, 0.95, d)), 0.75));
  // scrim under the text column
  const x = screenUV.x;
  const left = scrim.negate().max(0).mul(smoothstep(0.58, 0.04, x));
  const right = scrim.max(0).mul(smoothstep(0.42, 0.96, x));
  c.mulAssign(float(1).sub(left.add(right).mul(0.42)));
  // grain, midtone-weighted, refreshed at 24 fps
  const n = hash(screenCoordinate.x.add(screenCoordinate.y.mul(1931.7)).add(frame.mul(97.3)))
    .add(hash(screenCoordinate.y.add(screenCoordinate.x.mul(719.3)).add(frame.mul(13.1)))).sub(1);
  const lum = c.dot(vec3(0.2126, 0.7152, 0.0722)).min(1);
  c.addAssign(n.mul(grain).mul(mix(0.4, 1, lum.mul(lum.oneMinus()).mul(4))));
  return vec4(c, 1);
})();
pipeline = new THREE.RenderPipeline(renderer, graded);
```

- **Bloom threshold 0.9** is what makes rule 3 work: albedo stays under it; LED cells (×1.25), glints (+2.6 in the shaft), points in flight (`0.55, 0.7, 1.4`) and the dust color (`1.1, 1.17, 1.3`) cross it.
- **Vignette** is stretched 1.25× horizontally so the frame darkens more at the sides than top and bottom, and it darkens toward the background color, not a separate black.
- **Scrim**: a uniform in -1..1. -1 darkens the left half (text on the left, sculpture on the right), 1 the right. Peak darkening is 42%. It reaches 4% from the edge and fades out at 58%, so it covers the text column (about 46% of the width) and stops before the sculpture.
- **Grain**: two hashes summed minus 1 (a triangular distribution), amplitude `0.012`, scaled 0.4 to 1 by `4·L·(1−L)` so blacks and highlights stay clean. The frame index is `floor(clock × 24)`: film cadence, not 60 Hz noise.
- These run inside the pipeline before its output transform (tone mapping and sRGB conversion), so they work in linear light.

## Frame loop

```ts
loop = () => {
  const dt = Math.min(0.05, (now - last) / 1000);     // clamp long frames
  if (!visible || document.hidden) return;             // IntersectionObserver on the canvas
  clock += dt;
  govern(dt); follow(now); step(dt);
  pipeline.render();
  leader.update(camera, w, h, placeOnSculpture);
};
renderer.setAnimationLoop(loop);
```

`step` eases the pointer, places the camera, sets the particle uniforms, then `renderer.compute(particles.update)`. The compute dt is clamped again to 1/30 s so springs never explode after a hitch.

## Camera rig

The camera never orbits freely. A `lever` object `{ x, y, z, lookY, fov, rain, sky, spin }` is tweened by GSAP to the pose of the current block, and `step` builds the camera from it every frame:

```ts
const shape = (v) => v * (0.5 + 0.5 * v * v);          // soft near the center, firmer at the edges
const yaw = shape(pointer.x) * 1.2 * DEG;
const pitch = shape(pointer.y) * 0.7 * DEG;
const look = new Vector3(lever.x, lever.y, 0);
const offset = new Vector3(0, 0, lever.z).applyAxisAngle(Y, -yaw).applyAxisAngle(X, pitch);
camera.position.copy(look).add(offset);
camera.lookAt(look);
// Lens shift: keep the camera level and slide the image instead of tilting
const shift = (lever.lookY - lever.y) / (lever.z * Math.tan((lever.fov * DEG) / 2));
camera.fov = lever.fov;
camera.setViewOffset(w, h, 0, (-shift * h) / 2, w, h);
```

- **Lens shift**: the camera stands at height `y` looking straight ahead, and `setViewOffset` slides the frame so `lookY` is centered. Verticals stay vertical, like an architecture shot. Tilting the camera instead makes the sculptures lean.
- **Pointer drift**: mouse only (`pointerType === 'mouse'`), eased at rate 2.5, at most 1.2° of yaw and 0.7° of pitch. The scene should feel like it breathes with the hand, not like a viewer you control.

### Poses

| Kind (`data-shape` prefix) | y | z | lookY | fov | rain | sky | spin (rad/s) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `cloud` (hero) | 1.7 | 10.5 | 2.25 | 40 | 0.012 | 0 | 0.05 |
| `cert` | 1.7 | 8.4 | 1.95 | 38 | 0 | 0 | 0 |
| `project` | 1.9 | 9.2 | 1.75 | 38 | 0 | 0 | 0.1 |
| `path` | 2.5 | 9.4 | 1.55 | 38 | 0 | 0 | 0 |
| `writing` | 2 | 9.2 | 1.7 | 38 | 0 | 0 | 0.06 |
| `rain` (contact) | 1.1 | 10 | 2.4 | 42 | 0.55 | 1 | 0.02 |

Pose changes tween over 2 s `power3.inOut` (`overwrite: true` so a fast scroll retargets instead of queuing).

### Framing beside the text

`poseFor` pans the camera so the sculpture lands in the half without text, whatever the aspect:

```ts
const half = base.z * Math.tan((base.fov * DEG) / 2) * (innerWidth / innerHeight); // half the frame width at the sculpture
const away = side === 'right' ? -0.44 : side === 'left' ? 0.44 : kind === 'cloud' ? -0.48 : 0;
x = narrow ? 0 : away * half;
```

`data-side="right"` means the sculpture stands on the right: the camera moves left by 0.44 of the half width, which puts the sculpture's axis at 72% of the screen (28% for `left`). The hero cloud sits at 74%.

Narrow screens (`innerWidth < 900`): no pan, the camera backs off by 2, the fov opens by 10°, and `lookY = 1.8 − 0.42 · z · tan(fov/2)` lifts the sculpture into the top third while the text scrolls over the lower part. No scrim there; the CSS mask on the canvas dims the scene instead.

`resize()` re-applies the pose because the framing depends on the aspect.

### Spin and sway

- Round shapes turn: `cloud`, `rain` at `lever.spin`, `project:portfolio` (the globe) at 0.14 rad/s.
- Flat shapes (marks, slabs, sheets, the staircase) wrap their angle back to 0 (`exp(-1.2·dt)`) and only sway: `sin(clock × 0.32) × 0.28` rad for `cert`, 0.22 for `path`, 0.42 otherwise. They stay legible face-on.
- The spin turns the shape around `pivot`, then `anchor` slides it. A long sculpture (the staircase) sets `focus` so the hovered step comes under the shaft: `pivot = focus`, `anchor` tweens to `−focus` over 1.6 s.

## Following the page

`follow(now)` asks the tracker for the current block every frame:

- A new target must hold for **140 ms** before anything changes, so scrolling past a block does not morph to it.
- On change: `particles.setShape(shape, clock)`, `applyPose`, and a **room dip** unless the move is within one list (same `data-shape` family, both elements are `LI`), in which case only the hovered part changes and the leader slides.
- `applyPose` also tweens: rain share (1.2 s), anchor (1.6 s), scrim (1.6 s `power2.inOut`), brand tint (color 0.6 s, amount 0.9 s), rain-from-sky (0.6 s).

Scrim values: sculpture right → −1, left → 1, hero cloud → −0.75, centered blocks and narrow screens → 0.

### Room dip (`change`)

```ts
gsap.timeline({ overwrite: true })
  .to(world.level,     { value: 0.45, duration: 0.35, ease: 'power2.out' }, 0)
  .to(particles.light, { value: 0.75, duration: 0.35, ease: 'power2.out' }, 0)
  .to(world.level,     { value: 1,    duration: 1.1,  ease: 'power2.inOut' }, 0.55)
  .to(particles.light, { value: 1,    duration: 1.1,  ease: 'power2.inOut' }, 0.55)
  .call(() => (world.ripple.value = clock), undefined, 1.1);   // a ring runs across the floor
```

LED cells drop out (cells whose hash is above the level go dark), the sculpture dims, both come back, and the floor rings as the new shape settles.

### Intro

```ts
world.level = 0; world.shaft = 0; world.reveal = 0;
particles.light = 0.25; particles.stiffness = 0; particles.gravity = 3; particles.churn = 4;
gsap.timeline()
  .to(world.level,         { value: 1,   duration: 2.2, ease: 'power2.in' },    0)    // ceiling cells come on
  .to(world.shaft,         { value: 1,   duration: 2.4, ease: 'power2.out' },   0.5)  // shaft fills
  .to(world.reveal,        { value: 1,   duration: 3.4, ease: 'power2.inOut' }, 0.2)  // floor grid draws outward
  .to(particles.light,     { value: 1,   duration: 2,   ease: 'power2.out' },   0.6)
  .to(particles.gravity,   { value: 0,   duration: 1.6, ease: 'power2.out' },   0.9)
  .to(particles.stiffness, { value: 40,  duration: 2.2, ease: 'power3.inOut' }, 0.7)  // springs take hold
  .to(particles.churn,     { value: 2.4, duration: 2,   ease: 'power2.out' },   1.2)
  .timeScale(1.5);   // played faster than written: the room is up in about 2.4 s instead of 3.6 s
```

Particles start as a loose disc under the ceiling (radius 2.4, y 4.4 to 4.9): with no stiffness and gravity 3 they fall, then the springs catch them into the first sculpture.

## Quality governor

Every 120 frames, take the 90th percentile frame time. If it is above 1/42 s (about 42 fps), raise `quality` by one (max 5) and resize:

| quality | Pixel ratio cap | Also |
| --- | --- | --- |
| 0 | 1.5 | |
| 1 | 1.25 | |
| 2 | 1 | |
| 3 | 0.85 | floor mirror off (`world.setReflections(false)`) |
| 4+ | 0.7 | bloom strength 0 |

Resolution goes first because it costs every pass; the mirror is a second scene render; bloom goes last because the look depends on it.

## Reduced motion

`prefers-reduced-motion: reduce` skips the intro and the loop. Levels are set to 1, and `render()` draws one frame: on each scroll it re-evaluates the target, snaps the pose (`Object.assign(lever, pose)`), runs the `settle` compute (every particle on its point, zero velocity) and renders once. The media query is watched, so switching it at runtime re-renders.

## Pointer on the particles

The pointer ray hits the plane z = 0 (`Raycaster.setFromCamera` + `ray.intersectPlane`); the hit point is the `pointer` uniform and `push = 2.2 × moved`, where `moved` decays with `exp(-1.5·dt)`. Points part where the mouse moves and close again when it rests.
