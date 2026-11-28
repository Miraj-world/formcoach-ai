import type { Cue } from './cues';

export type VoiceMode = 'voice' | 'beep' | 'mute';

/** Speaks cues with the Web Speech API, or plays beeps in beep-only mode. */
export class Speaker {
  mode: VoiceMode = 'voice';
  volume = 1;
  private audio: AudioContext | null = null;
  private voice: SpeechSynthesisVoice | null = null;

  constructor() {
    if ('speechSynthesis' in window) {
      const pick = () => {
        const voices = speechSynthesis.getVoices();
        this.voice = voices.find((v) => v.lang.startsWith('en') && v.localService) ?? voices.find((v) => v.lang.startsWith('en')) ?? null;
      };
      pick();
      speechSynthesis.addEventListener?.('voiceschanged', pick);
    }
  }

  /**
   * Android Chrome only allows speech and audio after a user tap. Call this from a click handler
   * (e.g. the Start button) before the set begins.
   */
  unlock(): void {
    if (!this.audio) {
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (Ctx) this.audio = new Ctx();
    }
    void this.audio?.resume();
    if ('speechSynthesis' in window) {
      const u = new SpeechSynthesisUtterance(' ');
      u.volume = 0;
      speechSynthesis.speak(u);
    }
  }

  play(cue: Cue): void {
    if (this.mode === 'mute' || this.volume <= 0) return;
    if (this.mode === 'beep') {
      if (cue.kind === 'fault') this.beep([330, 330]);
      else this.beep([880]);
      return;
    }
    this.say(cue.text);
  }

  say(text: string): void {
    if (this.mode !== 'voice' || !('speechSynthesis' in window)) return;
    // Drop anything still queued: a stale cue is worse than none.
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    if (this.voice) u.voice = this.voice;
    u.lang = this.voice?.lang ?? 'en-US';
    u.rate = 1.1;
    u.volume = this.volume;
    speechSynthesis.speak(u);
  }

  private beep(freqs: number[]): void {
    const ctx = this.audio;
    if (!ctx) return;
    let t = ctx.currentTime;
    for (const f of freqs) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = f;
      gain.gain.setValueAtTime(0.3 * this.volume, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.16);
      t += 0.2;
    }
  }
}
