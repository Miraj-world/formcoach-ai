import { describe, expect, it } from 'vitest';
import { curl } from '../src/exercises/curl';
import { pushup } from '../src/exercises/pushup';
import { angleDeg, toPixels } from '../src/geometry';
import { idx, type Joint } from '../src/landmarks';
import { Session } from '../src/session';
import { CH, CW, curlPose, PH, pushupPose, PW, timeline } from './fixtures-upper';

describe('upper-body fixtures', () => {
  it('push-up pose has the requested elbow angle', () => {
    const px = toPixels(pushupPose(90), PW, PH);
    const a = (j: Joint) => px[idx('left', j)];
    expect(angleDeg(a('shoulder'), a('elbow'), a('wrist'))).toBeCloseTo(90, 3);
  });
  it('curl pose has the requested elbow angle', () => {
    const px = toPixels(curlPose(45), CW, CH);
    const a = (j: Joint) => px[idx('left', j)];
    expect(angleDeg(a('shoulder'), a('elbow'), a('wrist'))).toBeCloseTo(45, 3);
  });
});

/** Push-up set: each rep = [minElbow, hipOffset], 2 s per rep with rests at the top. */
function pushups(reps: [number, number][]) {
  const s = new Session(pushup);
  let t = 0;
  for (const [minElbow, hipOffset] of reps) {
    for (const f of timeline([[0, 170], [400, 170], [1400, minElbow], [2400, 170], [2800, 170]])) {
      s.process(pushupPose(f.v, hipOffset), PW, PH, t + f.t);
    }
    t += 2900;
  }
  return s;
}

describe('push-up', () => {
  it('counts clean reps', () => {
    const s = pushups([[80, 0], [85, 0], [82, 0]]);
    expect(s.count).toBe(3);
    expect(s.reps.map((r) => r.faults)).toEqual([[], [], []]);
  });

  it('flags sagging hips', () => {
    expect(pushups([[80, 60]]).reps[0].faults).toEqual(['hips_sagging']);
  });

  it('flags piked hips', () => {
    expect(pushups([[80, -60]]).reps[0].faults).toEqual(['hips_too_high']);
  });

  it('tolerates a small bend in the body line', () => {
    expect(pushups([[80, 15]]).reps[0].faults).toEqual([]);
  });

  it('flags a shallow push-up', () => {
    const s = pushups([[96, 0]]);
    expect(s.count).toBe(1);
    expect(s.reps[0].faults).toEqual(['too_shallow']);
  });

  it('does not count a half push-up, but reports it', () => {
    const s = pushups([[120, 0]]);
    expect(s.count).toBe(0);
    expect(s.reps[0]).toMatchObject({ type: 'partial', faults: ['too_shallow'] });
  });

  it('ignores arm movement while standing upright', () => {
    const s = new Session(pushup);
    // Reuse the curl pose: upright torso, elbow bending through push-up range.
    for (const f of timeline([[0, 170], [1000, 80], [2000, 170], [3000, 80], [4000, 170]])) {
      s.process(curlPose(f.v), CW, CH, f.t);
    }
    expect(s.reps).toHaveLength(0);
  });
});

/** Curl set from elbow-angle keyframes; upperArm/torso can be functions of time. */
function curls(keys: [number, number][], opts: { upperArm?: (t: number) => number; torso?: (t: number) => number } = {}) {
  const s = new Session(curl);
  for (const f of timeline(keys)) {
    s.process(curlPose(f.v, opts.upperArm?.(f.t) ?? 5, opts.torso?.(f.t) ?? 3), CW, CH, f.t);
  }
  return s;
}

const twoCurls: [number, number][] = [[0, 170], [300, 170], [1300, 40], [2300, 170], [2600, 170], [3600, 40], [4600, 170], [5000, 170]];

describe('bicep curl', () => {
  it('counts clean reps', () => {
    const s = curls(twoCurls);
    expect(s.count).toBe(2);
    expect(s.reps.map((r) => r.faults)).toEqual([[], []]);
  });

  it('flags swinging', () => {
    // Torso rocks 3° → 28° → 3° during each rep.
    const s = curls(twoCurls, { torso: (t) => 3 + 25 * Math.abs(Math.sin((Math.PI * t) / 2300)) });
    expect(s.reps[0].faults).toContain('using_momentum');
  });

  it('flags elbows drifting forward', () => {
    const s = curls(twoCurls, { upperArm: (t) => 5 + 30 * Math.abs(Math.sin((Math.PI * t) / 2300)) });
    expect(s.reps[0].faults).toContain('elbow_drifting');
  });

  it('does not count a curl that stops short of the top, but reports it', () => {
    const s = curls([[0, 170], [300, 170], [1300, 80], [2300, 170], [2600, 170]]);
    expect(s.count).toBe(0);
    expect(s.reps[0]).toMatchObject({ type: 'partial', faults: ['partial_rep'] });
  });

  it('counts reps that never straighten the arm, and flags them', () => {
    // 170 → 40 → 130 (not straight) → 40 → 170
    const s = curls([[0, 170], [300, 170], [1300, 40], [2300, 130], [3300, 40], [4300, 170], [4700, 170]]);
    expect(s.count).toBe(2);
    expect(s.reps.map((r) => r.faults)).toEqual([['partial_rep'], []]);
  });
});
