// Page choreography for the overhauled pages: smooth scroll, text reveals, and the 3D stage
// loaded once the page is idle. Everything here is an enhancement: without it the content
// is all there and readable.

import { gsap } from 'gsap';
import { ScrambleTextPlugin } from 'gsap/ScrambleTextPlugin';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';
import Lenis from 'lenis';
import { attachMarker } from './marker';

gsap.registerPlugin(ScrollTrigger, SplitText, ScrambleTextPlugin);

const idle = (run: () => void) =>
  'requestIdleCallback' in window ? requestIdleCallback(run, { timeout: 1200 }) : setTimeout(run, 300);

export function startPage() {
  document.documentElement.classList.add('page-ready');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Smooth scroll on gsap's ticker, so ScrollTrigger and the stage read the same scroll
  let lenis: Lenis | null = null;
  if (!reduce) {
    lenis = new Lenis({ lerp: 0.09, wheelMultiplier: 0.9, anchors: { offset: -64 } });
    lenis.on('scroll', ScrollTrigger.update);
    gsap.ticker.add((time) => lenis?.raf(time * 1000));
    gsap.ticker.lagSmoothing(0);
  }

  if (reduce) {
    gsap.set('[data-reveal], [data-split]', { opacity: 1, visibility: 'visible' });
  } else {
    // Blocks rise in as they enter
    gsap.utils.toArray<HTMLElement>('[data-reveal]').forEach((el) => {
      gsap.fromTo(
        el,
        { opacity: 0, y: 18 },
        { opacity: 1, y: 0, duration: 1.1, ease: 'power3.out', scrollTrigger: { trigger: el, start: 'top 92%', once: true } },
      );
    });

    // Titles: lines slide up out of a mask, once their font (Eczar) is in so the lines break
    // where they will stay. Only that font: document.fonts.ready would also wait for the mono
    // and rounded faces further down. autoSplit re-splits if it arrives after the timeout.
    const titleFont = Promise.race([
      document.fonts.load('700 1em "Eczar Variable"'),
      new Promise((resolve) => setTimeout(resolve, 1500)),
    ]).catch(() => {});
    titleFont.then(() => {
      document.querySelectorAll<HTMLElement>('[data-split]').forEach((el) => {
        SplitText.create(el, {
          type: 'lines',
          mask: 'lines',
          autoSplit: true,
          onSplit(self) {
            gsap.set(el, { visibility: 'visible' });
            return gsap.from(self.lines, {
              yPercent: 105,
              duration: 1.4,
              ease: 'expo.out',
              stagger: 0.09,
              scrollTrigger: { trigger: el, start: 'top 88%', once: true },
            });
          },
        });
      });
    });

    // Codes and indices decode themselves, on entry and on hover
    document.querySelectorAll<HTMLElement>('[data-scramble]').forEach((el) => {
      const text = el.textContent ?? '';
      const run = () =>
        gsap.to(el, { duration: 0.9, scrambleText: { text, chars: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789', speed: 0.5 } });
      ScrollTrigger.create({ trigger: el, start: 'top 92%', once: true, onEnter: run });
      el.closest('a')?.addEventListener('pointerenter', run);
    });

  }

  // Hover marker on the lists tied to the sculpture: one dot that flows between entries (mouse only)
  if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
    document.querySelectorAll<HTMLElement>('[data-marker]').forEach(attachMarker);
  }

  // The stage: its code (three.js, most of the page's weight) downloads right away, alongside
  // the fonts, and starts once the page is idle so it doesn't hold up the first frames
  const canvas = document.querySelector<HTMLCanvasElement>('[data-stage]');
  const labels = document.querySelector<HTMLElement>('[data-stage-labels]');
  if (canvas && labels) {
    const engine = import('./engine');
    engine.catch(() => {});
    idle(() => {
      engine
        .then(({ startStage }) => startStage(canvas, labels))
        .catch(() => {
          // No WebGL / WebGPU: the page stands on its own
        });
    });
  }
}
