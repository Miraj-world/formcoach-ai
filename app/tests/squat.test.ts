import { describe, expect, it } from 'vitest';
import { squat } from '../src/exercises/squat';
import { Session } from '../src/session';
import { H, squatSet, W, type RepSpec } from './fixtures';

function analyze(reps: RepSpec[]) {
  const s = new Session(squat);
  for (const f of squatSet(reps)) s.process(f.lm, W, H, f.t);
  return s;
}

describe('squat session', () => {
  it('counts clean reps with no faults', () => {
    const s = analyze([
      { minKnee: 80, durationMs: 2000 },
      { minKnee: 85, durationMs: 2200 },
      { minKnee: 82, durationMs: 1800 },
    ]);
    expect(s.count).toBe(3);
    expect(s.reps.map((r) => r.faults)).toEqual([[], [], []]);
    expect(s.goodCount).toBe(3);
  });

  it('flags a shallow rep', () => {
    const s = analyze([{ minKnee: 98, durationMs: 2000 }]);
    expect(s.count).toBe(1);
    expect(s.reps[0].faults).toContain('too_shallow');
  });

  it('flags forward lean at the bottom', () => {
    const s = analyze([{ minKnee: 80, durationMs: 2000, lean: 60 }]);
    expect(s.reps[0].faults).toEqual(['leaning_forward']);
  });

  it('flags lifting heels', () => {
    const s = analyze([{ minKnee: 80, durationMs: 2000, heelLift: 60 }]);
    expect(s.reps[0].faults).toEqual(['heels_lifting']);
  });

  it('flags a rep that is too fast', () => {
    const s = analyze([{ minKnee: 80, durationMs: 600 }]);
    expect(s.reps[0].faults).toEqual(['too_fast']);
  });

  it('does not count a half squat, but reports it', () => {
    const s = analyze([{ minKnee: 120, durationMs: 2000 }]);
    expect(s.count).toBe(0);
    expect(s.reps).toHaveLength(1);
    expect(s.reps[0]).toMatchObject({ type: 'partial', faults: ['too_shallow'] });
  });

  it('locks onto the side facing the camera', () => {
    expect(analyze([{ minKnee: 80, durationMs: 2000 }]).side).toBe('left');
  });

  it('reports the most common fault', () => {
    const s = analyze([
      { minKnee: 98, durationMs: 2000 },
      { minKnee: 98, durationMs: 2000 },
      { minKnee: 80, durationMs: 600 },
    ]);
    expect(s.mostCommonFault()).toBe('too_shallow');
  });
});
