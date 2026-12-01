# The datacenter hall (`src/components/datacenter/`)

Behind `/blog`. Classic three.js (`three`, not `three/webgpu`): `WebGLRenderer`, hand-written GLSL `ShaderMaterial`s, `EffectComposer`. It predates the stage and follows the site theme (light and dark), which the stage does not.

| File | Role |
| --- | --- |
| `layout.ts` | Floor plan in meters, deterministic `hash`, rack filling, packet routes |
| `scene.ts` | `DatacenterScene`: geometry builders, lights, post, camera walk, per-rack state, loop, theme |
| `materials.ts` | Every custom shader: wires, LEDs, beams, wall wash, dust, glyphs, packets, floor patch, mirror, finish pass |
| `glyphs.ts` | Tag pictograms and text sampled into point clouds |
| `Datacenter.tsx` | React island: boots the scene when idle, disposes it on unmount |

## Floor plan

The aisle runs along −z: a distance `d` down the aisle is `z = −d`, so the camera walks forward as `d` grows.

| Constant | Value | |
| --- | --- | --- |
| `AISLE_X` | 1.8 | rack fronts at x = ±1.8 (a 3.6 m cold aisle) |
| `RACK_W` × `RACK_D` × `RACK_H` | 0.75 × 1.2 × 2.3 | |
| `PITCH` | 1.15 | one rack every 1.15 m |
| `TILE` | 0.6 | raised-floor tile |
| `VENT_X` | 1.2 | perforated tiles between 1.2 and the rack fronts |
| `U`, `U_BASE`, `RACK_U` | 0.0445, 0.1, 47 | real rack units |
| `TRAY_Y`, `TRAY_X` | 3.3, 2.18 | overhead cable trays |
| `FLOOR_HALF` | 5.4 | |
| `MIN_SLOTS`, `HALL_START` | 14, −8 | |

`BlogIndex.astro` gives post i the side `i % 2 === 0 ? 1 : −1` and slot `2i` (every other slot, alternating sides), a name `rack-b01`/`rack-a03`, and its first tag. `Hall` fills both sides with `max(14, lastSlot + 6)` slots; racks without a post get a kind from a hash (42% gpu, 38% compute, 20% storage). `fillRack` racks equipment from the top like a real rack: switches, then GPU nodes (6U, 3 or 4 of them), 1U/2U servers with gaps, or storage shelves and JBODs.

`hash(a, b, c)` is an integer hash: the hall is identical on every visit.

## Lens and camera walk

```ts
const f = Math.min(h * 0.7, w * 1.1);     // focal length in CSS px
const oy = h * 0.31;                      // horizon at 31% from the top
const fullH = 2 * (h - oy);
camera.fov = 2 * atan(fullH / 2 / f) / DEG;
camera.aspect = w / fullH;
camera.setViewOffset(w, fullH, 0, fullH / 2 - oy, w, h);   // off-center lens: horizon high, floor large
```

The camera stands at eye height 2.6, pitched −7°, rotation order `YXZ`. Its distance in front of the target rack is computed from the text column, so the lit rack frames the column whatever the width:

```ts
const half = columnWidth / 2;  const margin = w / 2 - half;  const wide = w >= 1024 && margin > 140;
focusDistance = (f * AISLE_X) / (wide ? half + margin * 0.5 : w * 0.36);    // hovered
restDistance  = (f * AISLE_X) / (wide ? half + margin * 0.08 : w * 0.26);   // reading
```

- **Reading index**: a continuous index from the post crossing 45% of the viewport (`READ_LINE`), interpolated between post centers, so the walk follows the scroll smoothly. Post i stands at slot 2i: target `camD = rackCenter(index · 2) − distance`, eased at rate 3 (2.6 when hovering).
- **Pointer**: yaw up to 2.4°, pitch 1.4° around −7°, both shaped `v(0.5 + 0.5v²)`; roll banks into fast horizontal moves, `tanh(vx / 2) · 0.8°`; a lateral sway `sin(0.23t) · 0.04` m.
- **Arrival**: a reveal front sweeps down the aisle over 2.8 s, `front = camD − 1 + 44 · reveal^2.2`; lines and LEDs behind it draw in with a bright edge (`reveal()` in `COMMON`).

