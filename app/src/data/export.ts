import { strToU8, zipSync, type Zippable } from 'fflate';
import { EXERCISES } from '../exercises';
import { getAll } from './db';
import { APP_VERSION } from './recorder';
import { LANDMARK_NAMES, SCHEMA_VERSION, type RepRecord, type SetRecord } from './types';

export interface ExportOptions {
  /** Include saved videos (only those recorded with consent). */
  includeVideos: boolean;
}

const r4 = (v: number) => (Number.isFinite(v) ? Math.round(v * 1e4) / 1e4 : null);

/** One rep as a plain JSON object: landmarks nested as frames → 33 joints → [x, y, z, visibility]. */
export function repToJson(rep: RepRecord, set: SetRecord | undefined) {
  const frames: (number | null)[][][] = [];
  for (let i = 0; i < rep.t.length; i++) {
    const joints: (number | null)[][] = [];
    for (let j = 0; j < 33; j++) {
      const o = (i * 33 + j) * 4;
      joints.push([r4(rep.landmarks[o]), r4(rep.landmarks[o + 1]), r4(rep.landmarks[o + 2]), r4(rep.landmarks[o + 3])]);
    }
    frames.push(joints);
  }
  return {
    id: rep.id,
    setId: rep.setId,
    subject: set?.subject ?? 'unknown',
    exercise: rep.exercise,
    side: set?.side ?? null,
    frameWidth: set?.frameWidth ?? null,
    frameHeight: set?.frameHeight ?? null,
    index: rep.index,
    type: rep.type,
    number: rep.number,
    ruleFaults: rep.ruleFaults,
    label: rep.label,
    durationMs: Math.round(rep.endTime - rep.startTime),
    t: Array.from(rep.t, (v) => Math.round(v * 10) / 10),
    landmarks: frames,
  };
}

const EXPORT_README = `Form Coach dataset export

manifest.json   schema version, landmark names, fault ids per exercise, counts
sets.json       one entry per recorded set (subject pseudonym, side, frame size, camera, model)
reps/<exercise>.jsonl
                one rep per line. "landmarks" is frames x 33 x [x, y, z, visibility]:
                MediaPipe Pose output, normalized to the frame (x, y in 0..1), NOT smoothed.
                "t" is ms since the rep started. "label" is the human label (null = unlabeled);
                label.source "accepted" means rule suggestions were bulk-accepted, "manual" means
                set rep by rep. "ruleFaults" is what the hand-written rules found.
videos/<setId>.<ext>
                only present for sets recorded with video consent.

Split train/test by "subject", not by rep, to avoid leakage.
`;

/** Builds the export ZIP of everything stored on this device. */
export async function buildExport(opts: ExportOptions): Promise<{ blob: Blob; filename: string; reps: number }> {
  const [sets, reps] = await Promise.all([getAll('sets'), getAll('reps')]);
  const setById = new Map(sets.map((s) => [s.id, s]));
  const files: Zippable = {};

  const byExercise = new Map<string, string[]>();
  for (const r of reps.sort((a, b) => a.setId.localeCompare(b.setId) || a.index - b.index)) {
    const lines = byExercise.get(r.exercise) ?? [];
    lines.push(JSON.stringify(repToJson(r, setById.get(r.setId))));
    byExercise.set(r.exercise, lines);
  }
  for (const [ex, lines] of byExercise) files[`reps/${ex}.jsonl`] = strToU8(lines.join('\n') + '\n');

  let videoCount = 0;
  if (opts.includeVideos) {
    for (const v of await getAll('videos')) {
      const ext = v.mimeType.includes('mp4') ? 'mp4' : 'webm';
      files[`videos/${v.setId}.${ext}`] = [new Uint8Array(await v.blob.arrayBuffer()), { level: 0 }];
      videoCount++;
    }
  }

  const manifest = {
    schema: SCHEMA_VERSION,
    appVersion: APP_VERSION,
    exportedAt: new Date().toISOString(),
    landmarkNames: LANDMARK_NAMES,
    landmarkLayout: 'frames x 33 x [x, y, z, visibility], normalized, unsmoothed',
    exercises: Object.fromEntries(
      EXERCISES.filter((e) => e.exercise).map((e) => [
        e.id,
        { name: e.name, faults: Object.values(e.exercise!.faults).map((f) => ({ id: f.id, label: f.label })) },
      ]),
    ),
    counts: {
      sets: sets.length,
      reps: reps.length,
      labeledReps: reps.filter((r) => r.label).length,
      subjects: new Set(sets.map((s) => s.subject)).size,
      videos: videoCount,
    },
  };
  files['manifest.json'] = strToU8(JSON.stringify(manifest, null, 2));
  files['sets.json'] = strToU8(JSON.stringify(sets.sort((a, b) => a.createdAt - b.createdAt), null, 2));
  files['README.txt'] = strToU8(EXPORT_README);

  const zipped = zipSync(files, { level: 6 });
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
  return {
    blob: new Blob([zipped as BlobPart], { type: 'application/zip' }),
    filename: `formcoach-data-${stamp}.zip`,
    reps: reps.length,
  };
}

/** True when the browser can hand the file to the phone's share sheet (Drive, email, …). */
export function canShareFile(): boolean {
  try {
    const probe = new File([''], 'x.zip', { type: 'application/zip' });
    return !!navigator.canShare?.({ files: [probe] });
  } catch {
    return false;
  }
}

export async function shareFile(blob: Blob, filename: string): Promise<void> {
  const file = new File([blob], filename, { type: blob.type });
  await navigator.share({ files: [file], title: 'Form Coach data' });
}

export function downloadFile(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
