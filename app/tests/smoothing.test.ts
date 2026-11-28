import { describe, expect, it } from 'vitest';
import { LandmarkSmoother, OneEuroFilter } from '../src/smoothing';

describe('OneEuroFilter', () => {
  it('passes a constant signal through unchanged', () => {
    const f = new OneEuroFilter();
    for (let i = 0; i < 30; i++) expect(f.filter(5, i * 33)).toBeCloseTo(5);
  });

  it('reduces jitter', () => {
    const f = new OneEuroFilter(1, 0.007);
    const raw: number[] = [];
    const out: number[] = [];
    for (let i = 0; i < 200; i++) {
      const x = 100 + (i % 2 ? 2 : -2);
      raw.push(x);
      out.push(f.filter(x, i * 33));
    }
    const spread = (a: number[]) => Math.max(...a.slice(50)) - Math.min(...a.slice(50));
    expect(spread(out)).toBeLessThan(spread(raw) / 2);
  });

  it('catches up after a step change', () => {
    const f = new OneEuroFilter(1.5, 0.5);
    f.filter(0, 0);
    let y = 0;
    for (let i = 1; i <= 30; i++) y = f.filter(100, i * 33);
    expect(y).toBeGreaterThan(95);
  });
});

describe('LandmarkSmoother', () => {
  it('holds the last good position when visibility drops', () => {
    const s = new LandmarkSmoother();
    s.smooth([{ x: 0.5, y: 0.5, visibility: 0.9 }], 0);
    const out = s.smooth([{ x: 0.9, y: 0.1, visibility: 0.2 }], 33);
    expect(out[0].x).toBeCloseTo(0.5);
    expect(out[0].y).toBeCloseTo(0.5);
    expect(out[0].visibility).toBe(0.2);
  });
});
