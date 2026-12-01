# Layout, type and the page over the scene

Files: `src/layouts/Stage.astro`, `src/components/StageCanvas.astro`, `src/styles/stage.css`, `src/views/Home.astro`, `src/views/ProjectsIndex.astro`, `src/components/Experience.astro`, `src/components/Education.astro`, `src/stage/tracker.ts`, `leader.ts`, `marker.ts`, `page.ts`.

## Tokens (stage pages are dark only)

```css
:root {
  --bg: #0c0c0d;  --surface: #131315;
  --fg: #ececea;  --muted: #9a9a93;  --faint: #5e5e57;
  --line: #242427;
  --accent: #8197ff;  --ok: #3ccf7a;  --wip: #e8b85a;
  color-scheme: dark;
}
@theme inline {           /* Tailwind 4: tokens become utilities (bg-bg, text-muted, border-line…) */
  --color-bg: var(--bg); /* … one per token */
  --font-sans: "Wremena", "Iowan Old Style", Georgia, serif;
  --font-display: "Eczar Variable", Georgia, serif;
  --font-mono: "JetBrains Mono Variable", ui-monospace, SFMono-Regular, monospace;
  --font-rounded: "M PLUS Rounded 1c", ui-sans-serif, system-ui, sans-serif;
}
```

`<html data-theme="dark">`, `<meta name="theme-color" content="#0c0c0d">`, `::selection` inverts fg/bg, `:focus-visible` is a 2 px accent outline offset 3 px. The blog (`Base.astro`, `global.css`) has a light theme too (`--bg: #f5f5f2`, `--accent: #2b50f0`); the hall reads whichever is active.

## Type

| Role | Font | Where |
| --- | --- | --- |
| Titles (`h1`–`h3`) | Eczar Variable, bold, `tracking-tight` | name, section titles, project titles |
| Running text | Wremena Light (mapped to weight 400) once its files ship; until then the fallback Iowan Old Style / Georgia, with no `@font-face` for it (README has the rules) | pitch, summaries |
| Labels, nav, buttons, readouts | JetBrains Mono | `.label`: 0.75rem, `letter-spacing: 0.02em`, `--muted` |
| Lists tied to sculptures | M PLUS Rounded 1c (latin subset 400/500/700) | certifications, experience, education, project facts |

`font-variant-ligatures: none`, `-webkit-font-smoothing: antialiased`, `text-rendering: optimizeLegibility`.

Scale in use:

- Hero name: `text-5xl sm:text-7xl 2xl:text-8xl`, `leading-[0.95]`, `font-bold tracking-tight`.
- Hero pitch: `text-2xl sm:text-3xl 2xl:text-4xl`, `leading-snug`, `max-w-[34ch]`, muted, with the key phrase in Eczar semibold `text-fg`.
- Section titles: `text-3xl sm:text-4xl`. Project titles on the home: `text-4xl sm:text-5xl leading-tight`.
- Body in project blocks: `text-lg leading-relaxed text-muted`; facts and story: `text-[15px]`.
- Role line and certifications under the name: `font-mono text-sm sm:text-base` muted, then `text-xs` faint.

## Spacing and columns

The column (`.wrap`) grows with the screen so text does not float in empty space on wide monitors:

| Viewport | max-width | side padding |
| --- | --- | --- |
| < 640 px | 72rem | 1rem |
| ≥ 640 px | 72rem | 1.5rem |
| ≥ 1280 px | 80rem | 2.5rem |
| ≥ 1536 px | 102rem | 3.5rem |

Sections (home):

| Block | Height / padding | Text width |
| --- | --- | --- |
| Hero (`cloud`) | `min-h-[86svh]`, centered; inner `pt-24 pb-12` | `max-w-xl 2xl:max-w-2xl` |
| Certifications | `py-24 sm:py-32`, `scroll-mt-20` | `max-w-md xl:max-w-lg 2xl:max-w-xl`; rows `py-4`, `border-t border-line last:border-b`, icon in a `size-9` box |
| Path | `pt-4 pb-24 sm:pt-8 sm:pb-32`, lists `space-y-12` | `max-w-lg xl:max-w-xl 2xl:max-w-2xl` |
| Each project | `min-h-svh`, centered, `py-24` | `md:w-1/2 lg:w-[46%] 2xl:w-[42%]`, alternating sides (`md:ml-auto` when the sculpture is on the left) |
| Writing | `py-24 sm:py-32` | `md:ml-auto md:w-[58%] 2xl:w-1/2` (sculpture on the left) |
| Contact (`rain`) | `min-h-[85svh]`, content at the bottom, `pb-10` | full column |

