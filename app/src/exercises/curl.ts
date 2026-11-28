import { angleDeg, angleFromVertical } from '../geometry';
import type { Landmarks, Side } from '../landmarks';
import { idx, isVisible } from '../landmarks';
import type { RepEvent } from '../reps';
import type { Exercise } from './types';

export interface CurlFeatures {
  elbowAngle: number;
  /** Upper arm (shoulder–elbow) vs. vertical, degrees. */
  upperArm: number;
  /** Torso (shoulder–hip) vs. vertical, degrees. */
  torso: number;
}

/** Thresholds in one place so they are easy to tune after real testing. */
export const CURL_RULES = {
  /** Arm counts as extended above this elbow angle. */
  extendedElbow: 150,
  /** Arm counts as fully curled below this elbow angle. */
  curledElbow: 50,
  attemptElbow: 120,
  maxUpperArmDrift: 25,
  maxTorsoSwing: 15,
};

export const curl: Exercise<CurlFeatures> = {
  id: 'curl',
  name: 'Bicep curl',
  setupHints: [
    'Put the phone side-on to you, about 2 m away, at chest height.',
    'Your head, arms and hips must be in frame.',
    'Stand side-on so the working arm faces the camera.',
  ],
  requiredJoints: ['shoulder', 'elbow', 'wrist', 'hip'],
  thresholds: {
    top: CURL_RULES.extendedElbow,
    bottom: CURL_RULES.curledElbow,
    attempt: CURL_RULES.attemptElbow,
    confirmFrames: 2,
  },
  metricLabel: 'elbow°',

  features(px: Landmarks, side: Side): CurlFeatures | null {
    const shoulder = px[idx(side, 'shoulder')];
    const elbow = px[idx(side, 'elbow')];
    const wrist = px[idx(side, 'wrist')];
    const hip = px[idx(side, 'hip')];
    if (![shoulder, elbow, wrist, hip].every((p) => isVisible(p))) return null;
    return {
      elbowAngle: angleDeg(shoulder, elbow, wrist),
      upperArm: angleFromVertical(shoulder, elbow), // 0 = arm hanging straight down
      torso: angleFromVertical(shoulder, hip),
    };
  },

  metric: (f) => f.elbowAngle,

  debug: (f) => ({ elbow: f.elbowAngle, upperArm: f.upperArm, torso: f.torso }),

  evaluate(rep: RepEvent<CurlFeatures>): string[] {
    const faults: string[] = [];
    const frames = rep.samples.map((s) => s.features);
    if (frames.length === 0) return faults;

    const torso = frames.map((f) => f.torso);
    if (Math.max(...torso) - Math.min(...torso) > CURL_RULES.maxTorsoSwing) faults.push('using_momentum');

    if (Math.max(...frames.map((f) => f.upperArm)) > CURL_RULES.maxUpperArmDrift) faults.push('elbow_drifting');

    // Reached full curl (it is a rep) but did not straighten the arm before the next one.
    if (!rep.fullReturn) faults.push('partial_rep');
    return faults;
  },

  partialFault: 'partial_rep',

  faults: {
    using_momentum: { id: 'using_momentum', label: 'Swinging', cue: 'No swinging', priority: 40 },
    elbow_drifting: { id: 'elbow_drifting', label: 'Elbow drifting', cue: 'Keep your elbows at your sides', priority: 35 },
    partial_rep: { id: 'partial_rep', label: 'Partial range', cue: 'Full range of motion', priority: 30 },
  },
};
