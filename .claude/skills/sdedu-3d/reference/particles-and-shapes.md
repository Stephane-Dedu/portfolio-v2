# Particles and sculptures (`src/stage/particles.ts`, `shapes.ts`, `timeline.ts`)

## GPU state

Four storage buffers of `vec4`, one element per particle:

| Buffer | xyz | w |
| --- | --- | --- |
| `positions` | position | a random seed, fixed for life (size, rain membership, departure jitter) |
| `velocities` | velocity | unused |
| `targets` | point of the current shape | the point's **shade** |
| `prevs` | point of the previous shape | its shade |

```ts
const positions = instancedArray(start, 'vec4');   // Float32Array(n * 4)
const velocities = instancedArray(n, 'vec4');
const targets = instancedArray(targetArray, 'vec4');
const prevs = instancedArray(prevArray, 'vec4');
```

Use `vec4` even when you need three channels: storage arrays have a 16-byte stride on the GPU, and a `vec3` CPU upload would misalign. TSL's typings are stricter than the runtime, so the buffers are typed `any`.

`setShape(shape, now)` copies the old targets into `prevs`, writes the new shape into `targets`, flags both `needsUpdate` and sets `morphStart = now`. Shapes are built once per id and cached in a `Map`.

## The compute step (`update`, every frame)

```ts
const goalOf = Fn(([i, s]) => {
  const rank = float(i).div(float(n));                          // 0 bottom .. 1 top (shapes are sorted by height)
  const delay = mix(s, rank.oneMinus(), 0.75).mul(stagger);     // top leaves first, 25% random
  const switched = step(delay, clock.sub(morphStart));
  const g = mix(prevs.element(i).xyz, targets.element(i).xyz, switched);
  // spin around the pivot, then slide by the anchor
  const q = g.sub(pivot);
  return vec3(q.x.mul(cos(spin)).sub(q.z.mul(sin(spin))), q.y, q.x.mul(sin(spin)).add(q.z.mul(cos(spin)))).add(pivot).add(anchor);
});
```

Each particle's goal switches from its old point to its new one at its own moment; the spring does the flying. `stagger = 0.9` s spreads the departures.

Then, per particle:

- **Rain** (`seed < rain`): velocity `(0.05, −mix(2.2, 3.4, hash(i)), 0)`; below y = 0.01 it respawns at its goal on the shape, or, with `rainFromSky = 1`, at the center of one of the 26 × 26 ceiling cells (y 4.75 to 4.9), so the contact section reads as rain falling from the LED strands.
- **Spring** otherwise:
  ```ts
  const toGoal = goal.sub(p);
  const dist = length(toGoal);
  const noise = mx_noise_vec3(p.mul(1.25).add(vec3(0, clock.mul(0.3), s.mul(9)))).mul(churn).mul(dist.min(1.4));
  const acc = toGoal.mul(stiffness).sub(v.mul(damping)).add(noise).sub(vec3(0, gravity, 0));
  // pointer: push away inside a 0.45 radius
  const away = p.sub(pointer); const dp = length(away);
  acc.addAssign(away.div(dp.add(1e-4)).mul(push.mul(smoothstep(0.45, 0, dp))));
  v += acc * dt; p += v * dt;                                    // semi-implicit Euler
  if (p.y < 0) { p.y = 0; v = vec3(v.x * 0.6, |v.y| * 0.15, v.z * 0.6); }   // the floor holds them
  ```
  Stiffness 40 and damping 9 give a slightly underdamped spring (ζ ≈ 0.71): one soft overshoot, then still. Churn is noise scaled by the distance to the goal (capped at 1.4), so points swirl while flying and are perfectly still once settled.

`settle` is a second compute that puts every particle on its goal with zero velocity; reduced motion uses it instead of the loop.

## Rendering: lit spheres faked on sprites

One `THREE.Sprite` with `count = n` (instanced) and a `SpriteNodeMaterial` reading the buffers as attributes:

