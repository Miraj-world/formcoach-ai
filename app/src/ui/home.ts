import { EXERCISES } from '../exercises';
import type { Settings } from '../settings';
import { saveSettings } from '../settings';
import { askVideoConsent } from './consent';
import { h } from './dom';

export function renderHome(root: HTMLElement, settings: Settings, nav: { live(id: string): void; video(id: string): void; data(): void }): void {
  const save = () => saveSettings(settings);

  const modelSel = h('select', { onchange: (e) => { settings.model = (e.target as HTMLSelectElement).value as Settings['model']; save(); } },
    h('option', { value: 'lite', selected: settings.model === 'lite' }, 'Lite (fastest)'),
    h('option', { value: 'full', selected: settings.model === 'full' }, 'Full (more accurate)'),
  );
  const target = h('input', { type: 'number', min: 0, max: 50, value: settings.targetReps, onchange: (e) => { settings.targetReps = Math.max(0, Number((e.target as HTMLInputElement).value) || 0); save(); } });
  const volume = h('input', { type: 'range', min: 0, max: 1, step: 0.1, value: settings.volume, oninput: (e) => { settings.volume = Number((e.target as HTMLInputElement).value); save(); } });
  const voice = h('select', { onchange: (e) => { settings.voiceMode = (e.target as HTMLSelectElement).value as Settings['voiceMode']; save(); } },
    h('option', { value: 'voice', selected: settings.voiceMode === 'voice' }, 'Voice'),
    h('option', { value: 'beep', selected: settings.voiceMode === 'beep' }, 'Beeps only'),
    h('option', { value: 'mute', selected: settings.voiceMode === 'mute' }, 'Muted'),
  );
  const debug = h('input', { type: 'checkbox', checked: settings.debug, onchange: (e) => { settings.debug = (e.target as HTMLInputElement).checked; save(); } });
  const subject = h('input', { type: 'text', value: settings.subject, maxlength: 40, placeholder: 'e.g. me, alex', onchange: (e) => { settings.subject = (e.target as HTMLInputElement).value.trim() || 'me'; save(); } });
  const saveVideo = h('input', {
    type: 'checkbox',
    checked: settings.saveVideo,
    disabled: !settings.saveReps,
    onchange: async () => {
      // Turning video on always goes through the consent dialog.
      if (saveVideo.checked) saveVideo.checked = await askVideoConsent();
      settings.saveVideo = saveVideo.checked;
      save();
    },
  });
  const saveReps = h('input', {
    type: 'checkbox',
    checked: settings.saveReps,
    onchange: () => {
      settings.saveReps = saveReps.checked;
      if (!saveReps.checked) settings.saveVideo = saveVideo.checked = false;
      saveVideo.disabled = !saveReps.checked;
      save();
    },
  });

  root.replaceChildren(
    h('div', { class: 'screen' },
      h('div', { class: 'brand' }, h('h1', {}, 'Form Coach'), h('span', { class: 'muted' }, 'live form feedback')),
      h('h3', {}, 'Live coaching'),
      h('div', { class: 'cards' },
        ...EXERCISES.map((e) =>
          h('button', { class: 'card', disabled: !e.exercise, onclick: () => nav.live(e.id) },
            h('span', { class: 'icon' }, e.icon),
            h('span', {}, h('div', { class: 'title' }, e.name), h('div', { class: 'sub' }, e.exercise ? 'Side view · live voice cues' : 'Coming soon')),
          ),
        ),
      ),
      h('h3', {}, 'Analyze a video'),
      h('button', { class: 'card', onclick: () => nav.video('squat') },
        h('span', { class: 'icon' }, '🎞️'),
        h('span', {}, h('div', { class: 'title' }, 'Upload a video'), h('div', { class: 'sub' }, 'Squat, push-up or curl · reps and faults on a timeline')),
      ),
      h('h3', {}, 'Training data'),
      h('button', { class: 'card', onclick: () => nav.data() },
        h('span', { class: 'icon' }, '🗂️'),
        h('span', {}, h('div', { class: 'title' }, 'My data'), h('div', { class: 'sub' }, 'Label saved reps · export for training')),
      ),
      h('div', { class: 'settings' },
        h('label', {}, 'Who is exercising (pseudonym)', subject),
        h('label', {}, 'Save reps for training', saveReps),
        h('label', {}, 'Also save video', saveVideo),
      ),
      h('h3', {}, 'Settings'),
      h('div', { class: 'settings' },
        h('label', {}, 'Target reps (0 = none)', target),
        h('label', {}, 'Feedback', voice),
        h('label', {}, 'Volume', volume),
        h('label', {}, 'Pose model', modelSel),
        h('label', {}, 'Debug panel', debug),
      ),
      h('p', { class: 'muted', style: 'font-size:13px' }, 'Fitness guidance, not medical advice. Everything runs and is stored on your phone.'),
    ),
  );
}
