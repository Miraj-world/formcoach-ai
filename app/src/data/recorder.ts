import type { Session, RawFrame } from '../session';
import { get, getAll, getByIndex, put, write } from './db';
import { SCHEMA_VERSION, type RepLabel, type RepRecord, type SetRecord, type VideoRecord } from './types';

export const APP_VERSION = '0.2.0';

export interface SaveOptions {
  source: SetRecord['source'];
  subject: string;
  camera: SetRecord['camera'];
  poseModel: SetRecord['poseModel'];
  video?: { blob: Blob; mimeType: string; startTime: number } | null;
}

const uid = () => crypto.randomUUID();

/** Packs raw frames into compact typed arrays: times relative to `t0`, and 33×4 floats per frame. */
export function packFrames(frames: RawFrame[], t0: number): { t: Float32Array; landmarks: Float32Array } {
  const t = new Float32Array(frames.length);
  const landmarks = new Float32Array(frames.length * 33 * 4);
  frames.forEach((f, i) => {
    t[i] = f.t - t0;
    for (let j = 0; j < 33; j++) {
      const p = f.lm[j];
      const o = (i * 33 + j) * 4;
      landmarks[o] = p?.x ?? NaN;
      landmarks[o + 1] = p?.y ?? NaN;
      landmarks[o + 2] = p?.z ?? 0;
      landmarks[o + 3] = p?.visibility ?? 0;
    }
  });
  return { t, landmarks };
}

/** Saves a finished set and all its reps (and optionally its video). Returns the set id. */
export async function saveSession(session: Session<any>, opts: SaveOptions): Promise<string> {
  const setId = uid();
  const set: SetRecord = {
    id: setId,
    schema: SCHEMA_VERSION,
    exercise: session.exercise.id,
    createdAt: Date.now(),
    source: opts.source,
    subject: opts.subject.trim() || 'unknown',
    side: session.side,
    frameWidth: session.frameSize.width,
    frameHeight: session.frameSize.height,
    camera: opts.camera,
    poseModel: opts.poseModel,
    appVersion: APP_VERSION,
    repCount: session.count,
    hasVideo: !!opts.video,
    notes: '',
  };
  const reps: RepRecord[] = session.reps.map((r, index) => ({
    id: uid(),
    setId,
    index,
    exercise: set.exercise,
    type: r.type,
    number: r.number,
    ruleFaults: r.faults,
    label: null,
    startTime: r.startTime,
    endTime: r.endTime,
    ...packFrames(r.frames, r.startTime),
  }));
  await write(opts.video ? ['sets', 'reps', 'videos'] : ['sets', 'reps'], (tx) => {
    tx.objectStore('sets').put(set);
    for (const r of reps) tx.objectStore('reps').put(r);
    if (opts.video) tx.objectStore('videos').put({ setId, ...opts.video } satisfies VideoRecord);
  });
  void requestPersistence();
  return setId;
}

/** Asks the browser not to evict our data under storage pressure. Best effort. */
async function requestPersistence(): Promise<void> {
  try {
    if (navigator.storage?.persisted && !(await navigator.storage.persisted())) await navigator.storage.persist?.();
  } catch {
    /* not supported */
  }
}

export async function listSets(): Promise<SetRecord[]> {
  return (await getAll('sets')).sort((a, b) => b.createdAt - a.createdAt);
}

export const getSet = (id: string) => get('sets', id);

export async function getReps(setId: string): Promise<RepRecord[]> {
  return (await getByIndex('reps', 'setId', setId)).sort((a, b) => a.index - b.index);
}

export const getVideo = (setId: string) => get('videos', setId);

export async function setLabel(repId: string, label: RepLabel | null): Promise<RepRecord> {
  const rep = await get('reps', repId);
  if (!rep) throw new Error('Rep not found');
  const updated = { ...rep, label };
  await put('reps', updated);
  return updated;
}

/** Labels every still-unlabeled rep of a set with what the rules found. */
export async function acceptSuggestions(setId: string): Promise<RepRecord[]> {
  const reps = await getReps(setId);
  const now = Date.now();
  const updated = reps.map((r) =>
    r.label
      ? r
      : { ...r, label: { status: r.ruleFaults.length ? 'bad' : 'good', faults: [...r.ruleFaults], source: 'accepted', updatedAt: now } satisfies RepLabel },
  );
  await write(['reps'], (tx) => updated.forEach((r) => tx.objectStore('reps').put(r)));
  return updated;
}

export async function updateSet(id: string, patch: Partial<Pick<SetRecord, 'subject' | 'notes'>>): Promise<void> {
  const set = await get('sets', id);
  if (set) await put('sets', { ...set, ...patch });
}

export async function deleteSet(id: string): Promise<void> {
  const reps = await getReps(id);
  await write(['sets', 'reps', 'videos'], (tx) => {
    tx.objectStore('sets').delete(id);
    tx.objectStore('videos').delete(id);
    for (const r of reps) tx.objectStore('reps').delete(r.id);
  });
}

export async function deleteVideo(setId: string): Promise<void> {
  const set = await get('sets', setId);
  await write(['sets', 'videos'], (tx) => {
    tx.objectStore('videos').delete(setId);
    if (set) tx.objectStore('sets').put({ ...set, hasVideo: false });
  });
}

export async function deleteAll(): Promise<void> {
  await write(['sets', 'reps', 'videos'], (tx) => {
    tx.objectStore('sets').clear();
    tx.objectStore('reps').clear();
    tx.objectStore('videos').clear();
  });
}

export interface ExerciseStats {
  exercise: string;
  sets: number;
  reps: number;
  labeled: number;
  good: number;
  bad: number;
  subjects: number;
  faults: Record<string, number>;
}

/** Per-exercise totals for the data screen. */
export async function stats(): Promise<ExerciseStats[]> {
  const [sets, reps] = await Promise.all([getAll('sets'), getAll('reps')]);
  const by = new Map<string, ExerciseStats & { subjectSet: Set<string> }>();
  const entry = (ex: string) => {
    let e = by.get(ex);
    if (!e) by.set(ex, (e = { exercise: ex, sets: 0, reps: 0, labeled: 0, good: 0, bad: 0, subjects: 0, faults: {}, subjectSet: new Set() }));
    return e;
  };
  for (const s of sets) {
    const e = entry(s.exercise);
    e.sets++;
    e.subjectSet.add(s.subject);
  }
  for (const r of reps) {
    const e = entry(r.exercise);
    e.reps++;
    if (!r.label) continue;
    e.labeled++;
    e[r.label.status]++;
    for (const f of r.label.faults) e.faults[f] = (e.faults[f] ?? 0) + 1;
  }
  return [...by.values()].map(({ subjectSet, ...e }) => ({ ...e, subjects: subjectSet.size }));
}