## Per-rack state in a texture

`glow`, last data pulse time, last power surge time and `morph` for every rack live in an `n × 1` RGBA float `DataTexture` (nearest filtering), rewritten every frame. Any shader looks up its rack by index:

```glsl
vec4 rackState(sampler2D tex, float rack) {
  return rack < 0. ? vec4(0., -10., -10., 0.) : texelFetch(tex, ivec2(int(rack), 0), 0);
}
```

Every vertex carries an `aRack` attribute (−1 for hall structure). One draw call per material for the whole hall, and hover state still reaches each rack. `glow` is 1 for the hovered post's rack, 0.35 for the post being read, eased at rate 6; `morph` (tag out of the door) is 1 on hover, or on the read post on touch screens.

## Wireframe (`wireMaterial`)

The hall is drawn mostly in lines: trays and rungs, containment rails, columns, rack frames, side panels with vent slots, mounting rails, unit edges, fans of GPU nodes, cables over the rack tops. One `LineSegments` with per-vertex `aRack` and `aLayer`.

Layers, each with alpha at rest (light theme / dark theme), when lit, fog start and end:

| Layer | Rest light | Rest dark | Lit | Fog |
| --- | --- | --- | --- | --- |
| 0 floor | 0.2 | 0.26 | 0.3 | 2.5 to 19 |
| 1 overhead | 0.22 | 0.26 | 0.85 | 2.5 to 18 |
| 2 rack frame | 0.45 | 0.5 | 1 | 3 to 22 |
| 3 rack detail | 0.3 | 0.36 | 0.85 | 1.5 to 10 |
| 4 pillars | 0.16 | 0.2 | 0.16 | 4 to 24 |

- Long runs are cut into 1.2 m pieces so fog and fades, computed per vertex, follow the line.
- **Near fade**: lines close to the lens fade out instead of slicing through it (`smoothstep(1, 2.8, depth)`, relaxed to `0.25..1.5` for a lit rack).
- When anything is hovered, everything else dims by 40%.
- Lines sit 4 mm proud of the doors and the rack bodies use `polygonOffset` so lines win the depth test.

## LEDs (`ledMaterial`)

`Points` with a kind per LED: 0 status, 1 GPU activity, 2 switch port, 3 light strip (columns, cove lights, row heads). Blink rate 0.35 / 2.5 / 7 Hz with duty 0.8 / 0.55 / 0.45, jittered per LED from its seed; a lit rack pushes the duty toward 0.95. A data packet arriving sweeps the rack's LEDs top-down, a power surge bottom-up (a 0.09-high band moving at 1.7 and 1.4 rack heights per second). Strips breathe slowly with a wave down the hall: `0.4 · (0.75 + 0.25 · sin(0.7t + 0.35z))`. Status LEDs use `--ok`, the rest `--accent`.

Point size for every `Points` material in the hall: `gl_PointSize = clamp(uScale · size / depth, min, max) · uDpr` with `uScale` = the focal length in CSS px, so a point has a real-world size and stays crisp across DPRs.

## Beams over the posts

Each post's rack gets a luminaire at `(side · 1.02, 3.22)` aimed at the foot of its door `(side · 1.74, 0)`, and a raymarched cone:

