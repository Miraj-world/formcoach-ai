import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';

export type PoseModel = 'lite' | 'full';

const MODEL_URL = (m: PoseModel) =>
  `https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_${m}/float16/1/pose_landmarker_${m}.task`;

/** WASM runtime is copied into public/ by scripts/copy-wasm.mjs. */
const WASM_PATH = `${import.meta.env.BASE_URL}mediapipe/wasm`;

let fileset: Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>> | null = null;

/**
 * Creates a PoseLandmarker in VIDEO mode (synchronous detectForVideo per frame). Tries the GPU
 * delegate first and falls back to CPU if WebGL is unavailable.
 */
export async function createPoseLandmarker(model: PoseModel = 'lite'): Promise<{ landmarker: PoseLandmarker; delegate: 'GPU' | 'CPU' }> {
  fileset ??= await FilesetResolver.forVisionTasks(WASM_PATH);
  for (const delegate of ['GPU', 'CPU'] as const) {
    try {
      const landmarker = await PoseLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: MODEL_URL(model), delegate },
        runningMode: 'VIDEO',
        numPoses: 1,
        minPoseDetectionConfidence: 0.5,
        minPosePresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      });
      return { landmarker, delegate };
    } catch (err) {
      if (delegate === 'CPU') throw err;
      console.warn('GPU delegate failed, falling back to CPU', err);
    }
  }
  throw new Error('unreachable');
}
