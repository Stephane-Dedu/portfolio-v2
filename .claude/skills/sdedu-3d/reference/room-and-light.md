# The room and the light (`src/stage/world.ts`)

The room is four things in one `THREE.Group`, all TSL node materials so they run on WebGPU and WebGL 2. Units are meters; the sculpture stands at the origin.

| Constant | Value |
| --- | --- |
| `CEILING_Y` | 4.9 |
| `PANEL` (LED panel side) | 4.4 |
| `CELLS` per side | 26 (676 cells) |
| `SHAFT_STEPS` | 8 |
| Shaft half width `hw` | `PANEL / 2 + 0.25` = 2.45 |

Uniforms the engine drives: `clock`, `frame`, `level` (LEDs lit, 0..1), `shaft` (shaft intensity), `reveal` (floor grid radius / 40), `ripple` (clock time of the last ring).

## Floor

A 90 × 90 plane with a `MeshBasicNodeMaterial`: everything is computed, no lights.

```ts
const wp = positionWorld.xz;
const grid = (scale, width) => Fn(() => {
  const g = wp.mul(scale);
  const w = fwidth(g);
  const a = abs(fract(g.sub(0.5)).sub(0.5)).div(max(w, vec2(1e-4)));
  const line = float(1).sub(min(min(a.x, a.y).div(width), 1));
  return line.mul(float(1).sub(smoothstep(0.08, 0.35, max(w.x, w.y))));   // fade before cells shrink to a few px: no moiré
})();
const radius = length(wp);
const reveal = smoothstep(revealU.mul(40), revealU.mul(40).sub(2), radius);             // grid drawn out from the center
const scan = mix(0.5, 1.5, pow(0.5 + 0.5 * sin(radius * 0.35 - clock * 0.5), 8));       // slow rings rolling outward
const pool = exp(radius * radius * -0.22) * shaft;                                      // light pool under the panel
const V = normalize(cameraPosition.sub(positionWorld));
const fresnel = 0.04 + pow(1 - max(V.y, 0), 5) * 0.96;                                   // Schlick, F0 = 0.04
const age = clock - ripple;
const ring = exp(abs(radius - age * 3.2) * -2.2) * smoothstep(4.5, 0, age) * step(0, age); // 3.2 m/s, gone after 4.5 s
const lines = (grid(1, 1) * 0.035 + grid(0.2, 1.4) * 0.09) * (scan + ring * 9) * reveal;  // 1 m grid + 5 m grid
const reflected = reflection.rgb * mix(0.35, 1, fresnel) * reflectionStrength;
floor.colorNode = vec3(0.011, 0.013, 0.017)
  + vec3(0.16, 0.18, 0.22) * pool
  + vec3(0.55, 0.65, 0.9) * lines
  + reflected;
```

- **Pixel-width lines** (`fwidth`): the grid is antialiased at any distance and fades out where its cells get smaller than a few pixels. Use this for any procedural line pattern seen at grazing angles.
- **Two grids**: 1 m lines at 3.5% and 5 m lines at 9% (slightly wider). The large grid gives scale, the small one texture.
- **Mirror**: `reflector({ resolutionScale: 0.35, generateMipmaps: true, bounces: false })`, its target rotated −90° on x. A third of the resolution is enough because the floor is dark and the reflection is scaled 0.35 to 1 by Fresnel: strong at grazing angles (the far floor), faint looking down. The governor turns it off at quality 3 (`setReflections(false)` zeroes its strength and hides the target).
- **Base color** `(0.011, 0.013, 0.017)`: a hair above the page black, slightly blue, so the floor exists without being seen.

## LED ceiling

676 instanced planes (`cell × 0.78` square, so 22% of the pitch is the dark gap between cells) facing down at `CEILING_Y`, in a `MeshBasicNodeMaterial({ fog: false })`:

```ts
const r = hash(float(instanceIndex));
const flicker = step(0.04, hash(float(instanceIndex).add(clock.mul(9).floor())));        // 4% of cells blink, 9 times a second
const on = step(r, level.mul(0.8))                                                      // cells come on in random order as level rises
  .mul(mix(0.35, 1, hash(float(instanceIndex).add(17))))                                 // brightness varies per cell
  .mul(flicker.mul(0.2).add(0.8));                                                       // a blink is a 20% dip
led.colorNode = vec3(0.93, 0.95, 1).mul(on).mul(1.25).add(vec3(0.02, 0.025, 0.03));
```

At `level = 1` about 80% of the cells are lit; the rest stay dark, which reads as a real, imperfect panel. Lit cells range from about 0.4 to 1.25: only the brighter ones cross the 0.9 bloom threshold, so the panel glows in patches instead of as one white sheet. The housing is a box `PANEL + 0.16` wide, 0.08 thick, color `0x0b0d11`.

`level` is the lever for the whole room: the intro raises it from 0, the room dip drops it to 0.45 and back.

## The shaft (raymarched volume)

A box `2hw × CEILING_Y × 2hw` under the panel, drawn with:

```ts
new THREE.MeshBasicNodeMaterial({
  side: THREE.BackSide,       // back faces: still drawn when the camera is inside the box
  transparent: true, depthTest: false, depthWrite: false,
  blending: THREE.AdditiveBlending, fog: false,
});
shaftBox.renderOrder = 5;
```

Each pixel intersects the camera ray with the box (slab method), marches 8 steps between entry and exit, and integrates density:

