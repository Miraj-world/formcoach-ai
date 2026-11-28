/** Bump when the stored or exported shape changes, so training code can adapt. */
export const SCHEMA_VERSION = 1;

export type LabelStatus = 'good' | 'bad';

/** A person's verdict on one rep. */
export interface RepLabel {
  status: LabelStatus;
  /** Fault ids (from the exercise's fault list). Empty for good reps. */
  faults: string[];
  /**
   * 'manual' = the person set it rep by rep.
   * 'accepted' = the person bulk-accepted the rule suggestions; weaker evidence, because the
   * model would just learn the rules back.
   */
  source: 'manual' | 'accepted';
  updatedAt: number;
}

export interface SetRecord {
  id: string;
  schema: number;
  exercise: string;
  createdAt: number;
  source: 'live' | 'video';
  /** Pseudonym for the person exercising; training splits by this to avoid leakage. */
  subject: string;
  /** Body side facing the camera, as picked by the app. */
  side: 'left' | 'right' | null;
  frameWidth: number;
  frameHeight: number;
  /** 'user' (front) / 'environment' (rear) for live sets. */
  camera: 'user' | 'environment' | null;
  poseModel: 'lite' | 'full';
  appVersion: string;
  repCount: number;
  /** True if a video of this set was saved (with consent). */
  hasVideo: boolean;
  notes: string;
}

export interface RepRecord {
  id: string;
  setId: string;
  /** Order within the set, 0-based (includes partial reps). */
  index: number;
  exercise: string;
  type: 'rep' | 'partial';
  /** Counted rep number, 0 for partial reps. */
  number: number;
  /** What the hand-written rules found. Kept separately from the human label. */
  ruleFaults: string[];
  /** Null until a person labels it. */
  label: RepLabel | null;
  /** Rep start/end on the set's clock, ms. */
  startTime: number;
  endTime: number;
  /** Frame times relative to startTime, ms. */
  t: Float32Array;
  /** frames × 33 landmarks × [x, y, z, visibility], normalized, unsmoothed. */
  landmarks: Float32Array;
}

export interface VideoRecord {
  setId: string;
  blob: Blob;
  mimeType: string;
  /** Set-clock time (ms) at which the video starts, so rep times can be mapped onto it. */
  startTime: number;
}

export const LANDMARK_NAMES = [
  'nose', 'left_eye_inner', 'left_eye', 'left_eye_outer', 'right_eye_inner', 'right_eye', 'right_eye_outer',
  'left_ear', 'right_ear', 'mouth_left', 'mouth_right', 'left_shoulder', 'right_shoulder', 'left_elbow',
  'right_elbow', 'left_wrist', 'right_wrist', 'left_pinky', 'right_pinky', 'left_index', 'right_index',
  'left_thumb', 'right_thumb', 'left_hip', 'right_hip', 'left_knee', 'right_knee', 'left_ankle', 'right_ankle',
  'left_heel', 'right_heel', 'left_foot_index', 'right_foot_index',
];
