import type { PoseModel } from './pose';
import type { VoiceMode } from './speaker';

export interface Settings {
  model: PoseModel;
  targetReps: number;
  voiceMode: VoiceMode;
  volume: number;
  debug: boolean;
  /** Save every set's reps (landmarks only) for labeling and training. */
  saveReps: boolean;
  /** Also save the camera video. Only true after the person agreed to the consent dialog. */
  saveVideo: boolean;
  /** Pseudonym for whoever is exercising; stored with each set. */
  subject: string;
}

const KEY = 'formcoach.settings';
const DEFAULTS: Settings = {
  model: 'lite',
  targetReps: 10,
  voiceMode: 'voice',
  volume: 1,
  debug: false,
  saveReps: true,
  saveVideo: false,
  subject: 'me',
};

export function loadSettings(): Settings {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveSettings(s: Settings): void {
  localStorage.setItem(KEY, JSON.stringify(s));
}
