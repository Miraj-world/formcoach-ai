import { angleDeg, angleFromVertical } from '../geometry';
import type { Landmarks, Point, Side } from '../landmarks';
import { idx, isVisible } from '../landmarks';
import type { RepEvent } from '../reps';
import type { Exercise } from './types';

export interface PushupFeatures {
  elbowAngle: number;
  /** Shoulder–hip–ankle angle, 180 = straight body. */
  bodyAngle: number;
  /**
   * Signed bend of the body line: 180 − bodyAngle, positive when the hips sit BELOW the
   * shoulder–ankle line (sagging), negative when ABOVE it (piked).
   */
  hipBend: number;
}

/** Thresholds in one place so they are easy to tune after real testing. */
export const PUSHUP_RULES = {
  topElbow: 155,
  /** Counted below this. The brief says 95; 100 leaves room between "counted" and "deep enough" (92). */
  bottomElbow: 100,
  attemptElbow: 135,
  /** Good depth: elbow at or below this at the bottom. */
  depthElbow: 92,
  /** Body line must stay above this angle (180 = straight). */
  minBodyAngle: 160,
  /** Torso must be at least this far from vertical to count as being in a plank (not standing). */
  plankFromVertical: 45,
};

/** Positive when `p` is below the line a→b in image coordinates (y grows downward). */
function belowLine(p: Point, a: Point, b: Point): boolean {
  if (b.x === a.x) return p.y > a.y;
  const lineY = a.y + ((p.x - a.x) * (b.y - a.y)) / (b.x - a.x);
  return p.y > lineY;
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export const pushup: Exercise<PushupFeatures> = {
  id: 'pushup',
  name: 'Push-up',
  setupHints: [
    'Put the phone on the floor side-on to you, about 2 m away.',
    'Your whole body, head to feet, must be in frame.',
    'Get into a plank with one side facing the camera.',
  ],
  requiredJoints: ['shoulder', 'elbow', 'wrist', 'hip', 'ankle'],
  thresholds: {
    top: PUSHUP_RULES.topElbow,
    bottom: PUSHUP_RULES.bottomElbow,
    attempt: PUSHUP_RULES.attemptElbow,
    confirmFrames: 2,
  },
  metricLabel: 'elbow°',

  features(px: Landmarks, side: Side): PushupFeatures | null {
    const shoulder = px[idx(side, 'shoulder')];
    const elbow = px[idx(side, 'elbow')];
    const wrist = px[idx(side, 'wrist')];
    const hip = px[idx(side, 'hip')];
    const ankle = px[idx(side, 'ankle')];
    if (![shoulder, elbow, wrist, hip, ankle].every((p) => isVisible(p))) return null;
    // Only count while in a plank, so arm movements while standing up are ignored.
    if (angleFromVertical(shoulder, hip) < PUSHUP_RULES.plankFromVertical) return null;
    const bodyAngle = angleDeg(shoulder, hip, ankle);
    const bend = 180 - bodyAngle;
    return {
      elbowAngle: angleDeg(shoulder, elbow, wrist),
      bodyAngle,
      hipBend: belowLine(hip, shoulder, ankle) ? bend : -bend,
    };
  },

  metric: (f) => f.elbowAngle,

  debug: (f) => ({ elbow: f.elbowAngle, body: f.bodyAngle, hipBend: f.hipBend }),

  evaluate(rep: RepEvent<PushupFeatures>): string[] {
    const faults: string[] = [];
    const frames = rep.samples.map((s) => s.features);
    if (frames.length === 0) return faults;

    // Body line: median over the rep, so one noisy frame does not decide it.
    const bend = median(frames.map((f) => f.hipBend));
    const maxBend = 180 - PUSHUP_RULES.minBodyAngle;
    if (bend > maxBend) faults.push('hips_sagging');
    else if (bend < -maxBend) faults.push('hips_too_high');

    if (rep.minMetric > PUSHUP_RULES.depthElbow) faults.push('too_shallow');
    return faults;
  },

  partialFault: 'too_shallow',

  faults: {
    hips_sagging: { id: 'hips_sagging', label: 'Hips sagging', cue: 'Tighten your core', priority: 40 },
    hips_too_high: { id: 'hips_too_high', label: 'Hips too high', cue: 'Lower your hips', priority: 35 },
    too_shallow: { id: 'too_shallow', label: 'Not deep enough', cue: 'Lower your chest more', priority: 30 },
  },
};
