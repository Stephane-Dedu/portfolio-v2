---
name: sdedu-3d
description: How the 3D of sdedu.cloud is built, with every value that makes the look (light, bloom, fog, grain, camera, spacing, type, motion). Covers the particle stage behind the home and projects pages (three/webgpu + TSL) and the datacenter hall behind the blog (three WebGL + GLSL). Use when rebuilding that 3D in another project, adding or changing a sculpture, section or rack, tuning the light or the layout over the scene, or debugging either scene.
---

# sdedu.cloud 3D

Two scenes, both decorative layers under plain HTML:

- **The stage** (`/`, `/projects`, and `/fr/...`): one fixed full-screen canvas. 16k particles on phones, 65k to 98k on desktop, form a **sculpture** for the block being read (a cumulus, certification marks, a staircase of the path, a GPU, a globe, sheets, a puddle) in a dark room: reflective floor with a grid, an LED ceiling panel, a raymarched **shaft** of light, dust in it. `three/webgpu` + TSL: WebGPU when available, WebGL 2 otherwise, same code.
- **The hall** (`/blog`): a datacenter aisle, one rack per post. Scrolling the list walks the camera down the aisle; hovering a post lights its rack from above and pulls its tag out of the door as points. Classic `three` (`WebGLRenderer`, GLSL `ShaderMaterial`s, `EffectComposer`). Follows the light/dark theme.

## Source of truth

The code is the authority; the reference files explain it and carry the numbers. Read the file before changing or copying it. Paths are relative to the portfolio repo (`Stephane-Dedu/portfolio-v2`, public).

| File | Role |
| --- | --- |
| `src/stage/engine.ts` | Renderer, camera rig and poses, post chain, quality **governor**, intro and change timelines, reduced motion |
| `src/stage/world.ts` | The room: floor (grid, mirror, rings), LED ceiling, shaft, dust |
| `src/stage/particles.ts` | Compute step (springs, morph, rain, pointer), sprite shading |
| `src/stage/shapes.ts`, `src/stage/timeline.ts` | Sculpture generators and the toolkit to write new ones |
| `src/stage/tracker.ts`, `leader.ts`, `marker.ts`, `page.ts` | Which block drives the stage, the leader line readout, the hover dot, page choreography |
| `src/layouts/Stage.astro`, `src/components/StageCanvas.astro`, `src/styles/stage.css` | Layout, canvas mount, tokens and text-over-scene CSS |
| `src/views/Home.astro`, `src/views/ProjectsIndex.astro` | The DOM contract in use (`data-shape`, `data-side`, `data-label`) |
| `src/components/datacenter/*` | The hall: `scene.ts`, `materials.ts`, `layout.ts`, `glyphs.ts`, `Datacenter.tsx` |
| `src/views/BlogIndex.astro`, `.dc-mask` in `src/styles/global.css`, `src/scripts/prefetch-hall.ts` | Hall mount, masks, chunk prefetch |

When the working directory is not that repo, fetch the files from GitHub. The skill was written against commit `e25cfa89fbb5452d321a11908ede1b3eacbe371a`; read that version when the numbers below must match, `main` for the latest:
`gh api "repos/Stephane-Dedu/portfolio-v2/contents/<path>?ref=e25cfa89fbb5452d321a11908ede1b3eacbe371a" -H "Accept: application/vnd.github.raw"`.

Locked versions: three 0.187.0, gsap 3.15.0 (SplitText and ScrambleText ship in the free package), lenis 1.3.27, astro 7.4.1, tailwindcss 4.3.3, react 19.3.1. TSL moves fast between three releases: on another version, check `RenderPipeline`, `reflector`, `instancedArray`, `bloom` against that version's examples before copying.

## The look, as rules

Every value in the reference files serves one of these. Keep them when changing anything.

1. **One color for the void.** `#0c0c0d` is the page, the scene background, the fog color and what the text halo is made of, so the canvas has no edge.
2. **Cool light, one source.** Everything is blue-white (LEDs `0.93, 0.95, 1`, shaft `0.5, 0.58, 0.76`, rim `0.42, 0.55, 1`). Warm or saturated color only comes from data: certification brand tints, status dots.
3. **Light is faked, bloom is earned.** The stage has no three.js lights. Sculptures are shaded in their own shader; only what **runs hot** (a value pushed past 1, bloom threshold 0.9) glows: lit LED cells, glints, points in flight.
4. **Text over the scene, no panels.** The sculpture is panned into the half without text, a **scrim** darkens the text half in post, and the copy carries a `text-shadow` halo in the page color (`.over-scene`).
5. **Everything moves through eased levers.** GSAP tweens uniforms and a `lever` object; the frame loop reads them. Continuous follow uses frame-rate independent easing `1 - exp(-rate * dt)`.
6. **The height-rank morph.** Every point cloud is sorted by height, so point k of one shape flies to point k of the next, the top leaves first with some randomness, and morphs flow instead of scrambling. Stage, hall glyphs and the 2D hologram all use it.
7. **Enhancement only.** HTML is complete without JS or a GPU; the 3D code downloads with the page but starts only when the page is idle; `prefers-reduced-motion` gets one settled still frame and no loop; a governor trades resolution, mirror and bloom for frame rate.

