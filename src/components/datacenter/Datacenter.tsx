import { useEffect, useRef } from 'react';
import type { Post } from './layout';
import { DatacenterScene } from './scene';

/** The hall behind the blog list. Decorative: the list works the same without it. */
export default function Datacenter({ posts }: { posts: Post[] }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const labels = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let scene: DatacenterScene | null = null;
    let cancelled = false;
    // Let the page settle first: the list is already there, the hall can arrive a moment later
    const boot = () => {
      if (cancelled || !canvas.current || !labels.current) return;
      try {
        scene = new DatacenterScene(canvas.current, labels.current, posts);
        void scene.start();
      } catch {
        // No WebGL: the page is fine without the hall
      }
    };
    const idle = 'requestIdleCallback' in window;
    const handle = idle ? requestIdleCallback(boot, { timeout: 800 }) : window.setTimeout(boot, 200);
    return () => {
      cancelled = true;
      if (idle) cancelIdleCallback(handle);
      else clearTimeout(handle);
      scene?.destroy();
    };
  }, [posts]);

  return (
    <>
      <canvas ref={canvas} className="absolute inset-0 size-full font-mono opacity-0 transition-opacity duration-1000" />
      <div ref={labels} className="absolute inset-0 overflow-hidden opacity-0 transition-opacity duration-1000" />
    </>
  );
}