- The mesh is the cone's bounding box with the apex at the origin and the axis along −y; the camera position is transformed into the beam's local space each frame (`worldToLocal`) and the fragment shader marches 8 jittered steps (interleaved gradient noise + frame) across the box.
- Cone radius 0.07 at the apex to 0.62 at the floor, density 1.6, falloff `smoothstep(0, 0.04, h) · (1 − h)^1.2`, vertical value-noise streaks drifting down, cut by a world-height fade at the floor.
- `BackSide`, no depth test, additive in dark: visible from inside the box.
- 420 motes per beam in the beam's cylindrical coordinates (height, angle, radius fraction), falling slowly, only visible inside it, energy following the beam level.
- Beam level eases to `rest + glow · span` (dark: 0.1 + 0.75; light: 0.05 + 0.3).
- **Three real `SpotLight`s** (angle 0.55, penumbra 1, decay 2) jump to the three brightest beams so doors and the floor under them actually light up (peak intensity 22 dark, 7 light). Fake volume plus a few real lights is the cheap combination.

## The tag out of the door (`glyphMaterial`, `glyphs.ts`)

1 600 points per post. At rest they sit on the rack door at random heights (like light through perforations), sorted top to bottom. The tag (a pictogram per family, `wheel` for kubernetes/k8s/helm, `cloud` for aws/gcp/azure, `layers` for terraform/iac, `shield` for security, `loop` for devops/cicd, `chip` for gpu/llm, then the tag in bold mono) is drawn on a 256² canvas, sampled into points, placed over the front edge of the rack turned toward the camera, and sorted top to bottom too. The morph is closed-form in the vertex shader:

```glsl
float delay = mix(aSeed, 1. - aOrder, .75);                    // top first, a little random
float p = clamp((uMorph - delay * (1. - .45)) / .45, 0., 1.);  // each point flies for 45% of the morph
float e = p < .5 ? .5 * pow(2. * p, 3.) : 1. - .5 * pow(2. - 2. * p, 3.);
vec3 pos = mix(position, aTo, e);
pos += sin(3.14159 * e) * mix(.4, 1., aSeed) * (uAisle * .55 + vec3(0., .15, 0.));   // bow out into the aisle
pos += (vnoise3(pos * 2.3 + t) - .5) * .7 * sqrt(sin(3.14159 * p));                  // churn in flight
pos.y += e * sin(uTime * 1.3 + aSeed * 40.) * .006;                                   // formed: breathes
```

Plus twinkle and 4% glints at 12 Hz. `uMorph` eases up at rate 1.6 and down at 2.4. The glyph points wait for the mono font (`document.fonts.load`, 1.5 s timeout).

## Packets

Data packets run along the overhead tray, down the drop, over the rack top to its front; power runs under the raised floor from the wall or up the aisle. Each packet is a polyline walked by arc length: a comet trail of 7 line segments over 0.9 m with fading alpha, and a bright head point. Ambient traffic picks racks 1.5 to 18 m ahead of the camera every 0.25 to 0.8 s, power every 0.3 to 0.8 s; a hovered rack gets a hot packet every 0.85 s. Max 40 packets, buffers preallocated, `setDrawRange` each frame. Arrival writes the pulse or surge time into the rack texture, which triggers the LED sweep.

## Floor, walls, mirror

- **Floor**: a `MeshStandardMaterial` patched with `onBeforeCompile` to add 0.6 m tile joints (fwidth-antialiased, faded before moiré), perforated tiles in the cold aisle (round holes on a 7 × 7 grid per tile, in front of racks), and a scan line rolling down the aisle. In dark, the pattern is added as emission in the accent color; in light, it darkens the diffuse color like ink.
- **Walls** behind the building columns, Lambert, with a soft additive **wash** around each column's LED strip (`exp(−|u − 0.5| · 9)` across, fading at top and bottom).
- **Mirror**: `Reflector` at 0.35 of the drawing buffer, added on top of the floor (transparent, additive, `depthWrite: false`) with a custom shader: 8-tap blur whose radius grows with distance (1.5 to 4 texels, stretched 2.2× vertically in the mirror texture, which is along the aisle on screen, so reflections smear into streaks like on a real raised floor), Fresnel weight, fog. Its `onBeforeRender` is wrapped to hide the floor, the walls and the beams during the mirror pass: the beams are raymarched for the real camera and would be wrong in the mirror.