## Rebuild the stage in another project

Do the steps in order; each ends on something you can see.

1. **Dependencies and layout.** Install `three`, `gsap`, `lenis` (and the fonts). Build the dark layout, tokens and `.wrap` column from [reference/layout-and-type.md](reference/layout-and-type.md). Done when the page reads correctly with JS disabled.
2. **Mount and contract.** Add the fixed canvas (`StageCanvas.astro`) and tag each block with `data-shape`, `data-side`, `data-label`. Port `tracker.ts` and log `tracker.current()` on scroll. Done when the logged target changes block by block and a hovered `li` wins.
3. **Page choreography.** Port `page.ts` (Lenis on the GSAP ticker, reveals, SplitText titles once Eczar is in, engine chunk imported at once and started at idle). Done when titles slide up out of their masks and the engine chunk downloads in parallel with the fonts, not after them.
4. **Engine skeleton.** Port `engine.ts` with the renderer, background, fog, camera rig and post chain from [reference/stage.md](reference/stage.md), with an empty scene. Done when the canvas fades in, `canvas.dataset.backend` reads `webgpu` (or `webgl2` with `?webgl`), and vignette and grain show.
5. **The room.** Port `world.ts` from [reference/room-and-light.md](reference/room-and-light.md). Done when the intro lights the ceiling cell by cell, the shaft fills and the floor grid draws out from the center.
6. **Particles and sculptures.** Port `particles.ts` and `shapes.ts` from [reference/particles-and-shapes.md](reference/particles-and-shapes.md). Done when scrolling through every block morphs top first, the pointer parts the points, and the hero cloud rains.
7. **Readouts.** Port `leader.ts` and `marker.ts`. Done when a 45° leader line names each sculpture (screens 900 px and wider) and the dot flows between hovered entries.
8. **Verify** with the checklist below.

## Add a sculpture to this site

1. Write a generator `(n: number) => Shape` in `shapes.ts` (or its own file) following the shape contract in [reference/particles-and-shapes.md](reference/particles-and-shapes.md): n points, base at y = 0, about 3 units tall, centered on x/z, finished through `Cloud.finish` so it is sorted by height, shade 0 to 1 (above 1 runs hot).
2. Register it: a project goes in `PROJECTS` keyed by its content slug; a new kind gets a `case` in `buildShape`.
3. Put `data-shape="<kind>:<id>"`, `data-side` and `data-label` on the block. A new kind also needs a camera pose in `POSES` and a decision in `Stage.step`: round shapes turn, flat ones only sway so they stay legible.
4. Optional: `focus` to slide a long shape so its interesting part sits under the shaft, `mark` to start the leader line somewhere other than the top, a brand color in `BRAND`.
5. Verify. Done when the morph into and out of it flows top first with no point crossing the whole frame, it reads from the pose at 1280 px and at 390 px, and the leader starts on it.

For the hall, a post gets its rack automatically from the blog collection; a new tag pictogram is a `Draw` in `glyphs.ts` keyed in `PICTOGRAMS` ([reference/datacenter-hall.md](reference/datacenter-hall.md)).

## Verify

In the portfolio repo (elsewhere, the same checks on the equivalent pages):

- `npm run build` passes (it type-checks the TSL code).
- Start the dev server with `astro dev --background` (see `AGENTS.md`), then on `/`:
  - `canvas[data-stage]` has `data-backend` and `data-particles`; `/?webgl` gives `webgl2` and looks the same.
  - Scroll top to bottom: every `data-shape` block forms its sculpture after a short beat (140 ms), the room dips and the floor rings on each change, moving between entries of one list does not dip.
  - Hovering a certification tints the mark in its brand color; hovering a path entry raises its emblem over its step.
  - Width 390 px: sculpture in the top third, no leader line, text readable through the mask.
  - DevTools "Emulate prefers-reduced-motion": a still frame that updates on scroll, no animation loop.
- On `/blog`: each hover lights a beam and assembles the tag; switching theme gives the light look (no bloom, no mirror).

## Reference

- [reference/stage.md](reference/stage.md): renderer, camera rig, poses and framing, post chain (bloom, vignette, scrim, grain), governor, intro and change timelines, reduced motion.
- [reference/particles-and-shapes.md](reference/particles-and-shapes.md): compute step, morph, rain, pointer, sprite shading; the shape contract and toolkit; the 2D canvas variant of the morph.
- [reference/room-and-light.md](reference/room-and-light.md): floor, LED ceiling, raymarched shaft, dust, and the full light and color table.
- [reference/layout-and-type.md](reference/layout-and-type.md): tokens, fonts, spacing and column widths, text over the scene, the DOM contract, tracker, leader line, hover dot, reveals and smooth scroll.
- [reference/datacenter-hall.md](reference/datacenter-hall.md): the blog hall: lens, camera walk, per-rack state texture, wireframe and LED shaders, beams, glyph morph, packets, floor and mirror, theming, adaptive quality, masks and loading.
