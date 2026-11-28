import type { Landmarks, Point } from '../src/landmarks';
import { LM } from '../src/landmarks';

/** Frame size used by all fixtures (portrait phone). */
export const W = 720;
export const H = 1280;

export interface PoseParams {
  kneeAngle: number;
  /** Torso vs. vertical, degrees (forward lean). */
  lean?: number;
  /** Heel rise in pixels. */
  heelLift?: number;
}

/**
 * Builds a synthetic side-view squat pose (left side facing the camera, facing +x) whose knee
 * angle and torso lean are exactly the given values. Returns normalized landmarks like MediaPipe.
 */
export function squatPose({ kneeAngle, lean = 15, heelLift = 0 }: PoseParams): Landmarks {
  const ankle = { x: 360, y: 1150 };
  const shin = 300;
  const thigh = 300;
  const torso = 350;
  const phi = ((180 - kneeAngle) / 2) * (Math.PI / 180); // shin tilts forward
  const knee = { x: ankle.x + shin * Math.sin(phi), y: ankle.y - shin * Math.cos(phi) };
  // Rotate the knee->ankle direction by the knee angle to get knee->hip; choose the backward option.
  const ux = (ankle.x - knee.x) / shin;
  const uy = (ankle.y - knee.y) / shin;
  const th = (kneeAngle * Math.PI) / 180;
  const opts = [th, -th].map((a) => ({
    x: knee.x + thigh * (ux * Math.cos(a) - uy * Math.sin(a)),
    y: knee.y + thigh * (ux * Math.sin(a) + uy * Math.cos(a)),
  }));
  const hip = opts[0].x < opts[1].x ? opts[0] : opts[1];
  const l = (lean * Math.PI) / 180;
  const shoulder = { x: hip.x + torso * Math.sin(l), y: hip.y - torso * Math.cos(l) };
  const elbow = { x: shoulder.x + 40, y: shoulder.y + 150 };
  const wrist = { x: elbow.x + 80, y: elbow.y - 40 };
  const heel = { x: ankle.x - 25, y: ankle.y + 15 - heelLift };
  const toe = { x: ankle.x + 70, y: ankle.y + 20 };
  const nose = { x: shoulder.x + 30, y: shoulder.y - 110 };

  const pts: Point[] = Array.from({ length: 33 }, () => ({ x: nose.x, y: nose.y, z: 0, visibility: 0.9 }));
  const set = (i: number, p: { x: number; y: number }, vis: number) => {
    pts[i] = { x: p.x, y: p.y, z: 0, visibility: vis };
  };
  set(LM.nose, nose, 0.95);
  const parts: [number, number, { x: number; y: number }][] = [
    [LM.leftShoulder, LM.rightShoulder, shoulder],
    [LM.leftElbow, LM.rightElbow, elbow],
    [LM.leftWrist, LM.rightWrist, wrist],
    [LM.leftHip, LM.rightHip, hip],
    [LM.leftKnee, LM.rightKnee, knee],
    [LM.leftAnkle, LM.rightAnkle, ankle],
    [LM.leftHeel, LM.rightHeel, heel],
    [LM.leftFootIndex, LM.rightFootIndex, toe],
  ];
  for (const [li, ri, p] of parts) {
    set(li, p, 0.95);
    set(ri, { x: p.x - 10, y: p.y }, 0.3); // far side: mostly hidden
  }
  return pts.map((p) => ({ ...p, x: p.x / W, y: p.y / H }));
}

export interface RepSpec {
  minKnee: number;
  durationMs: number;
  lean?: number;
  heelLift?: number;
}

/** A sequence of timed frames: standing, then each rep (cosine down-and-up), then standing. */
export function squatSet(reps: RepSpec[], fps = 30, restMs = 600): { t: number; lm: Landmarks }[] {
  const out: { t: number; lm: Landmarks }[] = [];
  const dt = 1000 / fps;
  let t = 0;
  const stand = (ms: number) => {
    for (let e = 0; e < ms; e += dt, t += dt) out.push({ t, lm: squatPose({ kneeAngle: 175 }) });
  };
  stand(restMs);
  for (const r of reps) {
    for (let e = 0; e < r.durationMs; e += dt, t += dt) {
      const k = (1 - Math.cos((2 * Math.PI * e) / r.durationMs)) / 2; // 0 -> 1 -> 0
      out.push({
        t,
        lm: squatPose({
          kneeAngle: 175 - (175 - r.minKnee) * k,
          lean: 15 + ((r.lean ?? 15) - 15) * k,
          heelLift: (r.heelLift ?? 0) * k,
        }),
      });
    }
    stand(restMs);
  }
  return out;
}
