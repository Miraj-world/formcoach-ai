import { acceptSuggestions, setLabel } from '../data/recorder';
import type { RepLabel, RepRecord, SetRecord } from '../data/types';
import type { Exercise } from '../exercises/types';
import { h } from './dom';
import { createReplay } from './replay';

/**
 * Rep-by-rep labeling list. Each rep gets Good / Bad and fault chips; the rule findings are shown
 * as suggestions (dashed) but are not a label until the person picks. Changes save immediately.
 */
export function renderLabelList(
  set: SetRecord,
  initial: RepRecord[],
  exercise: Exercise<any>,
  opts: { onSeek?: (rep: RepRecord) => void } = {},
): HTMLElement {
  const reps = new Map(initial.map((r) => [r.id, r]));
  const faultIds = Object.keys(exercise.faults);

  const progress = h('span', { class: 'muted' });
  const acceptBtn = h('button', { onclick: () => void acceptAll() }, 'Accept suggestions for the rest');
  const list = h('div', { class: 'labellist' });
  const updateProgress = () => {
    const all = [...reps.values()];
    const done = all.filter((r) => r.label).length;
    progress.textContent = `Labeled ${done} of ${all.length}`;
    acceptBtn.disabled = done === all.length;
  };

  /** Writes run one after another so a fast second tap can't be overtaken by the first. */
  let writes: Promise<unknown> = Promise.resolve();

  /**
   * Applies a change to the rep's LATEST label (not the one the row was drawn with), updates the
   * screen at once, then saves in the background.
   */
  function save(repId: string, change: (cur: RepLabel | null, rep: RepRecord) => RepLabel | null) {
    const rep = reps.get(repId)!;
    const label = change(rep.label, rep);
    const updated = { ...rep, label };
    reps.set(repId, updated);
    rows.get(repId)?.replaceWith(row(updated));
    updateProgress();
    writes = writes.then(() => setLabel(repId, label)).catch((e) => alert(`Could not save label: ${e instanceof Error ? e.message : e}`));
  }

  async function acceptAll() {
    acceptBtn.disabled = true;
    await writes;
    for (const r of await acceptSuggestions(set.id)) {
      reps.set(r.id, r);
      rows.get(r.id)?.replaceWith(row(r));
    }
    updateProgress();
  }

  const rows = new Map<string, HTMLElement>();
  function row(rep: RepRecord): HTMLElement {
    const label = rep.label;
    const statusOf = () => {
      const l = reps.get(rep.id)?.label;
      return l ? (l.status === 'good' ? 'good' : 'bad') : 'neutral';
    };
    const manual = (status: RepLabel['status'], faults: string[]): RepLabel => ({ status, faults, source: 'manual', updatedAt: Date.now() });

    const goodBtn = h('button', {
      class: `lbl good ${label?.status === 'good' ? 'on' : ''}`,
      onclick: () => save(rep.id, (cur) => (cur?.status === 'good' ? null : manual('good', []))),
    }, '✓ Good');
    const badBtn = h('button', {
      class: `lbl bad ${label?.status === 'bad' ? 'on' : ''}`,
      // Bad starts from the rule suggestions unless faults were already picked.
      onclick: () => save(rep.id, (cur, r) => (cur?.status === 'bad' ? null : manual('bad', cur?.faults.length ? cur.faults : [...r.ruleFaults]))),
    }, '✗ Bad');

    const chips = faultIds.map((id) => {
      const on = label?.status === 'bad' && label.faults.includes(id);
      const suggested = !label && rep.ruleFaults.includes(id);
      return h('button', {
        class: `fchip ${on ? 'on' : ''} ${suggested ? 'suggested' : ''}`,
        title: suggested ? 'Suggested by the rules' : '',
        onclick: () =>
          save(rep.id, (cur) => {
            const base = cur?.status === 'bad' ? cur.faults : [];
            return manual('bad', base.includes(id) ? base.filter((f) => f !== id) : [...base, id]);
          }),
      }, exercise.faults[id].label);
    });

    const title = rep.type === 'rep' ? `Rep ${rep.number}` : 'Not counted';
    const secs = ((rep.endTime - rep.startTime) / 1000).toFixed(1);
    const rules = rep.ruleFaults.length ? rep.ruleFaults.map((f) => exercise.faults[f]?.label ?? f).join(', ') : 'no faults';
    const state = label ? (label.source === 'accepted' ? 'accepted' : 'labeled') : 'unlabeled';

    const el = h('div', { class: `labelrow ${state}` },
      createReplay(rep, set.frameWidth, set.frameHeight, set.side, statusOf),
      h('div', { class: 'labelbody' },
        h('div', { class: 'labelhead' },
          h('strong', {}, title),
          h('span', { class: 'muted' }, ` ${secs} s · rules: ${rules}`),
          opts.onSeek ? h('button', { class: 'ghost seek', title: 'Play in video', onclick: () => opts.onSeek!(rep) }, '▶') : null,
        ),
        h('div', { class: 'lblbtns' }, goodBtn, badBtn),
        h('div', { class: 'fchips' }, ...chips),
      ),
    );
    rows.set(rep.id, el);
    return el;
  }

  list.append(...initial.map(row));
  updateProgress();
  return h('div', { class: 'labeling' },
    h('div', { class: 'labeltop' }, progress, acceptBtn),
    h('p', { class: 'muted small' }, 'Watch each replay (tap it for slow motion) and mark what you saw. Dashed faults are what the rules suggest. Your labels train the form model, so correct the rules when they are wrong.'),
    list,
  );
}
