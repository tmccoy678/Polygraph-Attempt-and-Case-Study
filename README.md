# Signal

A private local browser prototype for recording facial movement and comparing it with imported Apple Watch heart rate. Made for Taylor's Mac and Apple Watch SE 3.

## Open

Double-click **Open Signal.command**, or run:

```sh
python3 start.py
```

The launcher starts a Python standard-library server at **http://127.0.0.1:8766/** and opens the isolated Codex browser. There is no account, build step, npm install, cloud inference, or paid API. The server exits at shutdown and is not installed as a login item. For a foreground server you can stop with Control-C, run `python3 server.py`.

1. **Recording settings** holds the optional name, mode, microphone and placement controls. The camera and live signals share the screen. Press **Prepare camera** and grant browser camera permission. Microphone audio is optional and off initially. You can switch it on or off during preview; it locks while recording. The app requests echo cancellation, noise suppression, and automatic gain control off to preserve quiet sounds for inspection.
2. Confirm that points follow your face and the traces respond to blinking, mouth opening, and brow raising.
3. Press **Record signal check** for a 30-second recording. Review the saved video and traces.
4. Wear the Watch, open its Heart Rate app, and try a short recording. Let it sync with iPhone. In iPhone Health, use **profile picture → Export All Health Data**, then AirDrop/save the ZIP on this Mac and import it into that session.
5. Check the actual heart-rate sample count. If recordings work and the samples are useful, try the guided experiment.

Keep the recording tab visible. Switching away stops and saves a partial session because background browser timers can distort trial timing. Use **Stop & save** before closing the tab. A crashed/closed tab can leave an unfinished recording with video chunks but without final measurements. Do not treat that recording as complete.

## What it measures

- Locally installed MediaPipe FaceLandmarker: 478 visible landmarks and model blendshape estimates. Saved metrics include eye closure, jaw opening, inner brow raise, lip-corner raise, and image movement. A selected 20-point landmark subset is saved with each sample; full 478-point coordinates are displayed but not all persisted.
- Face sampling targets roughly 15 samples/second. Actual cadence depends on the Mac and browser. No face means missing facial measurements, not zero movement.
- The preview displays the exact captured frame used for its landmarks. Face detection is reacquired on each sample, and both image and overlay follow camera resolution changes.
- Image movement is mean absolute frame difference after correcting overall brightness, on a 32×24 image. It includes camera/background movement and is **not** a breathing measurement.
- Watch heart rate is imported after recording, **not streamed live**. This does not access raw PPG, continuous ECG, or beat-to-beat HRV. Background heart-rate samples may be too sparse. A real export is needed to establish what Taylor's Watch actually supplies.

Measurement definitions, source evidence and implementation limits are in [the research review](docs/research/README.md) and [measurement spec](docs/measurement-spec.md).

## Guided protocol and comparison

A 45-second neutral baseline is followed by 16 randomized, 30-second trials. The protocol fully crosses instructed truthful/false response, simple shape/arithmetic task, and expected yes/no answer, twice each. Per trial: 10 seconds neutral, 4 seconds to read the prompt, 8 seconds to answer, 8 seconds recovery. Press Yes/No or Y/N to document the response.

Each descriptive trial feature is the mean during answer/recovery minus the mean of the preceding neutral window. Trials enter the comparison only when the recorded button response matches the instruction. Camera windows require at least 75% detected samples and minimum sample counts; heart-rate windows require at least two samples before and after. No heart-rate interpolation is used. Face coverage describes sampled frames, not independent tracking accuracy.

The exported comparison averages each instruction group and subtracts truthful from false. It has no statistical significance claim. Instructed answers, task difficulty, timing, and speaking can all influence these measurements. Any later predictive analysis needs a fixed method and a separate held-out session; fitting and reporting accuracy on these same trials would be misleading.

## Files and import

Recordings are in `sessions/<id>/session.json` and `video.webm` (or `.mp4` depending on browser support). Audio recordings use WebM/Opus because the installed Chrome build advertises AAC support but fails when encoding microphone audio. Video-only recordings prefer MP4. Session directories/files are created with owner-only permissions. These are ordinary local files, not an encrypted database. JSON exports include model estimates, selected landmarks, trial labels, timestamps, and filtered heart rate. Review offers video and filtered CSV downloads. Recordings and Health exports are excluded from Git.

The importer accepts Apple Health ZIP/XML or CSV. ZIP files are read without extraction. Only Watch heart-rate entries within two minutes of the session are retained; unrelated records and the uploaded archive are not retained by this app. The source export in Downloads or wherever you saved it remains yours. CSV columns: `timestamp,bpm` and optional `source`. Timestamps must include a timezone. CSV device provenance is not independently verified.

```csv
timestamp,bpm,source
2026-10-12T11:00:00-05:00,72,Example Watch
```

Clock correction is explicit, saved in session data, and limited to ±120 seconds. Positive seconds move Watch samples later. Leave it at zero unless a known clock mismatch justifies a change; do not tune it to maximize differences.

## Implementation and checks

- Python standard library backend; plain JavaScript/CSS UI.
- Loopback binding, Host/Origin checks and a same-origin request token for mutations; camera analysis and recognition run locally; optional dictation needs a one-time local Python package/model installation.
- Vendored MediaPipe package/model in `static/vendor`; pinned version and SHA-256 inventory in `manifest.json`; upstream package license included.
- `python3 -m unittest discover -s tests -v` checks import filtering, timestamps, protocol balance, missing-data handling, and exclusion of nonadherent trials.
- `node --test tests/browser.test.mjs` checks the rendered overlay after a camera resolution change, optional microphone audio in saved playback, clock-corrected sample counts, and final-chunk preservation after a recorder error. It requires Node 22+ and the isolated Codex browser running on its usual CDP port 9223 (`~/.codex/codex-browser/bin/codex-browser start`). The tests start a temporary local server, use a sample portrait and synthesized tone instead of devices, and clean up their own tabs and files.
- Browser QA uses a public MediaPipe sample portrait as a synthetic camera stream and synthetic CSV readings in a separate temporary data directory. It does not establish accuracy or validate Taylor's real camera, microphone, or Watch sampling cadence.

