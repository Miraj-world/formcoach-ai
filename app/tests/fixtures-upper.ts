import type { Landmarks, Point } from '../src/landmarks';
import { LM } from '../src/landmarks';

/** Landscape frame for push-ups, portrait for curls. */
export const PW = 1280;
export const PH = 720;
export const CW = 720;
export const CH = 1280;

type XY = { x: number; y: number };

const rot = (v: XY, a: number): XY => ({ x: v.x * Math.cos(a) - v.y * Math.sin(a), y: v.x * Math.sin(a) + v.y * Math.cos(a) });
const rad = (d: number) => (d * Math.PI) / 180;

/** Fills a 33-point pose: left side visible at the given points, right side mostly hidden. */
function build(parts: Partial<Record<'shoulder' | 'elbow' | 'wrist' | 'hip' | 'knee' | 'ankle' | 'heel' | 'footIndex', XY>>, nose: XY, w: number, h: number): Landmarks {
  const pts: Point[] = Array.from({ length: 33 }, () => ({ ...nose, z: 0, visibility: 0.9 }));
  const map = {
    shoulder: [LM.leftShoulder, LM.rightShoulder],
    elbow: [LM.leftElbow, LM.rightElbow],
    wrist: [LM.leftWrist, LM.rightWrist],
    hip: [LM.leftHip, LM.rightHip],
    knee: [LM.leftKnee, LM.rightKnee],
    ankle: [LM.leftAnkle, LM.rightAnkle],
    heel: [LM.leftHeel, LM.rightHeel],
    footIndex: [LM.leftFootIndex, LM.rightFootIndex],
  } as const;
  for (const [k, p] of Object.entries(parts)) {
    const [l, r] = map[k as keyof typeof map];
    pts[l] = { ...p, z: 0, visibility: 0.95 };
    pts[r] = { x: p.x - 8, y: p.y, z: 0, visibility: 0.3 };
  }
  return pts.map((p) => ({ ...p, x: p.x / w, y: p.y / h }));
}

/**
 * Side-view push-up, facing left (head at smaller x). `hipOffset` moves the hips perpendicular
 * to the shoulder–ankle line in pixels: positive = sagging (down), negative = piked (up).
 */
export function pushupPose(elbowAngle: number, hipOffset = 0): Landmarks {
  const wrist = { x: 400, y: 620 };
  const arm = 150;
  const reach = 2 * arm * Math.sin(rad(elbowAngle) / 2); // wrist–shoulder distance
  const shoulder = { x: wrist.x, y: wrist.y - reach };
  const mid = { x: (wrist.x + shoulder.x) / 2, y: (wrist.y + shoulder.y) / 2 };
  const elbow = { x: mid.x + arm * Math.cos(rad(elbowAngle) / 2), y: mid.y }; // elbows point back
  const ankle = { x: 1000, y: 600 };
  const len = Math.hypot(ankle.x - shoulder.x, ankle.y - shoulder.y);
  const u = { x: (ankle.x - shoulder.x) / len, y: (ankle.y - shoulder.y) / len };
  const n = u.x > 0 ? { x: -u.y, y: u.x } : { x: u.y, y: -u.x }; // perpendicular pointing down
  const hipMid = { x: (shoulder.x + ankle.x) / 2, y: (shoulder.y + ankle.y) / 2 };
  const hip = { x: hipMid.x + n.x * hipOffset, y: hipMid.y + n.y * hipOffset };
  const knee = { x: (hip.x + ankle.x) / 2, y: (hip.y + ankle.y) / 2 };
  return build({ shoulder, elbow, wrist, hip, knee, ankle }, { x: shoulder.x - 60, y: shoulder.y - 10 }, PW, PH);
}

/**
 * Side-view standing curl, facing +x. `upperArm` = upper arm angle from vertical (forward),
 * `torso` = forward lean of the torso.
 */
export function curlPose(elbowAngle: number, upperArm = 5, torso = 3): Landmarks {
  const hip = { x: 360, y: 760 };
  const shoulder = { x: hip.x + 320 * Math.sin(rad(torso)), y: hip.y - 320 * Math.cos(rad(torso)) };
  const elbow = { x: shoulder.x + 160 * Math.sin(rad(upperArm)), y: shoulder.y + 160 * Math.cos(rad(upperArm)) };
  const toShoulder = { x: (shoulder.x - elbow.x) / 160, y: (shoulder.y - elbow.y) / 160 };
  const opts = [rad(elbowAngle), -rad(elbowAngle)].map((a) => {
    const v = rot(toShoulder, a);
    return { x: elbow.x + 150 * v.x, y: elbow.y + 150 * v.y };
  });
  const wrist = opts[0].x > opts[1].x ? opts[0] : opts[1]; // forearm swings forward
  const knee = { x: hip.x, y: hip.y + 220 };
  const ankle = { x: hip.x, y: hip.y + 440 };
  return build({ shoulder, elbow, wrist, hip, knee, ankle }, { x: shoulder.x + 30, y: shoulder.y - 110 }, CW, CH);
}

/** Interpolates a metric through keyframes [[timeMs, value], …] at 30 fps. */
export function timeline(keys: [number, number][], fps = 30): { t: number; v: number }[] {
  const out: { t: number; v: number }[] = [];
  const end = keys[keys.length - 1][0];
  for (let t = 0; t <= end; t += 1000 / fps) {
    let i = 0;
    while (i < keys.length - 2 && keys[i + 1][0] < t) i++;
    const [t0, v0] = keys[i];
    const [t1, v1] = keys[i + 1];
    const k = t1 === t0 ? 1 : Math.min(1, Math.max(0, (t - t0) / (t1 - t0)));
    out.push({ t, v: v0 + (v1 - v0) * (1 - Math.cos(Math.PI * k)) / 2 });
  }
  return out;
}
