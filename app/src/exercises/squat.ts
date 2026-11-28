import { angleDeg, angleFromVertical, distance } from '../geometry';
import type { Landmarks, Side } from '../landmarks';
import { idx, isVisible } from '../landmarks';
import type { RepEvent } from '../reps';
import type { Exercise } from './types';

export interface SquatFeatures {
  kneeAngle: number;
  hipAngle: number;
  /** Shoulder–hip line vs. vertical, degrees. */
  torsoLean: number;
  hipY: number;
  kneeY: number;
  /** Null when the heel is not visible. */
  heelY: number | null;
  /** Shoulder–hip distance in pixels, used to scale distance thresholds. */
  torsoLen: number;
}

/** Thresholds in one place so they are easy to tune after real testing. */
export const SQUAT_RULES = {
  standingKnee: 160,
  bottomKnee: 100,
  attemptKnee: 140,
  /** Good depth: knee angle at or below this, or hip at/below knee height. */
  depthKnee: 92,
  maxTorsoLean: 45,
  /** Heel rise as a fraction of torso length. */
  heelLift: 0.08,
  minRepMs: 1000,
};

export const squat: Exercise<SquatFeatures> = {
  id: 'squat',
  name: 'Squat',
  setupHints: [
    'Put the phone side-on to you, about 2–3 m away, at hip height.',
    'Your whole body, head to feet, must be in frame.',
    'Stand side-on so one hip, knee and ankle face the camera.',
  ],
  requiredJoints: ['shoulder', 'hip', 'knee', 'ankle'],
  thresholds: {
    top: SQUAT_RULES.standingKnee,
    bottom: SQUAT_RULES.bottomKnee,
    attempt: SQUAT_RULES.attemptKnee,
    confirmFrames: 2,
  },
  metricLabel: 'knee°',

  features(px: Landmarks, side: Side): SquatFeatures | null {
    const shoulder = px[idx(side, 'shoulder')];
    const hip = px[idx(side, 'hip')];
    const knee = px[idx(side, 'knee')];
    const ankle = px[idx(side, 'ankle')];
    const heel = px[idx(side, 'heel')];
    if (![shoulder, hip, knee, ankle].every((p) => isVisible(p))) return null;
    return {
      kneeAngle: angleDeg(hip, knee, ankle),
      hipAngle: angleDeg(shoulder, hip, knee),
      torsoLean: angleFromVertical(shoulder, hip),
      hipY: hip.y,
      kneeY: knee.y,
      heelY: isVisible(heel) ? heel.y : null,
      torsoLen: distance(shoulder, hip),
    };
  },

  metric: (f) => f.kneeAngle,

  debug: (f) => ({
    knee: f.kneeAngle,
    hip: f.hipAngle,
    lean: f.torsoLean,
  }),

  evaluate(rep: RepEvent<SquatFeatures>): string[] {
    const faults: string[] = [];
    const frames = rep.samples.map((s) => s.features);
    if (frames.length === 0) return faults;

    // Bottom of the rep = frame with the smallest knee angle.
    let bottom = frames[0];
    for (const f of frames) if (f.kneeAngle < bottom.kneeAngle) bottom = f;

    // Torso lean is checked at the bottom, where it matters most.
    if (bottom.torsoLean > SQUAT_RULES.maxTorsoLean) faults.push('leaning_forward');

    // Heels: compare the highest heel point in the rep with where it started.
    const start = frames[0];
    const heels = frames.map((f) => f.heelY).filter((y): y is number => y !== null);
    if (start.heelY !== null && heels.length > 0) {
      const rise = start.heelY - Math.min(...heels); // y grows downward
      if (rise > SQUAT_RULES.heelLift * start.torsoLen) faults.push('heels_lifting');
    }

    // Depth: knee angle low enough, or hip at/below knee height.
    const deepEnough = bottom.kneeAngle <= SQUAT_RULES.depthKnee || bottom.hipY >= bottom.kneeY;
    if (!deepEnough) faults.push('too_shallow');

    if (rep.endTime - rep.startTime < SQUAT_RULES.minRepMs) faults.push('too_fast');

    return faults;
  },

  partialFault: 'too_shallow',

  faults: {
    leaning_forward: { id: 'leaning_forward', label: 'Leaning forward', cue: 'Chest up', priority: 40 },
    heels_lifting: { id: 'heels_lifting', label: 'Heels lifting', cue: 'Keep your heels down', priority: 35 },
    too_shallow: { id: 'too_shallow', label: 'Not deep enough', cue: 'Go a little lower', priority: 30 },
    too_fast: { id: 'too_fast', label: 'Too fast', cue: 'Slow it down', priority: 20 },
  },
};
