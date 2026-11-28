/** A single body landmark. x/y are either normalized (0..1) or pixels, depending on context. */
export interface Point {
  x: number;
  y: number;
  z?: number;
  /** 0..1 confidence that the landmark is visible (MediaPipe). */
  visibility?: number;
}

/** 33 MediaPipe pose landmarks for one video frame. */
export type Landmarks = Point[];

export type Side = 'left' | 'right';

/** MediaPipe Pose landmark indices. */
export const LM = {
  nose: 0,
  leftShoulder: 11,
  rightShoulder: 12,
  leftElbow: 13,
  rightElbow: 14,
  leftWrist: 15,
  rightWrist: 16,
  leftHip: 23,
  rightHip: 24,
  leftKnee: 25,
  rightKnee: 26,
  leftAnkle: 27,
  rightAnkle: 28,
  leftHeel: 29,
  rightHeel: 30,
  leftFootIndex: 31,
  rightFootIndex: 32,
} as const;

export type Joint = 'shoulder' | 'elbow' | 'wrist' | 'hip' | 'knee' | 'ankle' | 'heel' | 'footIndex';

/** Index of a joint on a given side of the body. */
export function idx(side: Side, joint: Joint): number {
  const key = `${side}${joint[0].toUpperCase()}${joint.slice(1)}` as keyof typeof LM;
  return LM[key];
}

export const MIN_VISIBILITY = 0.5;

export function isVisible(p: Point | undefined, min = MIN_VISIBILITY): p is Point {
  return !!p && (p.visibility ?? 1) >= min;
}