## Sources

- [MediaPipe FaceLandmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker) and [web API guide](https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker/web_js).
- [Apple: export Health data](https://support.apple.com/guide/iphone/share-your-health-data-iph5ede58c3d/ios).
- [Apple HealthKit privacy restrictions](https://developer.apple.com/documentation/HealthKit/protecting-user-privacy). A custom HealthKit integration is not included; its intended use and platform requirements would need assessment separately.
- [DogFACS: anatomical movement coding](https://animalfacs.github.io/DogFACS/).
- [National Academies: polygraph evidence and limitations](https://www.nationalacademies.org/read/10420/chapter/10).


## Expanded live measurements

- Front lip gap is separate from jaw opening. Its readout is percent of inner mouth width. The primary chart uses ×5 visual gain; saved ratios and the detail chart remain raw.
- Choose a detail channel for eye-relative iris position, individual brow/lid/cheek/lip/nose channels, neck motion or microphone dBFS. **Center eyes here** sets a neutral reference while retaining uncentered coordinates. Gold rings mark the iris. Iris tracking does not measure pupil diameter.
- Click the neck in the preview to place the box and use **Size** to adjust it. It stays fixed in image coordinates during a recording. Regional motion includes movement/lighting/clothing artifacts; disable it when obscured. Eye-closure events use provisional .6/.3 thresholds and retain interrupted events as incomplete.
- Enable audio, select the Mac microphone or connected AirPods, and note placement. Actual acquired track label/settings are saved. The level meter is digital dBFS, not calibrated sound pressure. AirPods can use a fixed left/right microphone outside the ear via Apple's settings; a near-neck placement is an airborne acquisition experiment.
- **Live dictation** uses local English Vosk on the selected microphone track. First install with `python3 setup_speech.py`; launch through `python3 start.py` so the app uses its isolated `.venv`. The 40MB model and environment are excluded from Git. The normal launcher does not replace an already running older server: stop it after saving before relaunching. **Try dictation** starts/retries recognition. Audio stays on loopback. Interim phrases update in place; saved words/phrases include estimated audio-relative bounds and confidence. Click a saved phrase to seek playback; shaded chart regions mark spoken intervals.
- Mark deliberate swallows, breaths, head movements or microphone-placement changes. These manual labels and automatic eye-closure events remain in the session export.
- **Explore measurements & controls** holds the detail trace, eye calibration, neck placement and event markers in one expandable panel. Dictation remains visible and scrolls within a bounded area. Graphs and spoken timestamps share elapsed preview/recording time; the live window shows the latest 20 seconds. Chart ranges expand to retain peaks with headroom, including lip openings above 20%; stored values are unchanged.
- Neck placement and resizing keep the box inside the frame. Automatic placement uses the available space below the chin; when there is too little room, the status asks you to reframe or place the box. A placed region continues measuring when face detection drops, and its outline remains visible. Keep the fixed box over the neck and disable it if the neck leaves that area.
- After speech setup, run `.venv/bin/python -m unittest discover -s tests -v` and `node --test tests/measurements.test.mjs tests/browser.test.mjs` for the geometry/event and public browser regressions. The generated speech fixture runs through the real local recognizer and verifies text/timing persistence; it does not establish participant speech accuracy.

Research, code and the spec live in the existing private repository. Participant recordings and raw paper captures are excluded from Git.

## Labeled moments and affect research

The [facial-movement psychology review](docs/research/facial-affect-review.md), [complementary primary studies](docs/research/affect-empirical-evidence.md), and [implementation spec](docs/affect-spec.md) document the next measurement expansion.

- Upper-lip raise, lip-corner lowering and lip puckering are separate detail channels. Available left/right coefficients are retained in new recordings; older recordings show missing values for channels they did not save.
- Review keeps video next to one timeline containing recorded signals, synchronized dictation and a chosen detail trace. A small **Session tools** control holds labels, optional experience ratings, session metadata, Watch import and exports.
- Click a spoken phrase to seek and select its approximate time range. Open **Session tools**, refine the bounds, choose a condition/phase and optionally report valence (unpleasant–pleasant) and arousal (calm–activated), separately on 1–9 scales. Defaults remain unrated and unlabeled. These are participant annotations; the app does not assign them from appearance.
- Save a baseline segment, then explicitly choose it when labeling a response. Every recorded scalar movement/audio channel, including bilateral and raw eye coordinates, receives mean, peak, peak time and valid sample count in backend summaries. Mean differences require at least five valid samples and 75% observed-sample coverage in each window. Missing channels remain missing. Source frames, transcript and media are preserved when annotations change.
- The selected detail chart shows a concise summary; annotations, full statistics and existing guided comparisons remain available through session export. The research notes include speech/context controls and source-specific limitations.

## License

Original project code and documentation are licensed under the [Apache License, Version 2.0](LICENSE).

Third-party software, models, and test fixtures retain their original terms and notices. See the [vendored MediaPipe license](static/vendor/LICENSE), [vendor manifest](static/vendor/manifest.json), and [fixture provenance](tests/fixtures/README.md).
