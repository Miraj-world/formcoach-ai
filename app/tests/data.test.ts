import 'fake-indexeddb/auto';
import { strFromU8, unzipSync } from 'fflate';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildExport } from '../src/data/export';
import {
  acceptSuggestions,
  deleteAll,
  deleteSet,
  getReps,
  getSet,
  getVideo,
  listSets,
  packFrames,
  saveSession,
  setLabel,
  stats,
} from '../src/data/recorder';
import { squat } from '../src/exercises/squat';
import { Session } from '../src/session';
import { H, squatSet, W, type RepSpec } from './fixtures';

function analyze(reps: RepSpec[]) {
  const s = new Session(squat);
  for (const f of squatSet(reps)) s.process(f.lm, W, H, f.t);
  return s;
}

const base = { source: 'live' as const, subject: 'alex', camera: 'user' as const, poseModel: 'lite' as const };

beforeEach(async () => {
  await deleteAll();
});

describe('session raw frames', () => {
  it('attaches the raw frames of each rep, start to end', () => {
    const s = analyze([{ minKnee: 80, durationMs: 2000 }]);
    const r = s.reps[0];
    // Every 30 fps frame between start and end, inclusive.
    expect(r.frames.length).toBe(Math.round((r.endTime - r.startTime) / (1000 / 30)) + 1);
    expect(r.frames[0].t).toBe(r.startTime);
    expect(r.frames.at(-1)!.t).toBe(r.endTime);
    expect(r.frames[0].lm).toHaveLength(33);
  });

  it('packs frames into 33×4 floats per frame with relative times', () => {
    const s = analyze([{ minKnee: 80, durationMs: 2000 }]);
    const r = s.reps[0];
    const { t, landmarks } = packFrames(r.frames, r.startTime);
    expect(t[0]).toBe(0);
    expect(landmarks.length).toBe(r.frames.length * 33 * 4);
    expect(landmarks[11 * 4]).toBeCloseTo(r.frames[0].lm[11].x, 5);
    expect(landmarks[11 * 4 + 3]).toBeCloseTo(r.frames[0].lm[11].visibility!, 5);
  });
});

describe('recorder', () => {
  it('saves a set with its reps, unlabeled, keeping rule faults', async () => {
    const s = analyze([{ minKnee: 80, durationMs: 2000 }, { minKnee: 98, durationMs: 2000 }]);
    const id = await saveSession(s, base);
    const set = await getSet(id);
    expect(set).toMatchObject({ exercise: 'squat', subject: 'alex', repCount: 2, side: 'left', frameWidth: W, frameHeight: H, hasVideo: false });
    const reps = await getReps(id);
    expect(reps.map((r) => r.index)).toEqual([0, 1]);
    expect(reps.map((r) => r.ruleFaults)).toEqual([[], ['too_shallow']]);
    expect(reps.every((r) => r.label === null)).toBe(true);
    expect(reps[0].landmarks).toBeInstanceOf(Float32Array);
  });

  it('stores labels and bulk-accepts only unlabeled reps', async () => {
    const s = analyze([{ minKnee: 80, durationMs: 2000 }, { minKnee: 98, durationMs: 2000 }, { minKnee: 80, durationMs: 2000, lean: 60 }]);
    const id = await saveSession(s, base);
    const [r0] = await getReps(id);
    // The person disagrees with the rules on rep 0.
    await setLabel(r0.id, { status: 'bad', faults: ['heels_lifting'], source: 'manual', updatedAt: 1 });
    const after = await acceptSuggestions(id);
    expect(after.map((r) => r.label && [r.label.status, r.label.faults, r.label.source])).toEqual([
      ['bad', ['heels_lifting'], 'manual'],
      ['bad', ['too_shallow'], 'accepted'],
      ['bad', ['leaning_forward'], 'accepted'],
    ]);
  });

  it('can clear a label', async () => {
    const id = await saveSession(analyze([{ minKnee: 80, durationMs: 2000 }]), base);
    const [r] = await getReps(id);
    await setLabel(r.id, { status: 'good', faults: [], source: 'manual', updatedAt: 1 });
    expect((await setLabel(r.id, null)).label).toBeNull();
  });

  it('computes per-exercise stats', async () => {
    const id = await saveSession(analyze([{ minKnee: 80, durationMs: 2000 }, { minKnee: 98, durationMs: 2000 }]), base);
    await saveSession(analyze([{ minKnee: 80, durationMs: 2000 }]), { ...base, subject: 'sam' });
    await acceptSuggestions(id);
    const [st] = await stats();
    expect(st).toMatchObject({ exercise: 'squat', sets: 2, reps: 3, labeled: 2, good: 1, bad: 1, subjects: 2, faults: { too_shallow: 1 } });
  });

  it('deletes a set with its reps and video', async () => {
    const video = { blob: new Blob(['fake video']), mimeType: 'video/webm', startTime: 0 };
    const id = await saveSession(analyze([{ minKnee: 80, durationMs: 2000 }]), { ...base, video });
    expect((await getSet(id))?.hasVideo).toBe(true);
    expect(await getVideo(id)).toBeDefined();
    await deleteSet(id);
    expect(await listSets()).toEqual([]);
    expect(await getReps(id)).toEqual([]);
    expect(await getVideo(id)).toBeUndefined();
  });
});

describe('export', () => {
  it('builds a ZIP with manifest, sets and one JSONL line per rep', async () => {
    const id = await saveSession(analyze([{ minKnee: 80, durationMs: 2000 }, { minKnee: 120, durationMs: 2000 }]), base);
    await acceptSuggestions(id);
    const { blob, reps } = await buildExport({ includeVideos: false });
    expect(reps).toBe(2);

    const files = unzipSync(new Uint8Array(await blob.arrayBuffer()));
    expect(Object.keys(files).sort()).toEqual(['README.txt', 'manifest.json', 'reps/squat.jsonl', 'sets.json']);

    const manifest = JSON.parse(strFromU8(files['manifest.json']));
    expect(manifest.counts).toMatchObject({ sets: 1, reps: 2, labeledReps: 2, subjects: 1 });
    expect(manifest.landmarkNames).toHaveLength(33);
    expect(manifest.exercises.squat.faults.map((f: { id: string }) => f.id)).toContain('too_shallow');

    const lines = strFromU8(files['reps/squat.jsonl']).trim().split('\n').map((l) => JSON.parse(l));
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatchObject({ subject: 'alex', type: 'rep', label: { status: 'good', source: 'accepted' } });
    expect(lines[1]).toMatchObject({ type: 'partial', ruleFaults: ['too_shallow'] });
    expect(lines[0].landmarks[0]).toHaveLength(33);
    expect(lines[0].landmarks[0][0]).toHaveLength(4);
    expect(lines[0].t).toHaveLength(lines[0].landmarks.length);
  });

  it('includes videos only when asked', async () => {
    const video = { blob: new Blob(['fake video']), mimeType: 'video/webm', startTime: 0 };
    const id = await saveSession(analyze([{ minKnee: 80, durationMs: 2000 }]), { ...base, video });
    const without = unzipSync(new Uint8Array(await (await buildExport({ includeVideos: false })).blob.arrayBuffer()));
    expect(Object.keys(without).some((k) => k.startsWith('videos/'))).toBe(false);
    const withV = unzipSync(new Uint8Array(await (await buildExport({ includeVideos: true })).blob.arrayBuffer()));
    expect(strFromU8(withV[`videos/${id}.webm`])).toBe('fake video');
  });
});
