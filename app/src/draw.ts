import { PoseLandmarker } from '@mediapipe/tasks-vision';
import type { Landmarks, Side } from './landmarks';
import { isVisible } from './landmarks';

const LEFT = new Set([11, 13, 15, 17, 19, 21, 23, 25, 27, 29, 31]);
const RIGHT = new Set([12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 32]);

/** Draws the skeleton. Landmarks are normalized; the canvas is sized to the video frame. */
export function drawSkeleton(
  ctx: CanvasRenderingContext2D,
  lm: Landmarks,
  side: Side | null,
  status: 'neutral' | 'good' | 'bad',
): void {
  const { width: w, height: h } = ctx.canvas;
  const scale = Math.max(w, h) / 720;
  const accent = status === 'good' ? '#3ddc84' : status === 'bad' ? '#ffb020' : '#4fc3f7';
  const active = side === 'left' ? LEFT : side === 'right' ? RIGHT : null;

  ctx.lineCap = 'round';
  for (const { start, end } of PoseLandmarker.POSE_CONNECTIONS) {
    const a = lm[start];
    const b = lm[end];
    if (!isVisible(a) || !isVisible(b)) continue;
    const onSide = active && active.has(start) && active.has(end);
    ctx.strokeStyle = onSide ? accent : 'rgba(255,255,255,0.55)';
    ctx.lineWidth = (onSide ? 6 : 3) * scale;
    ctx.beginPath();
    ctx.moveTo(a.x * w, a.y * h);
    ctx.lineTo(b.x * w, b.y * h);
    ctx.stroke();
  }
  for (let i = 11; i < lm.length; i++) {
    const p = lm[i];
    if (!isVisible(p)) continue;
    ctx.fillStyle = active?.has(i) ? accent : 'rgba(255,255,255,0.8)';
    ctx.beginPath();
    ctx.arc(p.x * w, p.y * h, (active?.has(i) ? 6 : 4) * scale, 0, Math.PI * 2);
    ctx.fill();
  }
}
