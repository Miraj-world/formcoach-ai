import type { PoseLandmarker } from '@mediapipe/tasks-vision';
import { startCamera, stopCamera, type Facing } from '../camera';
import { CueEngine, DEFAULT_CUE_OPTIONS, type Cue } from '../cues';
import { drawSkeleton } from '../draw';
import { getExercise } from '../exercises';
import type { Exercise } from '../exercises/types';
import { pickSide } from '../geometry';
import { idx, isVisible, type Landmarks } from '../landmarks';
import { createPoseLandmarker } from '../pose';
import { Session, type RepResult } from '../session';
import type { Settings } from '../settings';
import { saveSettings } from '../settings';
import { Speaker, type VoiceMode } from '../speaker';
import { saveSession } from '../data/recorder';
import { startRecording, type Recording } from '../videorec';
import { h } from './dom';

type State = 'loading' | 'setup' | 'countdown' | 'active' | 'done';

const VOICE_LABEL: Record<VoiceMode, string> = { voice: '🔊', beep: '🔔', mute: '🔇' };
const NEXT_VOICE: Record<VoiceMode, VoiceMode> = { voice: 'beep', beep: 'mute', mute: 'voice' };

/** Every required joint on the camera-facing side is visible and inside the frame. */
export function bodyInFrame(lm: Landmarks | undefined, ex: Exercise<any>): boolean {
  if (!lm) return false;
  const side = pickSide(lm);
  return ex.requiredJoints.every((j) => {
    const p = lm[idx(side, j)];
    return isVisible(p, 0.6) && p.x > 0.01 && p.x < 0.99 && p.y > 0.01 && p.y < 0.99;
  });
}

