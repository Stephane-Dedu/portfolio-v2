// The blog hall ships three.js (~150 kB gzip). Once any other page has finished loading and
// the browser is idle, fetch the blog index, find the hall's island chunk in it and prefetch
// that chunk into the HTTP cache. Nothing runs: opening the blog then starts from cache.

type Connection = { saveData?: boolean; effectiveType?: string };

export function prefetchHall() {
  if (document.querySelector('[data-dc-column]')) return; // already on the blog index
  const connection = (navigator as Navigator & { connection?: Connection }).connection;
  if (connection?.saveData || /2g|3g/.test(connection?.effectiveType ?? '')) return;

  const idle = (run: () => void) =>
    'requestIdleCallback' in window ? requestIdleCallback(run, { timeout: 5000 }) : setTimeout(run, 2000);

  const run = async () => {
    const blog = document.documentElement.lang === 'fr' ? '/fr/blog' : '/blog';
    try {
      const response = await fetch(blog, { priority: 'low' } as RequestInit);
      if (!response.ok) return;
      const html = await response.text();
      for (const [, url] of html.matchAll(/component-url="([^"]*Datacenter[^"]*)"/g)) {
        if (document.head.querySelector(`link[rel="prefetch"][href="${url}"]`)) continue;
        const link = document.createElement('link');
        link.rel = 'prefetch';
        link.as = 'script';
        // Same request mode as the module import that will use it, so the cache entry matches
        link.crossOrigin = 'anonymous';
        link.href = url;
        document.head.append(link);
      }
    } catch {
      // Offline or blocked: the blog will just load the hall itself
    }
  };

  const start = () => idle(run);
  if (document.readyState === 'complete') start();
  else window.addEventListener('load', start, { once: true });
}
