# Form Coach — AI Workout Form Checker

> Project brief for Claude Code. Read this file first, then start with **Phase 1**.

## What we're building

A phone app that watches someone work out through the camera, **live**, and:

- counts reps
- draws a skeleton over the body
- detects form mistakes per rep (e.g. "not deep enough", "back rounding", "hips sagging")
- **talks back** with short spoken cues in real time: "go lower", "hands closer", "good rep", "one more!"
- also works on a **recorded/uploaded video** (analyze someone else's set afterward)

Long-term goal: train our **own small form model** that is very accurate on correct vs. incorrect form, and ship on Google Play.

## Developer environment

- **Windows laptop** + **Android phone**. No Mac.
- iOS is a later, optional step (Expo/Capacitor cloud builds; needs a $99/yr Apple dev account).
- Google Play: $25 one-time account. New personal accounts must run a **closed test with ≥12 testers opted in for 14 continuous days** before production. Start recruiting testers early.

## Architecture (two-stage model)

```
camera frame ─► [1] Pose model (MediaPipe, pretrained) ─► 33 body landmarks/frame
                                                              │
                         ┌────────────────────────────────────┘
                         ▼
              smoothing + joint angles + rep segmentation
                         │
                         ▼
        [2] Form model (OURS) ─► per-rep verdict + list of faults
                         │
                         ▼
           cue engine ─► text-to-speech + on-screen feedback
```

- **Do NOT train a pose detector from scratch.** Use MediaPipe Pose Landmarker (Tasks Vision). It's free, on-device, real-time.
- **Stage 2 is our model.** Phase 1 uses hand-written angle rules; Phase 3 replaces/augments them with a trained classifier on landmark sequences.
- Everything runs **on-device**: no server, no per-use cost, works offline, privacy-friendly.

## Tech stack

| Part | Choice | Notes |
|---|---|---|
| App (Phase 1) | Vite + TypeScript web app | Opens in Chrome on Android; reused later inside the native app |
| Pose | `@mediapipe/tasks-vision` PoseLandmarker | Use `lite` or `full` model; GPU delegate; VIDEO / LIVE_STREAM mode |
| Voice | Web Speech API (`speechSynthesis`) | Native TTS in Phase 4 |
| Native Android (Phase 4) | Capacitor wrapping the web app | If live performance is poor in WebView, fall back to native Kotlin + MediaPipe Android |
| Training (Phase 3) | Python, PyTorch | Export to ONNX, run in app with `onnxruntime-web` |
| Hosting for testing | Vercel (or `vite --host` + HTTPS) | Phone camera requires HTTPS |

## Phases

### Phase 1 — Live coach MVP (squats first)
Goal: prop phone up, do squats, hear live feedback.

1. Scaffold Vite + TS project. Mobile-first, full-screen camera view.
2. Camera: `getUserMedia`, rear/front toggle, portrait + landscape.
3. Run PoseLandmarker per frame; draw skeleton on a canvas overlay.
4. Smooth landmarks (One Euro filter or EMA). Ignore landmarks with low visibility (< 0.5).
5. Compute joint angles (knee, hip, elbow, torso vs. vertical, etc.).
6. Rep counter: state machine with hysteresis (see squat rules).
7. Per-rep form check with rules (below). Show ✅ / ⚠️ per rep.
8. Cue engine + TTS (rules below).
9. Setup screen per exercise: tell the user where to place the phone ("side view, whole body visible, ~2–3 m away") and confirm the full body is in frame before starting.
10. Set summary: reps, good reps, most common fault.
11. **Video upload mode:** pick a video file, run the same pipeline frame-by-frame, show a timeline of reps with faults.

Then add **push-ups** and **bicep curls** with the same structure.

### Phase 2 — Data collection
- Every analyzed rep is saved locally (IndexedDB) as landmark sequences, **not video** by default.
- After a set, user can label each rep: good / bad + which fault(s).
- Export button → JSON/ZIP for training.
- Optional, with explicit consent only: save the raw video clip too.
- Target: a few hundred labeled reps per exercise to start, across different people, body types, lighting, and slight camera-angle variations.

### Phase 3 — Train our form model
- Input: per-rep landmark sequence, normalized (center on hips, scale by torso length, resample to fixed length e.g. 64 frames). Add joint angles as extra features.
- Model: small 1D-CNN or GRU. Multi-label output: `good` + one sigmoid per fault.
- Augmentation: small rotations/scale, time stretching, mirror left/right, landmark jitter.
- Split by **person**, not by rep (avoid leakage). Report per-fault precision/recall.
- Export ONNX → run in app. Keep the rules as a fallback and for explainable cues.
- Training scripts live in `/training` (Python), separate from the app.

### Phase 4 — Android app + Play Store
- Wrap with Capacitor, native camera permission, native TTS, keep-screen-awake.
- Internal testing on my phone first, then closed test (12+ testers, 14 days), then production.
- Needs a privacy policy (camera use, on-device processing, what's stored).

### Later ideas
- Moving/handheld camera support (needs multi-angle training data)
- More exercises (deadlift, lunge, overhead press, plank hold timer)
- Workout history and progress
- Meta glasses version via Meta Wearables Device Access Toolkit (Android supported)

## Form rules (Phase 1 starting points — tune with real testing)

Use the side of the body closest to the camera (higher landmark visibility).

### Squat — side view
- **Rep counting:** knee angle (hip–knee–ankle). Standing > 160°, bottom < 100°. A rep = standing → bottom → standing.
- **Depth:** hip should reach roughly knee height (knee angle ≤ ~90° or hip y ≥ knee y). Fault: `too_shallow` → cue "Go a little lower".
- **Torso lean:** shoulder–hip line vs. vertical > ~45° at bottom. Fault: `leaning_forward` → "Chest up".
- **Heels:** heel lifts noticeably from its standing position. Fault: `heels_lifting` → "Keep your heels down".
- **Tempo:** rep under ~1 s total. Fault: `too_fast` → "Slow it down".
- Front view (later): knee valgus (knees caving inward relative to ankles) → "Push your knees out".

### Push-up — side view
- **Rep counting:** elbow angle (shoulder–elbow–wrist). Top > 155°, bottom < 95°.
- **Depth:** elbow ≤ ~90° at bottom. Fault: `too_shallow` → "Lower your chest more".
- **Body line:** shoulder–hip–ankle angle should stay ~170–180°. Hip sag < ~160° → `hips_sagging` → "Tighten your core". Hips piked up → `hips_too_high` → "Lower your hips".
- **Hand position** (front view, later): wrist spread vs. shoulder width → "Hands a bit closer" / "Spread your hands out more".

### Bicep curl — side or front view
- **Rep counting:** elbow angle. Bottom > 150°, top < 50°.
- **Full range:** fault `partial_rep` if it doesn't reach full extension or full curl.
- **Elbow drift:** upper arm (shoulder–elbow) vs. vertical > ~25°. Fault `elbow_drifting` → "Keep your elbows at your sides".
- **Swinging:** torso angle changes > ~15° during the rep. Fault `using_momentum` → "No swinging".

## Cue engine rules
- Cues are short (≤ 5 words), pre-written, fired by detected faults. **No LLM in the live loop** (too slow).
- At most one cue every ~2.5 s. Never repeat the same cue twice in a row unless the fault persists for 2+ reps.
- Priority: safety faults (back, knees) > depth/range > tempo > encouragement.
- Encouragement: "Good rep!" on clean reps (not every rep — maybe every 2–3), "One more!" near target reps, "Nice set!" at the end.
- Mute toggle and volume. Optional beep-only mode.

## Project structure (suggested)
```
/app
  /src
    camera.ts         # getUserMedia, stream handling
    pose.ts           # MediaPipe setup + per-frame inference
    smoothing.ts      # One Euro filter
    geometry.ts       # angles, normalization
    exercises/
      types.ts        # Exercise interface: setup hints, rep state machine, fault checks, cues
      squat.ts
      pushup.ts
      curl.ts
    reps.ts           # generic rep state machine w/ hysteresis
    cues.ts           # cue scheduling + TTS
    recorder.ts       # save rep sequences (IndexedDB) + export
    ui/               # screens: exercise picker, setup check, live view, summary, labeling
/training
  dataset.py, model.py, train.py, export_onnx.py
README.md
```

Design each exercise as a plug-in implementing one `Exercise` interface so adding new exercises is easy.

## Quality bar
- Live view should run ≥ 20 fps on a mid-range Android phone. Measure and show FPS in a debug overlay.
- Unit-test geometry, smoothing, and the rep state machine with recorded landmark fixtures.
- Include a debug panel showing live angles and current state, for tuning thresholds.
- This is fitness guidance, not medical advice; show a short disclaimer on first launch.

## First task for Claude Code
Set up the Vite + TypeScript project in `/app`, get the camera + MediaPipe skeleton overlay running, then implement the squat rep counter and live voice cues. Give me instructions to open it on my Android phone over HTTPS from my Windows laptop.
