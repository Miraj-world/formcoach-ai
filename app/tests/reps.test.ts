import { describe, expect, it } from 'vitest';
import { RepCounter, type RepEvent } from '../src/reps';

const cfg = { top: 160, bottom: 100, attempt: 140, confirmFrames: 2 };

function run(metrics: number[]) {
  const c = new RepCounter<null>(cfg);
  const events: RepEvent<null>[] = [];
  metrics.forEach((m, i) => {
    const e = c.update(i * 33, m, null);
    if (e) events.push(e);
  });
  return events;
}

const rep = (min: number) => [175, 175, 150, 120, min, min, min, 120, 150, 175, 175, 175];

describe('RepCounter', () => {
  it('counts full reps', () => {
    const ev = run([...rep(85), ...rep(90), ...rep(80)]);
    expect(ev.map((e) => e.type)).toEqual(['rep', 'rep', 'rep']);
    expect(ev[0].minMetric).toBe(85);
  });

  it('reports a rep that never reaches the bottom as partial', () => {
    const ev = run([175, 175, 150, 130, 125, 125, 130, 150, 175, 175]);
    expect(ev.map((e) => e.type)).toEqual(['partial']);
  });

  it('ignores single-frame jitter across a threshold', () => {
    // One noisy frame below "bottom" early, one above "top" while at the bottom: still one rep.
    const ev = run([175, 175, 150, 99, 120, 95, 95, 165, 95, 95, 120, 170, 170, 175]);
    expect(ev.map((e) => e.type)).toEqual(['rep']);
  });

  it('splits two reps when the user turns back down before reaching the top', () => {
    // bottom → rises to 150 (past attempt, not past top) → bottom again → top
    const ev = run([175, 175, 120, 85, 85, 120, 150, 150, 120, 85, 85, 120, 175, 175]);
    expect(ev.map((e) => [e.type, e.fullReturn])).toEqual([['rep', false], ['rep', true]]);
    // Split at the turning point: first rep ends there, second starts there.
    expect(ev[0].samples.at(-1)!.metric).toBe(150);
    expect(ev[1].samples[0].metric).toBe(150);
  });

  it('does not split on a one-frame spike at the bottom', () => {
    const ev = run([175, 175, 120, 85, 85, 150, 85, 85, 120, 175, 175]);
    expect(ev.map((e) => e.type)).toEqual(['rep']);
  });

  it('does not count anything until the user is first seen at the top', () => {
    expect(run([90, 90, 90, 120, 170, 170, 175])).toEqual([]);
  });

  it('records samples from the standing start to the standing finish', () => {
    const [e] = run(rep(85));
    expect(e.samples[0].metric).toBe(175);
    expect(e.samples[e.samples.length - 1].metric).toBeGreaterThan(160);
    expect(e.samples.some((s) => s.metric === 85)).toBe(true);
  });
});
