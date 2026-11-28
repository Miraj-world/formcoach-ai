# Form Coach

A live AI workout form coach that runs in the phone's browser. See [FORM_COACH_PROJECT.md](FORM_COACH_PROJECT.md) for the full brief.

**Status: Phases 1 and 2 done.** Live coaching for squats, push-ups and bicep curls (camera, skeleton, rep counter, form checks, voice cues, summary, debug panel, video upload). Every set is saved on the phone for labeling and exported as a ZIP for training. Next is Phase 3 (training the form model).

## Run it

```powershell
cd app
npm install
npm run dev:phone
```

### Open it on your Android phone (HTTPS over Wi-Fi)

The phone camera only works on HTTPS pages. `npm run dev:phone` serves the app over HTTPS with a self-signed certificate, on your local network.

1. Connect the laptop and the phone to the **same Wi-Fi**.
2. On the laptop, run `npm run dev:phone` in `app/`. Vite prints a `Network:` address such as `https://192.168.1.72:5173/`. (You can also find the laptop's IP with `ipconfig` under "IPv4 Address".)
3. The first time, Windows may ask whether Node.js can use the network. Allow it on **Private networks**.
4. On the phone, open Chrome and go to that `https://…:5173` address.
5. Chrome warns that the connection is not private, because the certificate is self-signed. Tap **Advanced → Proceed to 192.168.x.x (unsafe)**. This is your own laptop, so it is fine.
6. Allow camera access when asked.

If the phone can't connect: check that both devices are on the same Wi-Fi (not a guest network), and that the Windows network profile is set to **Private**.

**Alternative: deploy to Vercel.** From `app/`, run `npx vercel` (or connect the repo in the Vercel dashboard). This gives a real HTTPS URL with no certificate warning, which is also handy for testers.

### On the laptop

`npm run dev:http` serves plain HTTP at http://localhost:5174. That works with the laptop webcam, because browsers treat localhost as secure.

## Using it

1. Pick an exercise.
2. Place the phone side-on to you:
   - **Squat:** about 2–3 m away, at hip height, whole body in frame.
   - **Push-up:** on the floor, about 2 m away, whole body in frame.
   - **Curl:** about 2 m away, at chest height. Head, arms and hips in frame, with the working arm facing the camera.
3. Step back until the setup check turns green ("Whole body in frame ✓"), then tap **Start set**. You get a 3-2-1 countdown.
4. Do your reps. Each rep shows ✅ or ⚠️ with the fault, and you hear short cues.
5. Tap **End set**, or reach your target reps, to see the summary.

- 🔊 / 🔔 / 🔇 cycles voice → beeps only → mute.
- 🔄 switches between the front and rear camera.
- 🐞 shows the debug panel: FPS, rep state, and live joint angles. Use it to tune thresholds.

## Collecting training data (Phase 2)

1. **Settings → Training data:** set **Who is exercising** to a pseudonym, e.g. `me` or `alex`. Use a different one per person. Training splits by person, so this matters.
2. Do a set as usual. With **Save reps for training** on (the default), every rep, counted or not, is saved on the phone as raw MediaPipe landmarks. Video isn't saved unless you opt in.
3. The **summary screen** lists each rep with a looping skeleton replay (tap it for slow motion):
   - Tap **✓ Good** or **✗ Bad**. Tap the same button again to clear it.
   - Tap fault chips to say what was wrong. Dashed chips are what the rules found. **Bad** starts from those suggestions, so correct them when the rules are wrong.
   - **Accept suggestions for the rest** labels the remaining reps with what the rules found. These are stored as `source: "accepted"`, separate from reps labeled one by one (`"manual"`). A model trained only on accepted labels just learns the rules back, so label by hand where you can.
4. Uploaded videos are saved too. Tap **Label these reps →** after the analysis.
5. **My data** shows labeled counts per exercise against a 300-rep target, lists every set (tap one to relabel it, rename the person, add notes, or delete it), and exports everything.

**Export:** **My data → Download ZIP**, or **Share…** on the phone to send it to Drive or email. The ZIP contains:

| File | Contents |
|---|---|
| `manifest.json` | Schema version, landmark names, fault ids per exercise, counts |
| `sets.json` | One entry per set: person, side, frame size, camera, pose model |
| `reps/<exercise>.jsonl` | One rep per line. `landmarks` is frames × 33 × `[x, y, z, visibility]`, normalized and unsmoothed. Also has `t` (ms), `label`, `ruleFaults`, `type` |
| `videos/` | Only if you tick **Include saved videos** |

**Video (optional):** turning on **Also save video** shows a consent screen first. Videos stay on the phone and only leave it if you export with **Include saved videos**. You can delete them per set or all at once in My data. A set's review screen has ▶ buttons that play each rep in its video.

**Storage:** about 50 KB per rep without video, or about 10 MB per minute with video. The app asks the browser to keep the data stored for good, but export regularly: clearing Chrome's site data deletes it.

## Scripts (in `app/`)

| Command | What it does |
|---|---|
| `npm run dev:phone` | HTTPS dev server on your LAN, for the phone |
| `npm run dev:http` | Plain HTTP on localhost:5174, for the laptop |
| `npm test` | Unit tests (geometry, smoothing, rep counter, exercise rules, cue engine, storage, export) |
| `npm run build` | Type-check and production build into `app/dist` |

## Code map (`app/src`)

| File | Role |
|---|---|
| `camera.ts` | `getUserMedia`, front/rear camera |
| `pose.ts` | MediaPipe PoseLandmarker (GPU, with CPU fallback). The WASM runtime is served locally; the model (~6 MB) downloads from Google's CDN on first use |
| `smoothing.ts` | One Euro filter. Landmarks below 0.5 visibility keep their last good position |
| `geometry.ts` | Angles (in pixel space, so the frame's aspect ratio doesn't distort them), choosing the side that faces the camera |
| `reps.ts` | Generic rep state machine with hysteresis, frame confirmation, and partial-rep detection |
| `session.ts` | The pipeline shared by live and video modes |
| `exercises/` | One plug-in per exercise (`Exercise` interface). Thresholds are at the top of each file: `SQUAT_RULES`, `PUSHUP_RULES`, `CURL_RULES` |
| `cues.ts` | Cue selection: 2.5 s gap, priority, no repeats, encouragement |
| `speaker.ts` | Web Speech TTS and beep mode |
| `data/` | IndexedDB storage (`db.ts`), saving and labels (`recorder.ts`), ZIP export (`export.ts`), record types (`types.ts`) |
| `videorec.ts` | Records the camera during a set (only with video consent) |
| `ui/` | Home, live, summary, video upload, labeling, My data, set review, consent, disclaimer |

## Tuning thresholds

Each exercise keeps its numbers at the top of its file in `app/src/exercises/`. Turn on the 🐞 debug panel and watch the live angles while you exercise to see where your numbers land.

**Squat** (`SQUAT_RULES`, metric: knee angle)

| Rule | Value | Fault / cue |
|---|---|---|
| Rep counted | standing > 160°, then bottom < 100° | |
| Good depth | ≤ 92°, or hip at/below knee height | `too_shallow`: "Go a little lower" |
| Torso lean at the bottom | ≤ 45° | `leaning_forward`: "Chest up" |
| Heel lift | ≤ 8% of torso length | `heels_lifting`: "Keep your heels down" |
| Rep time | ≥ 1 s | `too_fast`: "Slow it down" |

**Push-up** (`PUSHUP_RULES`, metric: elbow angle)

| Rule | Value | Fault / cue |
|---|---|---|
| Rep counted | top > 155°, then bottom < 100° | |
| Good depth | ≤ 92° | `too_shallow`: "Lower your chest more" |
| Body line (shoulder–hip–ankle, median over the rep) | ≥ 160°. Hips below the line: sagging; above: piked | `hips_sagging`: "Tighten your core" · `hips_too_high`: "Lower your hips" |
| Only counts in a plank | torso > 45° from vertical | |

The brief suggests counting push-ups below 95°. I used 100° so there's a usable gap between "counted" and "deep enough" (92°). Smoothing lag alone eats about 2°.

**Bicep curl** (`CURL_RULES`, metric: elbow angle)

| Rule | Value | Fault / cue |
|---|---|---|
| Rep counted | extended > 150°, then curled < 50° | |
| Full range | must curl below 50° (otherwise not counted) and straighten past 120° before the next rep | `partial_rep`: "Full range of motion" |
| Upper arm vs. vertical | ≤ 25° | `elbow_drifting`: "Keep your elbows at your sides" |
| Torso swing during the rep | ≤ 15° | `using_momentum`: "No swinging" |

A rep that never fully straightens still counts, but it's flagged `partial_rep`. This rule lives in the shared rep counter, so squats and push-ups also count such reps, though they don't flag them yet.
