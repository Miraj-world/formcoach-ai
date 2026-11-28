import type { PoseLandmarker } from '@mediapipe/tasks-vision';
import { drawSkeleton } from '../draw';
import { EXERCISES, getExercise } from '../exercises';
import type { Landmarks, Side } from '../landmarks';
import { createPoseLandmarker } from '../pose';
import { Session, type RepResult } from '../session';
import type { Settings } from '../settings';
import { saveSession } from '../data/recorder';
import { formatTime, h } from './dom';

/** Analysis step for uploaded videos. Each frame is seeked to, so results do not depend on device speed. */
const STEP_S = 1 / 30;

interface FrameRecord {
  t: number;
  landmarks: Landmarks;
  side: Side;
}

export function renderVideo(root: HTMLElement, exerciseId: string, settings: Settings, nav: { home(): void; openSet(id: string): void }): () => void {
  let exercise = getExercise(exerciseId);
  if (!exercise) {
    nav.home();
    return () => {};
  }
  let disposed = false;
  let landmarker: PoseLandmarker | null = null;
  let objectUrl: string | null = null;
  let raf = 0;

  const file = h('input', { type: 'file', accept: 'video/*', onchange: () => void analyze() });
  const hint = () => `Pick a side-view video of a ${exercise!.name.toLowerCase()} set. It stays on your device.`;
  const status = h('p', { class: 'muted' }, hint());
  const title = h('h1', {}, 'Analyze a video');
  const picker = h('select', {
    onchange: () => {
      exercise = getExercise(picker.value) ?? exercise;
      if (file.files?.[0]) void analyze();
      else status.textContent = hint();
    },
  }, ...EXERCISES.filter((e) => e.exercise).map((e) => h('option', { value: e.id, selected: e.id === exerciseId }, e.name)));
  const bar = h('div');
  const progress = h('div', { class: 'progress' }, bar);
  progress.hidden = true;
  const video = h('video', { playsinline: true, muted: true, controls: true });
  const canvas = h('canvas');
  const ctx = canvas.getContext('2d')!;
  const wrap = h('div', { class: 'videowrap' }, video, canvas);
  canvas.style.pointerEvents = 'none';
  wrap.hidden = true;
  const timeline = h('div', { class: 'timeline' });
  timeline.hidden = true;
  const results = h('div', { class: 'replist' });
  const saveSlot = h('div', {});

  root.replaceChildren(
    h('div', { class: 'screen' },
      h('div', { class: 'row-actions', style: 'flex:none' }, h('button', { style: 'flex:none', onclick: () => nav.home() }, '← Home')),
      title,
      h('div', { class: 'settings' }, h('label', {}, 'Exercise', picker), file),
      status, progress, wrap, timeline, results,
    ),
  );

  const seek = (t: number) =>
    new Promise<void>((resolve) => {
      video.addEventListener('seeked', () => resolve(), { once: true });
      video.currentTime = t;
    });

  async function analyze() {
    const f = file.files?.[0];
    if (!f) return;
    file.disabled = true;
    cancelAnimationFrame(raf);
    results.replaceChildren();
    saveSlot.replaceChildren();
    timeline.replaceChildren();
    timeline.hidden = true;
    try {
      status.textContent = 'Loading pose model…';
      // A fresh landmarker per video: VIDEO mode needs timestamps that only ever increase.
      landmarker?.close();
      landmarker = (await createPoseLandmarker(settings.model)).landmarker;
      if (disposed) return;

      if (objectUrl) URL.revokeObjectURL(objectUrl);
      objectUrl = URL.createObjectURL(f);
      video.src = objectUrl;
      await new Promise<void>((res, rej) => {
        video.onloadeddata = () => res();
        video.onerror = () => rej(new Error('This video format could not be opened.'));
      });
      wrap.hidden = false;
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      wrap.style.aspectRatio = `${video.videoWidth} / ${video.videoHeight}`;

      const session = new Session(exercise!);
      const frames: FrameRecord[] = [];
      const duration = video.duration;
      progress.hidden = false;
      status.textContent = 'Analyzing…';
      for (let t = 0; t < duration && !disposed; t += STEP_S) {
        await seek(t);
        const ms = t * 1000;
        const res = landmarker.detectForVideo(video, ms);
        const lm = res.landmarks[0];
        if (lm) {
          const r = session.process(lm, video.videoWidth, video.videoHeight, ms);
          frames.push({ t: ms, landmarks: r.landmarks, side: r.side });
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          drawSkeleton(ctx, r.landmarks, r.side, 'neutral');
        }
        bar.style.width = `${(t / duration) * 100}%`;
      }
      if (disposed) return;
      bar.style.width = '100%';
      showResults(session, frames, duration * 1000);
      await saveForLabeling(session, f);
    } catch (e) {
      status.textContent = e instanceof Error ? e.message : String(e);
      status.className = 'error';
    } finally {
      file.disabled = false;
    }
  }

  async function saveForLabeling(session: Session<any>, f: File) {
    if (!settings.saveReps || session.reps.length === 0) return;
    try {
      const setId = await saveSession(session, {
        source: 'video',
        subject: settings.subject,
        camera: null,
        poseModel: settings.model,
        // Session times are video time in ms, so the video starts at 0.
        video: settings.saveVideo ? { blob: f, mimeType: f.type || 'video/mp4', startTime: 0 } : null,
      });
      saveSlot.replaceChildren(
        h('button', { class: 'primary', style: 'width:100%', onclick: () => nav.openSet(setId) }, `Label these ${session.reps.length} reps →`),
      );
    } catch (e) {
      saveSlot.replaceChildren(h('p', { class: 'error' }, `Could not save: ${e instanceof Error ? e.message : e}`));
    }
  }

  function showResults(session: Session<any>, frames: FrameRecord[], durationMs: number) {
    const ex = session.exercise;
    const common = session.mostCommonFault();
    status.className = '';
    status.textContent = `${session.count} reps · ${session.goodCount} good${common ? ` · most common fault: ${ex.faults[common]?.label}` : ''}. Tap a rep to jump to it.`;

    const goTo = (r: RepResult) => {
      video.currentTime = r.startTime / 1000;
      void video.play();
    };
    timeline.hidden = false;
    timeline.replaceChildren(
      ...session.reps.map((r) => {
        const seg = h('div', { class: `seg ${r.type === 'partial' ? 'partial' : r.good ? 'good' : 'bad'}`, title: r.faults.join(', ') || 'good', onclick: () => goTo(r) });
        seg.style.left = `${(r.startTime / durationMs) * 100}%`;
        seg.style.width = `${Math.max(0.5, ((r.endTime - r.startTime) / durationMs) * 100)}%`;
        return seg;
      }),
    );
    results.replaceChildren(
      ...session.reps.map((r) =>
        h('button', { class: `repitem ${r.good ? 'good' : ''}`, onclick: () => goTo(r) },
          h('span', {}, `${r.type === 'rep' ? `${r.good ? '✅' : '⚠️'} Rep ${r.number}` : '↺ Not counted'}  `, h('span', { class: 'muted' }, formatTime(r.startTime))),
          h('span', { class: 'faults' }, r.faults.length ? r.faults.map((f) => ex.faults[f]?.label ?? f).join(', ') : 'Good form'),
        ),
      ),
    );

    // During playback, draw the recorded skeleton nearest to the current time.
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const t = video.currentTime * 1000;
      let lo = 0;
      let hi = frames.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (frames[mid].t < t) lo = mid + 1;
        else hi = mid;
      }
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const fr = frames[lo];
      if (fr && Math.abs(fr.t - t) < 100) {
        const rep = session.reps.find((r) => t >= r.startTime && t <= r.endTime);
        drawSkeleton(ctx, fr.landmarks, fr.side, rep ? (rep.good ? 'good' : 'bad') : 'neutral');
      }
    };
    void seek(0).then(draw);
  }

  return () => {
    disposed = true;
    cancelAnimationFrame(raf);
    landmarker?.close();
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  };
}
