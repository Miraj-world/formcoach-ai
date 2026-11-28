import { h } from './dom';

/** Explicit opt-in for saving video. Resolves true only if the person agrees. */
export function askVideoConsent(): Promise<boolean> {
  return new Promise((resolve) => {
    const close = (ok: boolean) => {
      modal.remove();
      resolve(ok);
    };
    const modal = h('div', { class: 'modal' },
      h('div', { class: 'box' },
        h('h2', {}, 'Save video of your sets?'),
        h('p', {}, 'By default only body landmarks (joint positions) are saved. If you turn this on:'),
        h('ul', { class: 'muted' },
          h('li', {}, 'The camera video of each set is stored on this phone, next to its reps.'),
          h('li', {}, 'Nothing is uploaded. Videos only leave the phone if you export them and tick "Include saved videos".'),
          h('li', {}, 'You can delete any video, or all data, from My data at any time.'),
          h('li', {}, 'Only record other people if they have agreed to it.'),
        ),
        h('p', { class: 'muted small' }, 'Video uses about 10 MB per minute of exercise.'),
        h('div', { class: 'row-actions' },
          h('button', { onclick: () => close(false) }, 'No thanks'),
          h('button', { class: 'primary', onclick: () => close(true) }, 'I agree, save video'),
        ),
      ),
    );
    document.body.append(modal);
  });
}