Vertical rhythm inside a block: label → title `mt-3`/`mt-4`, title → text `mt-4`/`mt-5`, text → actions `mt-8`/`mt-10`; facts and story separated by `border-t border-line pt-5` and `mt-6`.

Why these widths: the camera puts the sculpture's axis at 28% or 72% of the screen ([stage.md](stage.md), "Framing beside the text"), so a text column of 42 to 50% on the other side never overlaps its core, and the post scrim covers exactly that half. One block per screen height (`min-h-svh`) for projects gives each sculpture its own scroll stop.

Buttons: primary `rounded-md bg-fg px-3.5 py-2 text-sm font-medium text-bg hover:opacity-85`; secondary `rounded-md border border-line bg-bg/70 px-3.5 py-2 text-sm backdrop-blur-sm hover:border-faint`. Arrows `↓ ↗ →` as text.

Header: fixed, `h-16`, mono `text-sm`; under it a `fixed h-24 bg-linear-to-b from-bg from-40% via-bg/85 to-transparent` band so content scrolling under the bar fades into the page instead of colliding with it.

## Text over the scene

Three layers, no panels:

1. **Halo** on every text container over the canvas:
   ```css
   .over-scene {
     text-shadow: 0 0 1px var(--bg), 0 0 4px var(--bg), 0 0 10px var(--bg), 0 0 22px rgb(12 12 13 / 0.9);
   }
   ```
2. **Scrim** in the post chain, darkening the text half by up to 42% ([stage.md](stage.md)).
3. **Mobile mask** on the canvas wrapper, where text scrolls over the sculpture:
   ```
   max-md:mask-[linear-gradient(to_bottom,rgb(0_0_0/0.62)_0%,rgb(0_0_0/0.55)_34%,rgb(0_0_0/0.26)_58%,rgb(0_0_0/0.26)_100%)]
   ```
   The sculpture in the top third stays fairly bright; the lower part, where you read, drops to 26%.

## Canvas mount

```astro
<div aria-hidden="true" class="pointer-events-none fixed inset-0 -z-10 max-md:mask-[…]">
  <canvas data-stage class="size-full opacity-0 transition-opacity duration-[800ms]"></canvas>
  <div data-stage-labels class="absolute inset-0 overflow-hidden"></div>
</div>
```

Fixed behind everything, never takes pointer events (the engine listens on `window`), hidden from assistive tech. `data-stage-labels` holds the leader line.

## The DOM contract

Each block that drives the stage carries:

- `data-shape`: the sculpture id, `kind[:a[:b]]` (`cloud`, `cert:kubernetes:CKA`, `path:wttj`, `project:fissure`, `writing`, `rain`).
- `data-side`: where the sculpture stands relative to the text: `right`, `left` or `center`.
- `data-label`: the readout text at the end of the leader line.
- `data-timeline` on the path section: the steps as JSON (id, lane, start, end, emblem).

Lists whose entries each have a sculpture: `data-marker` on the wrapper (gets the hover dot), `data-hover-list` on the `ul`, `data-hover-group` to dim several lists together, `data-marker-anchor` on the element the dot should line up with.

Reveal hooks: `data-reveal` (fade up), `data-split` (title lines slide up), `data-scramble` (codes decode).

## Tracker (`tracker.ts`)

```ts
current(): Target {
  if (hovered?.el.getClientRects().length) return hovered;       // a hovered or focused LI wins
  const mid = innerHeight * 0.5;
  // among visible blocks: distance from the middle line to the block, 0 when the line crosses it;
  // ties go to the smaller block (a row inside its section) via r.height * 1e-4
}
```

Only `LI` blocks take over on `pointerenter`/`focusin`; whole sections are chosen by scroll. Hidden blocks (`getClientRects().length === 0`, e.g. filtered projects) are skipped, so the projects filter and the stage agree.

## Leader line (`leader.ts`)

A 1 px SVG polyline `rgb(231 233 237 / 0.45)` from a point on the sculpture, up 38 px at 45°, then 120 px out toward the screen edge, ending on a `.label .over-scene` readout 10 px further.

- The start point lives in the sculpture's own space and is mapped every frame through its spin and slide, then projected with the camera.
- Modes: `instant` (first frame, reduced motion); `redraw` (new sculpture): retract over 0.28 s `power2.in`, wait 0.35 s, decode the new text with ScrambleText (0.7 s, chars `▪▫/\_<>01#`), draw out over 0.75 s `power3.out`; `slide` (another entry of the same list): the line stays and glides to the new point in 0.9 s.
- Flips direction if the readout would cross the screen edge (16 px margin). Label opacity is `drawn × 1.4 − 0.4`, so it appears after the line.
- Hidden below 900 px.

