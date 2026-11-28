import type { Landmarks, Point, Side } from './landmarks';
import { idx } from './landmarks';

const DEG = 180 / Math.PI;

/** Angle ABC in degrees (0..180), measured at vertex B. */
export function angleDeg(a: Point, b: Point, c: Point): number {
  const v1x = a.x - b.x;
  const v1y = a.y - b.y;
  const v2x = c.x - b.x;
  const v2y = c.y - b.y;
  const n1 = Math.hypot(v1x, v1y);
  const n2 = Math.hypot(v2x, v2y);
  if (n1 === 0 || n2 === 0) return NaN;
  const cos = (v1x * v2x + v1y * v2y) / (n1 * n2);
  return Math.acos(Math.min(1, Math.max(-1, cos))) * DEG;
}

/**
 * Angle in degrees (0..180) between the segment from `lower` to `upper` and straight up.
 * 0 = upper point directly above lower point. Image coords: y grows downward.
 */
export function angleFromVertical(upper: Point, lower: Point): number {
  const dx = upper.x - lower.x;
  const dy = lower.y - upper.y; // positive when upper is above lower
  if (dx === 0 && dy === 0) return NaN;
  return Math.atan2(Math.abs(dx), dy) * DEG;
}

export function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function midpoint(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: ((a.z ?? 0) + (b.z ?? 0)) / 2 };
}

/**
 * Converts normalized landmarks (0..1 on each axis) to pixel space so angles are not distorted by
 * the frame's aspect ratio.
 */
export function toPixels(landmarks: Landmarks, width: number, height: number): Landmarks {
  return landmarks.map((p) => ({ ...p, x: p.x * width, y: p.y * height }));
}

/** Picks the body side facing the camera: the one whose key landmarks are more visible. */
export function pickSide(landmarks: Landmarks): Side {
  const joints = ['shoulder', 'elbow', 'wrist', 'hip', 'knee', 'ankle'] as const;
  let left = 0;
  let right = 0;
  for (const j of joints) {
    left += landmarks[idx('left', j)]?.visibility ?? 0;
    right += landmarks[idx('right', j)]?.visibility ?? 0;
  }
  return left >= right ? 'left' : 'right';
}
