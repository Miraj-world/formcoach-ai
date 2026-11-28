import { describe, expect, it } from 'vitest';
import { CueEngine } from '../src/cues';
import { squat } from '../src/exercises/squat';
import type { RepResult } from '../src/session';

let n = 0;
const rep = (faults: string[] = [], type: 'rep' | 'partial' = 'rep'): RepResult => ({
  number: type === 'rep' ? ++n : 0,
  type,
  faults,
  good: type === 'rep' && faults.length === 0,
  startTime: 0,
  endTime: 0,
  minMetric: 0,
  frames: [],
});

const engine = (targetReps = 0) => {
  n = 0;
  return new CueEngine(squat.faults, { minGapMs: 2500, goodEvery: 3, targetReps });
};

describe('CueEngine', () => {
  it('says the highest-priority fault', () => {
    const c = engine();
    expect(c.onRep(rep(['too_fast', 'too_shallow', 'leaning_forward']), 0)?.text).toBe('Chest up');
  });

  it('waits at least 2.5 s between cues', () => {
    const c = engine();
    expect(c.onRep(rep(['too_shallow']), 0)).not.toBeNull();
    expect(c.onRep(rep(['leaning_forward']), 1000)).toBeNull();
    expect(c.onRep(rep(['leaning_forward']), 4000)?.text).toBe('Chest up');
  });

  it('does not repeat a cue unless the fault persists for 2+ reps', () => {
    const c = engine();
    expect(c.onRep(rep(['too_shallow']), 0)?.text).toBe('Go a little lower');
    expect(c.onRep(rep(['too_shallow']), 3000)).toBeNull();
    expect(c.onRep(rep(['too_shallow']), 6000)?.text).toBe('Go a little lower');
  });

  it('resets persistence when the fault goes away', () => {
    const c = engine();
    c.onRep(rep(['too_shallow']), 0);
    c.onRep(rep(['too_shallow']), 3000);
    c.onRep(rep([]), 6000);
    expect(c.onRep(rep(['too_shallow']), 9000)).toBeNull();
  });

  it('encourages every third clean rep', () => {
    const c = engine();
    const said = [0, 1, 2, 3, 4, 5].map((i) => c.onRep(rep(), i * 3000)?.text ?? null);
    expect(said).toEqual([null, null, 'Good rep!', null, null, 'Good rep!']);
  });

  it('says "One more!" one rep before the target', () => {
    const c = engine(5);
    const said = [0, 1, 2, 3].map((i) => c.onRep(rep(), i * 3000)?.text ?? null);
    expect(said[3]).toBe('One more!');
  });

  it('cues on a partial rep', () => {
    const c = engine();
    expect(c.onRep(rep(['too_shallow'], 'partial'), 0)?.text).toBe('Go a little lower');
  });

  it('always says "Nice set!" at the end', () => {
    const c = engine();
    c.onRep(rep(['too_shallow']), 0);
    expect(c.onSetEnd(100).text).toBe('Nice set!');
  });
});