export function renderLive(
  root: HTMLElement,
  exerciseId: string,
  settings: Settings,
  nav: { home(): void; summary(session: Session<any>, saved: { setId: string } | { error: string } | null): void },
): () => void {
  const exercise = getExercise(exerciseId);
  if (!exercise) {
    nav.home();
    return () => {};
  }

  let state: State = 'loading';
  let facing: Facing = 'user';
  let landmarker: PoseLandmarker | null = null;
  let raf = 0;
  let lastVideoTime = -1;
  let inFrameSince: number | null = null;
  let session: Session<any> | null = null;
  let lastRepStatus: { good: boolean; at: number } | null = null;
  let wakeLock: { release(): Promise<void> } | null = null;
  let disposed = false;
  let recording: Recording | null = null;
  const timers: number[] = [];

  const speaker = new Speaker();
  speaker.mode = settings.voiceMode;
  speaker.volume = settings.volume;
  const cues = new CueEngine(exercise.faults, { ...DEFAULT_CUE_OPTIONS, targetReps: settings.targetReps });

  // ---------- DOM ----------
  const video = h('video', { playsinline: true, muted: true, autoplay: true });
  const canvas = h('canvas');
  const ctx = canvas.getContext('2d')!;
  const stage = h('div', { class: 'stage mirror' }, video, canvas);

  const countN = h('div', { class: 'n' }, '0');
  const countLabel = h('div', { class: 'label' }, settings.targetReps ? `of ${settings.targetReps} reps` : 'reps');
  const counter = h('div', { class: 'counter' }, countN, countLabel);
  const cueEl = h('div', { class: 'cue' });
  const feed = h('div', { class: 'repfeed' });
  const debugEl = h('div', { class: 'debug' });
  debugEl.hidden = !settings.debug;

  const voiceBtn = h('button', { title: 'Voice / beeps / mute', onclick: () => {
    speaker.mode = NEXT_VOICE[speaker.mode];
    settings.voiceMode = speaker.mode;
    saveSettings(settings);
    voiceBtn.textContent = VOICE_LABEL[speaker.mode];
  } }, VOICE_LABEL[speaker.mode]);
  const flipBtn = h('button', { title: 'Switch camera', onclick: () => void flip() }, '🔄');
  const debugBtn = h('button', { title: 'Debug panel', onclick: () => {
    settings.debug = !settings.debug;
    saveSettings(settings);
    debugEl.hidden = !settings.debug;
  } }, '🐞');
  const topbar = h('div', { class: 'topbar' },
    h('button', { onclick: () => nav.home() }, '←'),
    h('strong', {}, exercise.name),
    h('div', { class: 'spacer' }),
    voiceBtn, flipBtn, debugBtn,
  );

  const endBtn = h('button', { class: 'primary', onclick: () => void finish() }, 'End set');
  const bottombar = h('div', { class: 'bottombar' }, feed, h('div', { class: 'actions' }, endBtn));
  bottombar.hidden = true;
  counter.hidden = true;

  const checkEl = h('div', { class: 'check' }, h('span', { class: 'dot' }), h('span', {}, 'Step into frame…'));
  const startBtn = h('button', { class: 'primary', disabled: true, onclick: () => startCountdown() }, 'Start set');
  const setup = h('div', { class: 'setup' },
    h('h3', {}, `Set up: ${exercise.name}`),
    h('ul', {}, ...exercise.setupHints.map((t) => h('li', {}, t))),
    checkEl,
    startBtn,
  );
  setup.hidden = true;

  const loading = h('div', { class: 'loading' }, h('div', {}, h('h3', {}, 'Loading pose model…'), h('p', { class: 'muted' }, 'First load downloads ~6 MB.')));
  stage.append(topbar, counter, cueEl, debugEl, bottombar, setup, loading);
  root.replaceChildren(stage);

  // ---------- helpers ----------
  const later = (fn: () => void, ms: number) => timers.push(window.setTimeout(fn, ms));

  function showCue(cue: Cue) {
    cueEl.textContent = cue.text;
    cueEl.className = `cue show ${cue.kind === 'fault' ? 'fault' : 'good'}`;
    later(() => cueEl.classList.remove('show'), 1600);
    speaker.play(cue);
  }

  function setChecking(ok: boolean) {
    checkEl.classList.toggle('ok', ok);
    checkEl.lastElementChild!.textContent = ok ? 'Whole body in frame ✓' : 'Step back until your whole body is in frame';
  }

  let fpsFrames = 0;
  let fpsStart = performance.now();
  let fps = 0;

  function updateDebug(values: Record<string, number>, phase: string, side: string) {
    if (debugEl.hidden) return;
    const rows: [string, string][] = [
      ['fps', fps.toFixed(0)],
      ['state', state === 'active' ? phase : state],
      ['side', side],
      ...Object.entries(values).map(([k, v]) => [k, Number.isFinite(v) ? v.toFixed(0) + '°' : '–'] as [string, string]),
    ];
    debugEl.replaceChildren(...rows.map(([k, v]) => h('div', { class: 'row' }, h('span', { class: 'muted' }, k), h('span', {}, v))));
  }

  function onRep(rep: RepResult, now: number) {
    if (!session) return;
    countN.textContent = String(session.count);
    const faultText = rep.faults.map((f) => exercise!.faults[f]?.label ?? f).join(', ');
    const chip =
      rep.type === 'partial'
        ? h('span', { class: 'chip partial' }, `↺ not counted · ${faultText || 'partial'}`)
        : h('span', { class: `chip ${rep.good ? 'good' : 'bad'}` }, `${rep.good ? '✅' : '⚠️'} ${rep.number}${faultText ? ' · ' + faultText : ''}`);
    feed.prepend(chip);
    if (rep.type === 'rep') lastRepStatus = { good: rep.good, at: now };

    if (settings.targetReps && session.count >= settings.targetReps) {
      void finish();
      return;
    }
    const cue = cues.onRep(rep, now);
    if (cue) showCue(cue);
  }

  // ---------- main loop ----------
  function loop() {
    raf = requestAnimationFrame(loop);
    if (!landmarker || video.readyState < 2 || video.currentTime === lastVideoTime) return;
    lastVideoTime = video.currentTime;
    const now = performance.now();
    const w = video.videoWidth;
    const hgt = video.videoHeight;
    if (canvas.width !== w || canvas.height !== hgt) {
      canvas.width = w;
      canvas.height = hgt;
    }

    const result = landmarker.detectForVideo(video, now);
    const lm = result.landmarks[0];

    fpsFrames++;
    if (now - fpsStart >= 1000) {
      fps = (fpsFrames * 1000) / (now - fpsStart);
      fpsFrames = 0;
      fpsStart = now;
    }

    ctx.clearRect(0, 0, w, hgt);
    if (state === 'active' && session) {
      if (!lm) return updateDebug({}, 'no body', '–');
      const r = session.process(lm, w, hgt, now);
      const status = lastRepStatus && now - lastRepStatus.at < 1500 ? (lastRepStatus.good ? 'good' : 'bad') : 'neutral';
      drawSkeleton(ctx, r.landmarks, r.side, status);
      updateDebug(r.debug, r.phase, r.side);
      if (r.rep) onRep(r.rep, now);
      return;
    }

    if (lm) drawSkeleton(ctx, lm, pickSide(lm), 'neutral');
    updateDebug({}, '', lm ? pickSide(lm) : '–');
    if (state === 'setup') {
      const ok = bodyInFrame(lm, exercise!);
      if (ok) inFrameSince ??= now;
      else inFrameSince = null;
      const ready = inFrameSince !== null && now - inFrameSince > 800;
      setChecking(ready);
      startBtn.disabled = !ready;
    }
  }

  // ---------- flow ----------
  function startCountdown() {
    speaker.unlock(); // must run inside the tap handler for Android Chrome
    state = 'countdown';
    setup.hidden = true;
    const cd = h('div', { class: 'countdown' }, '3');
    stage.append(cd);
    let n = 3;
    speaker.say('3');
    const tick = () => {
      n--;
      if (n > 0) {
        cd.textContent = String(n);
        speaker.say(String(n));
        later(tick, 1000);
      } else {
        cd.remove();
        speaker.say('Go');
        beginSet();
      }
    };
    later(tick, 1000);
  }

  function beginSet() {
    session = new Session(exercise!);
    cues.reset();
    state = 'active';
    counter.hidden = false;
    bottombar.hidden = false;
    // Switching cameras mid-set would break the side lock and the video recording.
    flipBtn.disabled = true;
    if (settings.saveReps && settings.saveVideo && video.srcObject instanceof MediaStream) {
      recording = startRecording(video.srcObject);
    }
    void requestWakeLock();
  }

  async function finish() {
    if (state === 'done') return;
    const s = session;
    state = 'done';
    endBtn.disabled = true;
    const rec = recording;
    recording = null;
    if (!s || s.reps.length === 0) {
      void rec?.stop();
      nav.home();
      return;
    }
    showCue(cues.onSetEnd(performance.now()));
    const minDelay = new Promise((r) => later(() => r(null), 1200));
    let saved: { setId: string } | { error: string } | null = null;
    if (settings.saveReps) {
      try {
        const clip = await rec?.stop();
        const setId = await saveSession(s, {
          source: 'live',
          subject: settings.subject,
          camera: facing,
          poseModel: settings.model,
          video: clip && rec ? { ...clip, startTime: rec.startTime } : null,
        });
        saved = { setId };
      } catch (e) {
        saved = { error: e instanceof Error ? e.message : String(e) };
      }
    }
    await minDelay;
    if (!disposed) nav.summary(s, saved);
  }

  async function requestWakeLock() {
    try {
      const wl = (navigator as unknown as { wakeLock?: { request(t: 'screen'): Promise<{ release(): Promise<void> }> } }).wakeLock;
      wakeLock = (await wl?.request('screen')) ?? null;
    } catch {
      /* not supported or denied: fine */
    }
  }

  async function flip() {
    facing = facing === 'user' ? 'environment' : 'user';
    stage.classList.toggle('mirror', facing === 'user');
    try {
      await startCamera(video, facing);
    } catch (e) {
      showError(e);
    }
  }

  function showError(e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    const hint = /Permission|NotAllowed/i.test(msg) ? 'Allow camera access for this site in your browser settings, then reload.' : '';
    loading.replaceChildren(h('div', {}, h('h3', { class: 'error' }, 'Could not start'), h('p', {}, msg), h('p', { class: 'muted' }, hint), h('button', { onclick: () => nav.home() }, 'Back')));
    loading.hidden = false;
  }

  (async () => {
    try {
      const [{ landmarker: lmk }] = await Promise.all([createPoseLandmarker(settings.model), startCamera(video, facing)]);
      if (disposed) return lmk.close();
      landmarker = lmk;
      loading.hidden = true;
      setup.hidden = false;
      state = 'setup';
      loop();
    } catch (e) {
      if (!disposed) showError(e);
    }
  })();

  return () => {
    disposed = true;
    void recording?.stop(); // leaving mid-set discards the recording
    cancelAnimationFrame(raf);
    timers.forEach(clearTimeout);
    stopCamera(video);
    landmarker?.close();
    void wakeLock?.release();
    if ('speechSynthesis' in window) speechSynthesis.cancel();
  };
}
