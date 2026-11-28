import { getSet } from '../data/recorder';
import type { Session } from '../session';
import { formatTime, h } from './dom';
import { renderSetEditor } from './setview';

/**
 * End-of-set screen: stats, then the labeling list if the set was saved.
 * `saved` is the set id, or an error message string if saving failed, or null if saving is off.
 */
export function renderSummary(
  root: HTMLElement,
  session: Session<any>,
  saved: { setId: string } | { error: string } | null,
  nav: { home(): void; again(): void },
): () => void {
  const ex = session.exercise;
  const common = session.mostCommonFault();
  const t0 = session.reps[0]?.startTime ?? 0;
  let cleanup = () => {};

  const labelSlot = h('div', {});
  if (saved && 'setId' in saved) {
    labelSlot.append(h('p', { class: 'muted' }, 'Loading reps…'));
    void (async () => {
      const set = await getSet(saved.setId);
      if (!set) return;
      const editor = await renderSetEditor(set);
      cleanup = editor.cleanup;
      labelSlot.replaceChildren(h('h3', {}, 'Label your reps'), editor.el);
    })();
  } else if (saved && 'error' in saved) {
    labelSlot.append(h('p', { class: 'error' }, `Could not save this set: ${saved.error}`));
  } else {
    labelSlot.append(h('p', { class: 'muted small' }, 'Saving reps is off (Settings → Save reps for training), so this set is not kept.'));
  }

  const repList = h('div', { class: 'replist' },
    ...session.reps.map((r) =>
      h('div', { class: `repitem ${r.good ? 'good' : ''}` },
        h('span', {}, r.type === 'rep' ? `${r.good ? '✅' : '⚠️'} Rep ${r.number}` : '↺ Not counted', h('span', { class: 'muted' }, `  ${formatTime(r.startTime - t0)} · ${((r.endTime - r.startTime) / 1000).toFixed(1)} s`)),
        h('span', { class: 'faults' }, r.faults.length ? r.faults.map((f) => ex.faults[f]?.label ?? f).join(', ') : 'Good form'),
      ),
    ),
  );

  root.replaceChildren(
    h('div', { class: 'screen' },
      h('h1', {}, 'Set summary'),
      h('div', { class: 'muted' }, ex.name),
      h('div', { class: 'stats' },
        h('div', { class: 'stat' }, h('div', { class: 'v' }, String(session.count)), h('div', { class: 'k' }, 'reps')),
        h('div', { class: 'stat' }, h('div', { class: 'v' }, String(session.goodCount)), h('div', { class: 'k' }, 'good reps')),
        h('div', { class: 'stat' }, h('div', { class: 'v', style: 'font-size:16px;padding-top:8px' }, common ? (ex.faults[common]?.label ?? common) : '—'), h('div', { class: 'k' }, 'most common fault')),
      ),
      common ? h('p', {}, `Tip: ${ex.faults[common]?.cue ?? ''}.`) : h('p', {}, 'Clean set. Nice work!'),
      // When the labeling list is shown it already lists every rep, so skip the plain list.
      saved && 'setId' in saved ? null : repList,
      labelSlot,
      h('div', { class: 'row-actions' },
        h('button', { onclick: () => nav.home() }, 'Home'),
        h('button', { class: 'primary', onclick: () => nav.again() }, 'Another set'),
      ),
    ),
  );
  return () => cleanup();
}
