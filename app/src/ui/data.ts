import { buildExport, canShareFile, downloadFile, shareFile } from '../data/export';
import { deleteAll, listSets, stats } from '../data/recorder';
import { EXERCISES, getExercise } from '../exercises';
import { h } from './dom';

/** Labeled reps per exercise the brief aims for before training. */
const TARGET_LABELED = 300;

export function renderData(root: HTMLElement, nav: { home(): void; openSet(id: string): void }): void {
  const body = h('div', { class: 'screen' },
    h('div', { class: 'row-actions', style: 'flex:none' }, h('button', { style: 'flex:none', onclick: () => nav.home() }, '← Home')),
    h('h1', {}, 'My data'),
    h('p', { class: 'muted' }, 'Loading…'),
  );
  root.replaceChildren(body);
  void load();

  async function load() {
    const [sets, perExercise] = await Promise.all([listSets(), stats()]);
    const hasVideos = sets.some((s) => s.hasVideo);

    const statCards = EXERCISES.filter((e) => e.exercise).map((e) => {
      const s = perExercise.find((x) => x.exercise === e.id);
      const labeled = s?.labeled ?? 0;
      const pct = Math.min(100, (labeled / TARGET_LABELED) * 100);
      return h('div', { class: 'datacard' },
        h('div', { class: 'datahead' }, h('strong', {}, `${e.icon} ${e.name}`), h('span', { class: 'muted' }, `${labeled} / ${TARGET_LABELED} labeled`)),
        h('div', { class: 'progress' }, (() => { const d = h('div'); d.style.width = `${pct}%`; return d; })()),
        h('div', { class: 'muted small' },
          s ? `${s.reps} reps in ${s.sets} ${s.sets === 1 ? 'set' : 'sets'} · ${s.good} good, ${s.bad} bad · ${s.subjects} ${s.subjects === 1 ? 'person' : 'people'}` : 'No reps yet',
        ),
      );
    });

    const includeVideos = h('input', { type: 'checkbox' });
    const exportStatus = h('p', { class: 'muted small' });
    const run = async (mode: 'download' | 'share') => {
      exportStatus.textContent = 'Building export…';
      try {
        const { blob, filename, reps } = await buildExport({ includeVideos: includeVideos.checked });
        if (mode === 'share') await shareFile(blob, filename);
        else downloadFile(blob, filename);
        exportStatus.textContent = `${reps} reps · ${(blob.size / 1024 / 1024).toFixed(1)} MB · ${filename}`;
      } catch (e) {
        if (e instanceof DOMException && e.name === 'AbortError') exportStatus.textContent = 'Share cancelled.';
        else exportStatus.textContent = `Export failed: ${e instanceof Error ? e.message : e}`;
      }
    };

    const exportBox = h('div', { class: 'settings' },
      hasVideos ? h('label', {}, 'Include saved videos', includeVideos) : null,
      h('div', { class: 'row-actions' },
        h('button', { class: 'primary', disabled: sets.length === 0, onclick: () => void run('download') }, 'Download ZIP'),
        canShareFile() ? h('button', { disabled: sets.length === 0, onclick: () => void run('share') }, 'Share…') : null,
      ),
      exportStatus,
    );

    const setRows = sets.map((s) => {
      const ex = getExercise(s.exercise);
      const date = new Date(s.createdAt);
      return h('button', { class: 'repitem', onclick: () => nav.openSet(s.id) },
        h('span', {},
          h('strong', {}, ex?.name ?? s.exercise),
          h('span', { class: 'muted' }, `  ${date.toLocaleDateString()} ${date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`),
          h('div', { class: 'muted small' }, `${s.subject} · ${s.source === 'video' ? 'from video' : 'live'}${s.hasVideo ? ' · 🎥' : ''}`),
        ),
        h('span', { class: 'faults', 'data-set': s.id }, `${s.repCount} reps`),
      );
    });

    body.replaceChildren(...[
      body.firstElementChild!,
      h('h1', {}, 'My data'),
      h('p', { class: 'muted' }, 'Reps are saved on this phone as body landmarks (not video, unless you turned that on). Label them, then export the ZIP for training.'),
      ...statCards,
      h('h3', {}, 'Export'),
      exportBox,
      h('h3', {}, `Sets (${sets.length})`),
      sets.length ? h('div', { class: 'replist' }, ...setRows) : h('p', { class: 'muted' }, 'No sets yet. Do a set, then label it on the summary screen.'),
      sets.length
        ? h('button', {
            class: 'danger',
            onclick: async () => {
              if (!confirm(`Delete all ${sets.length} sets and their labels from this phone? This cannot be undone. Export first if you want a copy.`)) return;
              await deleteAll();
              void load();
            },
          }, 'Delete all data')
        : null,
    ].filter((n): n is HTMLElement => !!n));
  }
}