## Hover dot (`marker.ts`)

One dot (radius 3.2 px) in the left margin, 18 px from the text, level with the hovered entry's first line (capped at 48 px line height). Moving to another entry, it does not slide: its head leaves on a fast spring (k 150, c 21) along a cubic arc that bulges into the margin (`min(64, |dy| · 0.35 + 8)` px), its tail follows on a slower one (k 105, c 18) 50 ms later, so it stretches into a curved drop drawn as overlapping discs (35% radius at the tail to 100% at the head). When the tail lands, a kick (+9) on the size spring (k 240, c 14) makes it wobble. Leaving the list waits 140 ms (so moving between rows does not count), then the dot shrinks away. Drawn on a 2D canvas prepended to the group, DPR capped at 2, ink from `--fg`. Mouse only: `(hover: hover) and (pointer: fine)`.

Siblings step back in CSS:

```css
@media (hover: hover) {
  [data-hover-list] > li > * { transition: opacity 350ms; }
  [data-hover-group]:has([data-hover-list] > li:hover) [data-hover-list] > li:not(:hover) > *,
  [data-hover-list]:has(> li:hover) > li:not(:hover) > * { opacity: 0.42; }
}
```

The dimming goes on the children because the `li`'s own opacity belongs to the reveal animation.

## Page choreography (`page.ts`)

```ts
gsap.registerPlugin(ScrollTrigger, SplitText, ScrambleTextPlugin);
// Smooth scroll on GSAP's ticker so ScrollTrigger and the stage read the same scroll
const lenis = new Lenis({ lerp: 0.09, wheelMultiplier: 0.9, anchors: { offset: -64 } });
lenis.on('scroll', ScrollTrigger.update);
gsap.ticker.add((time) => lenis.raf(time * 1000));
gsap.ticker.lagSmoothing(0);
```

| Hook | Animation | Trigger |
| --- | --- | --- |
| `[data-reveal]` | from `opacity 0, y 18` over 1.1 s `power3.out` | `top 92%`, once |
| `[data-split]` | `SplitText` lines with `mask: 'lines'`, `yPercent: 105` → 0 over 1.4 s `expo.out`, stagger 0.09 | `top 88%`, once, after `document.fonts.load('700 1em "Eczar Variable"')` (capped at 1.5 s, not `document.fonts.ready`, which also waits for the mono and rounded faces), `autoSplit: true` so lines re-split on resize or a late font |
| `[data-scramble]` | ScrambleText over 0.9 s, chars A–Z 0–9 | on entry (`top 92%`) and on hover of its link |

The engine loads last: `requestIdleCallback(…, { timeout: 1200 })` (or `setTimeout 300`), then `import('./engine')`. A failed import (no WebGPU, no WebGL) is caught and the page stays as it is.

No-JS and failure safety in CSS:

```css
.js [data-reveal] { opacity: 0; }
.js [data-split] { visibility: hidden; }
/* if the page script never runs, show everything after 2.5 s */
.js:not(.page-ready) :is([data-reveal], [data-split]) { animation: page-failsafe 0.6s 2.5s forwards; }
```

The `js` class is set by an inline script in `<head>`; `startPage()` adds `page-ready`. Under reduced motion, reveals are shown at once, Lenis is off, and CSS durations drop to 0.01 ms.

Load order, for a fast first paint: `<head>` preloads the Eczar latin WOFF2 (`?url` import in `Stage.astro`) since the titles wait for it, and the `module-preload` integration (`integrations/module-preload.mjs`) adds a `<link rel="modulepreload">` for every chunk a page's scripts import statically (page, GSAP, Lenis), so they download with the HTML instead of one round trip at a time. `page.ts` calls `import('./engine')` at once, so three.js downloads alongside the fonts, and only `startStage` waits for idle.

## Projects page specifics

`ProjectsIndex.astro` makes each project an `li` of a `data-hover-list` (so hovering a project changes the sculpture without a room dip). A tag filter hides rows with `hidden` inside `document.startViewTransition` when available; the tracker skips hidden rows. Titles carry `view-transition-name: project-<slug>`, matching the project page. Cross-document view transitions need `@view-transition { navigation: auto; }` on both pages: `global.css` (Base pages) declares it, `stage.css` does not, so the title morph only runs if you add it there too.
