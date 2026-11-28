import { deleteSet, deleteVideo, getReps, getSet, getVideo, updateSet } from '../data/recorder';
import type { RepRecord, SetRecord } from '../data/types';
import { getExercise } from '../exercises';
import { h } from './dom';
import { renderLabelList } from './label';

/** The editable parts of a saved set: who it is, notes, labels, and its video if there is one. */
export async function renderSetEditor(set: SetRecord): Promise<{ el: HTMLElement; cleanup(): void }> {
  const exercise = getExercise(set.exercise);
  const reps = await getReps(set.id);
  let videoUrl: string | null = null;
  let videoEl: HTMLVideoElement | null = null;
  let stopAt = 0;
  let seek: ((rep: RepRecord) => void) | undefined;

  if (set.hasVideo) {
    const v = await getVideo(set.id);
    if (v) {
      videoUrl = URL.createObjectURL(v.blob);
      videoEl = h('video', { src: videoUrl, controls: true, playsinline: true, muted: true, class: 'setvideo' });
      videoEl.addEventListener('timeupdate', () => {
        if (stopAt && videoEl!.currentTime >= stopAt) {
          videoEl!.pause();
          stopAt = 0;
        }
      });
      const startTime = v.startTime;
      seek = (rep: RepRecord) => {
        videoEl!.currentTime = Math.max(0, (rep.startTime - startTime) / 1000 - 0.3);
        stopAt = (rep.endTime - startTime) / 1000 + 0.3;
        void videoEl!.play();
      };
    }
  }

  const subject = h('input', {
    type: 'text', value: set.subject, maxlength: 40,
    onchange: () => void updateSet(set.id, { subject: subject.value.trim() || 'unknown' }),
  });
  const notes = h('input', {
    type: 'text', value: set.notes, maxlength: 200, placeholder: 'e.g. tired, new shoes, low light',
    onchange: () => void updateSet(set.id, { notes: notes.value }),
  });

  const el = h('div', { class: 'seteditor' },
    h('div', { class: 'settings' },
      h('label', {}, 'Person (pseudonym)', subject),
      h('label', {}, 'Notes', notes),
    ),
    videoEl,
    exercise
      ? renderLabelList(set, reps, exercise, { onSeek: seek })
      : h('p', { class: 'error' }, `Unknown exercise "${set.exercise}".`),
  );
  return { el, cleanup: () => { if (videoUrl) URL.revokeObjectURL(videoUrl); } };
}

/** Review screen for one saved set, opened from My data. */
export function renderSetView(root: HTMLElement, setId: string, nav: { back(): void }): () => void {
  let cleanup = () => {};
  const screen = h('div', { class: 'screen' },
    h('div', { class: 'row-actions', style: 'flex:none' }, h('button', { style: 'flex:none', onclick: () => nav.back() }, '← My data')),
    h('p', { class: 'muted' }, 'Loading…'),
  );
  root.replaceChildren(screen);

  void (async () => {
    const set = await getSet(setId);
    if (!set) return nav.back();
    const ex = getExercise(set.exercise);
    const editor = await renderSetEditor(set);
    cleanup = editor.cleanup;
    const date = new Date(set.createdAt);
    screen.replaceChildren(
      screen.firstElementChild!,
      h('h1', {}, ex?.name ?? set.exercise),
      h('p', { class: 'muted' }, `${date.toLocaleString()} · ${set.source === 'video' ? 'from video' : 'live'} · ${set.repCount} reps · ${set.side ?? '?'} side · ${set.poseModel} model`),
      editor.el,
      h('div', { class: 'row-actions' },
        set.hasVideo
          ? h('button', { onclick: async () => { if (confirm('Delete the video of this set? The reps and labels stay.')) { await deleteVideo(set.id); nav.back(); } } }, 'Delete video')
          : null,
        h('button', { class: 'danger', onclick: async () => { if (confirm('Delete this set, its reps and labels? This cannot be undone.')) { await deleteSet(set.id); nav.back(); } } }, 'Delete set'),
      ),
    );
  })();

  return () => cleanup();
}
