import type { Landmarks, Point } from './landmarks';
import { MIN_VISIBILITY } from './landmarks';

/**
 * One Euro filter (Casiez et al. 2012): low lag when moving fast, strong smoothing when still.
 * Timestamps are in milliseconds.
 */
export class OneEuroFilter {
  private xPrev: number | null = null;
  private dxPrev = 0;
  private tPrev: number | null = null;

  constructor(
    private minCutoff = 1.0,
    private beta = 0.007,
    private dCutoff = 1.0,
  ) {}

  private static alpha(cutoff: number, dt: number): number {
    const tau = 1 / (2 * Math.PI * cutoff);
    return 1 / (1 + tau / dt);
  }

  filter(x: number, tMs: number): number {
    if (this.xPrev === null || this.tPrev === null) {
      this.xPrev = x;
      this.tPrev = tMs;
      return x;
    }
    const dt = Math.max((tMs - this.tPrev) / 1000, 1e-3);
    const dx = (x - this.xPrev) / dt;
    const aD = OneEuroFilter.alpha(this.dCutoff, dt);
    const dxHat = aD * dx + (1 - aD) * this.dxPrev;
    const cutoff = this.minCutoff + this.beta * Math.abs(dxHat);
    const a = OneEuroFilter.alpha(cutoff, dt);
    const xHat = a * x + (1 - a) * this.xPrev;
    this.xPrev = xHat;
    this.dxPrev = dxHat;
    this.tPrev = tMs;
    return xHat;
  }

  reset(): void {
    this.xPrev = null;
    this.tPrev = null;
    this.dxPrev = 0;
  }
}

/**
 * Smooths all landmarks of a pose. Landmarks below the visibility threshold do not update their
 * filter (so a brief dropout does not drag the joint); the last good position is kept, carrying
 * the new low visibility so downstream code still knows it is unreliable.
 */
export class LandmarkSmoother {
  private filters: { x: OneEuroFilter; y: OneEuroFilter; z: OneEuroFilter }[] = [];
  private last: Point[] = [];

  constructor(
    private minCutoff = 1.5,
    private beta = 0.5,
  ) {}

  smooth(landmarks: Landmarks, tMs: number): Landmarks {
    return landmarks.map((p, i) => {
      if (!this.filters[i]) {
        this.filters[i] = {
          x: new OneEuroFilter(this.minCutoff, this.beta),
          y: new OneEuroFilter(this.minCutoff, this.beta),
          z: new OneEuroFilter(this.minCutoff, this.beta),
        };
      }
      const vis = p.visibility ?? 1;
      const prev = this.last[i];
      if (vis < MIN_VISIBILITY && prev) {
        return { ...prev, visibility: vis };
      }
      const f = this.filters[i];
      const out: Point = {
        x: f.x.filter(p.x, tMs),
        y: f.y.filter(p.y, tMs),
        z: f.z.filter(p.z ?? 0, tMs),
        visibility: vis,
      };
      this.last[i] = out;
      return out;
    });
  }

  reset(): void {
    this.filters = [];
    this.last = [];
  }
}