## Post and theme

```ts
renderer.toneMapping = NoToneMapping;  renderer.outputColorSpace = SRGBColorSpace;
scene.fog = new Fog(bg, 2.5, 21);
composer = new EffectComposer(renderer, new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4 }));
composer.addPass(new RenderPass(scene, camera));
composer.addPass(new UnrealBloomPass(new Vector2(256, 256), 0.85, 0.55, 0.82));
composer.addPass(new OutputPass());
composer.addPass(new ShaderPass(FinishShader));
```

The finish pass runs after `OutputPass`, in display space: chromatic fringe growing with r² (0.003 dark, 0.0015 light), a vignette that fades toward the **page color** (`uBg`, set straight from the CSS token since the pass is display-referred) rather than black, and 24 fps grain weighted toward midtones (0.035 dark, 0.018 light).

Colors come from the CSS tokens (`readPalette()` in `src/lib/palette.ts`), re-read by a `MutationObserver` on `data-theme`:

| | Dark | Light |
| --- | --- | --- |
| Blending of light materials | additive | normal (light painted over paper) |
| Rack bodies | bg → ink 6%, metalness 0.35, roughness 0.55 | bg → ink 3.5%, matte |
| Hemisphere light | accent-tinted, 0.35 | white, π × 1.02 (returns the albedo) |
| Rim (directional from the far end) | 0.5 | 0.08 |
| Wire gain / LED gain | 1.6 / 3.2 | 1 / 1 |
| Mirror, bloom | on | off |

## Adaptive quality

Counts frames slower than 1/40 s (decaying by 0.5 on fast frames); at 45, steps down: mirror off, then bloom off, then DPR × 0.8 per step down to 0.6. Max DPR at start: `min(devicePixelRatio, w < 768 ? 1 : 1.5, sqrt(2.6e6 / (w · h)))`, a pixel budget of 2.6 M.

## Loading, layout, lifecycle

```astro
<section class="relative isolate pb-24">
  <div aria-hidden="true" class="pointer-events-none absolute inset-0 -z-10 overflow-clip">
    <div class="dc-mask sticky top-0 h-dvh">
      <Datacenter client:only="react" posts={racks} />
    </div>
  </div>
  <div data-dc-column class="text-halo mx-auto max-w-[40rem] px-4 pt-14 sm:px-6 sm:pt-20">…</div>
</section>
```

- `sticky top-0 h-dvh` inside an absolute layer keeps the hall in view while the list scrolls; `overflow-clip` (not `hidden`) contains it without breaking sticky.
- `.dc-mask` (in `global.css`): on phones a vertical fade (60% → 34% → 28% → 0); from 640 px, full strength beside the column, 42% behind it, with the transition stepping at `50% ± 18.5rem`, `20.5rem`, `24rem`, `28rem`, intersected with a top/bottom fade (12% / 88%).
- The column is centered (`max-w-[40rem]`) over the far end of the aisle; the racks frame it on both sides. Posts are `[data-dc-post]` links; each shows its rack name with an arrow toward its side.
- `Datacenter.tsx` boots in `requestIdleCallback` (800 ms timeout), `compileAsync` before the first frame, fades the canvas and labels in over 1 s, and `destroy()` disposes every geometry, material, the texture, mirror, composer and renderer. `webglcontextlost` stops the loop.
- Rendering stops when the canvas is off screen, the tab is hidden, or reduced motion is on (then a still frame is drawn on scroll, hover and theme change).
- Rack labels are HTML spans projected each frame, sized by depth (9 to 12.5 px) and clamped inside the screen.
- `src/scripts/prefetch-hall.ts` (run from every Base page) fetches the blog HTML when idle, finds the island's `component-url` and adds a `<link rel="prefetch" as="script" crossorigin="anonymous">` for it, skipped on Save-Data or 2G/3G. Opening the blog then starts from cache; `crossOrigin` matches the module request so the cache entry is reused.
