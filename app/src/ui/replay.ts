import { drawSkeleton } from '../draw';
import type { Landmarks, Side } from '../landmarks';
import type { RepRecord } from '../data/types';

/** Unpacks frame i of a stored rep into landmarks. */
export function unpackFrame(rep: RepRecord, i: number): Landmarks {
  const out: Landmarks = [];
  for (let j = 0; j < 33; j++) {
    const o = (i * 33 + j) * 4;
    out.push({ x: rep.landmarks[o], y: rep.landmarks[o + 1], z: rep.landmarks[o + 2], visibility: rep.landmarks[o + 3] });
  }
  return out;
}

/**
 * Loops a stored rep as a skeleton on a small canvas, zoomed to the body. Only animates while
 * the canvas is on screen. Tap toggles half-speed.
 */
export function createReplay(
  rep: RepRecord,
  frameW: number,
  frameH: number,
  side: Side | null,
  status: () => 'neutral' | 'good' | 'bad',
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 192;
  canvas.height = 192;
  canvas.className = 'replay';
  canvas.title = 'Tap for slow motion';
  const ctx = canvas.getContext('2d')!;
  const n = rep.t.length;
  const fw = frameW || 1;
  const fh = frameH || 1;

  // Fit the whole rep's movement into the canvas (pixel space keeps proportions right).
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i < n; i++) {
    for (let j = 11; j < 33; j++) {
      const o = (i * 33 + j) * 4;
      if (rep.landmarks[o + 3] < 0.5) continue;
      const x = rep.landmarks[o] * fw;
      const y = rep.landmarks[o + 1] * fh;
      minX = Math.min(minX, x); maxX = Math.max(maxX, x);
      minY = Math.min(minY, y); maxY = Math.max(maxY, y);
    }
  }
  const bw = Math.max(maxX - minX, 1);
  const bh = Math.max(maxY - minY, 1);
  const scale = (Math.min(canvas.width / bw, canvas.height / bh) * 0.85) || 1;
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const fit = (lm: Landmarks): Landmarks =>
    lm.map((p) => ({
      ...p,
      x: (canvas.width / 2 + (p.x * fw - cx) * scale) / canvas.width,
      y: (canvas.height / 2 + (p.y * fh - cy) * scale) / canvas.height,
    }));
  const frames = Array.from({ length: n }, (_, i) => fit(unpackFrame(rep, i)));

  let speed = 1;
  let raf = 0;
  let start = 0;
  const duration = n > 1 ? rep.t[n - 1] + 400 : 1000; // short pause at the end of each loop

  const draw = (now: number) => {
    raf = requestAnimationFrame(draw);
    const t = (((now - start) * speed) % duration);
    let i = 0;
    while (i < n - 1 && rep.t[i + 1] <= t) i++;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (frames[i]) drawSkeleton(ctx, frames[i], side, status());
  };

  const observer = new IntersectionObserver(([entry]) => {
    cancelAnimationFrame(raf);
    if (entry.isIntersecting && n > 0) {
      start = performance.now();
      raf = requestAnimationFrame(draw);
    }
  });
  observer.observe(canvas);
  canvas.addEventListener('click', () => {
    speed = speed === 1 ? 0.5 : 1;
    canvas.classList.toggle('slow', speed !== 1);
  });
  // Stop everything once the canvas leaves the page.
  const cleanup = new MutationObserver(() => {
    if (!canvas.isConnected) {
      cancelAnimationFrame(raf);
      observer.disconnect();
      cleanup.disconnect();
    }
  });
  queueMicrotask(() => cleanup.observe(document.body, { childList: true, subtree: true }));
  return canvas;
}