```ts
const material = new THREE.SpriteNodeMaterial({ transparent: false, depthWrite: true });
const world = positions.toAttribute().xyz;
const seed = positions.toAttribute().w;
const shade = targets.toAttribute().w;
material.positionNode = world;
const velocity = velocities.toAttribute().xyz;
const stretch = smoothstep(1.5, 3.2, velocity.y.negate()).mul(3.5).add(1);         // falling points become streaks
material.scaleNode = vec2(size.mul(seed.mul(0.8).add(0.55)), size.mul(seed.mul(0.8).add(0.55)).mul(stretch));
material.opacityNode = step(dot(d, d), 1);   // d = (uv - 0.5) * 2: a hard disc
material.alphaTest = 0.5;
```

Opaque discs with alpha test and depth write: no sorting, no overdraw blending, and 100k points stay cheap. Size per particle is 0.55 to 1.35 × the base size, `particleSize(count) = 0.021 · sqrt(65536 / count)`, so density looks the same at every count.

The color node shades each disc as a sphere:

```ts
const d = uv().sub(0.5).mul(2);
const rr = dot(d, d);
const normal = normalize(vec3(d.x, d.y, sqrt(max(1 - rr, 0))));
const key = max(dot(normal, normalize(vec3(-0.25, 0.85, 0.45))), 0);   // from the ceiling, slightly front-left
const rim = smoothstep(0.55, 1, rr).mul(0.35);                         // cool rim at the edge of the disc
const shaft = smoothstep(2.6, 0.4, length(world.xz)) * smoothstep(-0.5, 4.2, world.y);  // inside the light column
const light = (0.04 + key * mix(0.25, 1.15, shaft)) * mix(0.55, 1.25, shade) * uLight;
const albedo = mix(vec3(0.7, 0.78, 0.92), tint, tintAmount);
const base = albedo * light + vec3(0.42, 0.55, 1) * rim * uLight + tint * tintAmount * 0.22 * uLight;
const glint = step(hash(i + floor(clock * 12) * 7.13), 0.012);        // 1.2% of points, re-rolled 12 times a second
const flight = smoothstep(1.2, 4.5, speed) * (1 - smoothstep(1.5, 3, -velocity.y));  // fast but not falling
color = base + glint * shaft * 2.6 + vec3(0.55, 0.7, 1.4) * flight;
```

What each term buys:

- **Key × shaft**: points outside the light column get a quarter of the key light, points inside get 1.15×. The sculpture is visibly lit from the panel above.
- **Shade** from the shape: a sculpture carries its own lighting design (bright crack walls, dim back faces, a hot light bar).
- **Rim**: keeps the silhouette readable against the dark room.
- **Tint in the shadows** (`+ tint × 0.22`): brand-colored marks keep their hue where the key light is low, or ACES greys them out.
- **Glints and flight** run hot (past the 0.9 bloom threshold): the sculpture sparkles under the light, and points flying between shapes leave glowing trails.

## The shape contract

```ts
type Shape = { pos: Float32Array; shade: Float32Array; focus?: [x, y, z]; mark?: [x, y, z] };
```

- Exactly `n` points; `pos` is `n × 3`, `shade` is `n` (0..1, above 1 runs hot).
- Base on the floor (y = 0), about 3 units tall, centered on x/z. The ceiling is at 4.9 and the light column is about 2.45 wide each way.
- **Sorted by height** (`Cloud.finish` does it): that is what makes point k of one shape fly to point k of the next and morphs sweep from the top.
- `focus`: the point to bring under the light (shape slides by `−focus`).
- `mark`: where the leader line starts; default is the top of the shape + 0.18.
- Deterministic: every generator uses `rng(seed)` (a mulberry32), so a sculpture is identical on every visit and between variants.

## Toolkit

- `Cloud`: `add(x, y, z, shade)` collects candidates, `finish(n, random)` resamples to exactly n (stride if there are more candidates, random picks if fewer) and sorts by y. Generate about 1.2 to 2.2 × n candidates so the resample stays even.
- `box(sink, r, count, cx, cy, cz, w, h, d, shade, edge = 0.35)`: points on a box surface, faces picked by area, `edge` of them pulled onto edges so the volume reads. Faces get their own shade: top ×1.35, front ×1, sides ×0.85, back ×0.7, bottom ×0.5. That fixed per-face shading is the stage's "lighting from above".
- `raster(draw, size = 320)`: draws on an offscreen 2D canvas and returns inked pixels (alpha ≥ 128) and edge pixels.
- `extrude(sink, r, count, raster, scale, depth, lift, shade)`: turns a raster into a slab: 70% of points on the faces (62% front at full shade, the rest back at 0.6), 30% on the walls along the outline at 0.75. Front/back split and wall share are what make a flat icon read as a solid object.
- `compose(parts)` (in `timeline.ts`): concatenates already-sorted groups so each part keeps its own index range. Use it when several parts must move independently between variants.

