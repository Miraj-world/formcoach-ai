import { h } from './dom';

const KEY = 'formcoach.disclaimerAccepted';

/** Shows the fitness disclaimer once, on first launch. */
export function showDisclaimerIfNeeded(): void {
  if (localStorage.getItem(KEY)) return;
  const modal = h(
    'div',
    { class: 'modal' },
    h(
      'div',
      { class: 'box' },
      h('h2', {}, 'Before you start'),
      h('p', { class: 'muted' }, 'Form Coach gives general fitness feedback. It is not medical advice and can make mistakes. Stop if anything hurts, and talk to a professional if you have an injury or health condition.'),
      h('p', { class: 'muted' }, 'Video is processed on your device and is not uploaded anywhere.'),
      h('button', { class: 'primary', onclick: () => { localStorage.setItem(KEY, '1'); modal.remove(); } }, 'I understand'),
    ),
  );
  document.body.append(modal);
}