```ts
const rd = normalize(positionWorld.sub(cameraPosition));
// t0, t1 from the slab test against [-hw, 0, -hw] .. [hw, CEILING_Y, hw]
const dt = max(t1 - t0, 0) / 8;
const jitter = ign(screenCoordinate.xy + (frame % 64) * 5.588);   // interleaved gradient noise, new each frame
Loop(8, ({ i }) => {
  const p = ro + rd * (t0 + dt * (i + jitter));
  const edge = (1 - smoothstep(0.55, 1, |p.x| / hw)) * (1 - smoothstep(0.55, 1, |p.z| / hw));  // soft square column
  const h = p.y / CEILING_Y;
  const fall = smoothstep(0, 0.12, h) * pow(h, 0.7);               // brightest just under the panel, fading to the floor
  const streak = mx_noise_float(vec3(p.x * 2.6, p.y * 0.22 + clock * 0.05, p.z * 2.6)) * 0.5 + 0.5;  // vertical streaks drifting down
  sum += edge * fall * mix(0.35, 1.7, streak);
});
const alpha = (1 - exp(-sum * dt * 0.065)) * shaft * (1 - smoothstep(14, 30, t0));   // Beer-Lambert, fade with distance
color = vec3(0.5, 0.58, 0.76); opacity = alpha;
```

- **8 steps are enough** because the jitter changes every frame: banding turns into fine noise, and the film grain hides what is left.
- **Streaks**: noise stretched about 12× vertically (0.22 against 2.6) gives hanging light rays, not blobs.
- **Square, not conical**: it matches the square panel. The blog hall uses cones for spot fixtures.
- Additive blending and no depth test keep it cheap; it fades by distance itself since fog is off.

The particle shader reuses the same idea in reverse: a point inside the 2.6 radius column gets more key light and its glints count.

## Dust in the light

One instanced `Sprite` (`count` = 900 or 2 200) whose positions are computed entirely in the vertex stage from `instanceIndex`, no buffer:

```ts
const id = float(instanceIndex);
const v = hash(id + 3) * 0.6 + 0.7;                       // speed factor 0.7..1.3
const phase = hash(id + 9) * 6.283;
dustPos = vec3(
  (hash(id) - 0.5) * hw * 2.2 + sin(clock * 0.21 * v + phase) * 0.18,
  fract(hash(id + 1) - clock * 0.035 * v / CEILING_Y) * CEILING_Y,     // falls at ~3.5 cm/s and wraps
  (hash(id + 2) - 0.5) * hw * 2.2 + sin(clock * 0.15 * v + phase * 1.7) * 0.18,
);
const inLight = (1 - smoothstep(0.5, 1.05, |x| / hw)) * (1 - smoothstep(0.5, 1.05, |z| / hw));
const sparkle = mix(1, pow(0.5 + 0.5 * sin(clock * 2.3 * v + phase), 4) * 2.5, 0.6);
opacity = softDisc * inLight * sparkle * shaft * smoothstep(0, 0.6, y) * 0.9;
scale = mix(0.008, 0.026, hash(id + 5));
color = vec3(1.1, 1.17, 1.3);                              // hot: the bloom picks it up
```

Additive, `depthWrite: false`, `fog: false`, `renderOrder = 6`. Dust only exists inside the light, which is what makes the shaft read as a volume.

## Light and color table

Every light-carrying value in the stage, so a retune stays coherent (all linear RGB before ACES):

| Element | Color | Intensity / note |
| --- | --- | --- |
| Page, background, fog | `#0c0c0d` | Fog range 13 to 34 |
| Floor base | `0.011, 0.013, 0.017` | |
| Floor light pool | `0.16, 0.18, 0.22` | × `exp(−0.22 r²)` × shaft |
| Floor grid | `0.55, 0.65, 0.9` | 3.5% (1 m) and 9% (5 m), × scan 0.5..1.5, rings × 9 |
| LED cells | `0.93, 0.95, 1` × 1.25 | 35..100% per cell, ~80% lit |
| Panel housing | `0x0b0d11` | |
| Shaft | `0.5, 0.58, 0.76` | density 0.065, additive |
| Dust | `1.1, 1.17, 1.3` | hot |
| Particle albedo | `0.7, 0.78, 0.92` | or the brand tint |
| Key light direction | `(−0.25, 0.85, 0.45)` | 0.25× outside the shaft, 1.15× inside |
| Ambient floor | 0.04 | |
| Rim | `0.42, 0.55, 1` | 0.35 at the disc edge |
| Glints | + 2.6 in the shaft | 1.2% of points, 12 Hz |
| Points in flight | `0.55, 0.7, 1.4` | by speed 1.2..4.5 |
| Brand tints | Kubernetes `0x3d74ea`, AWS `0xff9d1a`, Terraform `0x9f6fe0` | lighter than the official colors so they survive the dark room |
| Bloom | strength 0.55, radius 0.5, threshold 0.9 | |
| Tone mapping | ACES filmic, exposure 0.95 | |
| Vignette | `pow(1 − smoothstep(0.3, 0.95, d), 0.75)` | d stretched 1.25× in x |
| Grain | 0.012 | 24 fps, midtone-weighted |

The pattern to keep: blue increases with brightness (floor `0.55, 0.65, 0.9`, rim `0.42, 0.55, 1`, flight `0.55, 0.7, 1.4`), so highlights feel cold and electric while the darks stay neutral.