### How each sculpture is built

| id | Generator | Recipe |
| --- | --- | --- |
| `cloud` | `cloudShape` | 30 puffs (spheres) on an ellipse, flat base cut at y = 1.25, points mostly on puff surfaces, those hidden inside another puff dropped at 90%; shade rises with height |
| `cert:<icon>:<code>` | `certShape` | SVG path from `src/lib/cert-icons.ts` rasterized and extruded (scale 2.6, depth 0.32, lift 1.95), the code below in the mono font (scale 1.5, depth 0.12) |
| `project:livehound` | `houndShape` (`hound.ts`) | The LiveHound mark inflated into a bust: half thickness is a dome over the distance to the outline, blurred, with the ear and collar raised; the dark coat goes below shade 0 and takes 35% fewer points, markings at 1.2, collar at 3.2 so it glows; mirrored to face the text |
| `project:fissure` | `fissureShape` | Monolith 1.3 × 3.1 × 0.55 split by `crack(y)` (three sines), halves leaning apart, crack walls at shade 1, a plinth box |
| `project:vllm-eks` | `gpuShape` | Graphics card: shroud face with two fan openings, 9 swept blades per fan, hubs, 52 heatsink fins, a light bar at shade 1.2, PCIe bracket with ports and vents cut out, gold fingers at 1.15, power connector; tilted back 0.1 rad |
| `project:tenkaichi` | `padShape` | Controller outline in Bézier curves, buttons cut with `destination-out`, extruded |
| `project:portfolio` | `globeShape` | 9 parallels and 16 meridians (70%), a sparse surface, a tilted orbit ring, 18 bright edge-location clusters |
| `project:<other>` | `latticeShape` | Fallback: a 3 × 3 × 3 cube of cubes |
| `path` / `path:<id>` | `timelineShape` | A staircase, one step per job and degree in start order (width 0.95, first step 0.35 high, +0.5 each), with an emblem per step; the hovered step gets shade 1.8 and its emblem rises large above it |
| `writing` | `sheetsShape` | 3 to 7 sheets fanned around y, text rows as dense lines with gaps, frames brighter |
| `rain` | `puddleShape` | A disc on the floor, denser on rings every 0.45 |

### Variants that move only what changed

The path has one variant per hovered step. To make hover changes local, `timelineShape`:

- gives the stairs 72% of the points and draws exactly 22 000 candidates per step in every variant, so the stairs resample identically and never move (only the hovered step's shade changes);
- gives each emblem its own index range via `compose` and its own seed (`rng(900 + i)`), so a resting emblem is the same points in every variant;
- returns `mark` above the raised emblem for the leader line.

Result: hovering another step moves only the emblem that rises and the one that settles. Use the same pattern for any sculpture with hover states.

## The same morph on a 2D canvas (`src/scripts/cert-hologram.ts`, not mounted)

An earlier home used this to turn a small certification icon into a large mark without three.js. It shows the height-rank morph in closed form, useful when a page cannot afford WebGL:

- 1 500 points sampled from the icon and the code drawn on an offscreen canvas, sorted top to bottom.
- Per point: `delay = 0.7 · k/(N−1) + 0.3 · seed`; `p = clamp((progress − delay · (1 − 0.55)) / 0.55)`; cubic ease-in-out; an arc perpendicular to the path, `sin(πe) · min(60, len · 0.25)`, alternating sides; churn `sqrt(sin(πp)) · 14` px; a 0.6 px breathing once settled; glints on 3% of points.
- Drawn as pre-rendered radial-gradient sprites per color (`drawImage`), with `globalCompositeOperation = 'lighter'` on dark, and a soft radial patch of the page color behind the mark so it reads over the background.
