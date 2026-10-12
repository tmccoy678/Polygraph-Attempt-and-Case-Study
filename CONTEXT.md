# Signal project context

Read this and README.md before changing the existing app. Extend the current implementation; do not create a second prototype or replace working components without evidence.

## Current scope

Taylor is exploring differences between instructed truthful and false answers using a Mac camera, optional microphone, and imported Apple Watch SE 3 heart rate. Keep the app local, quick to use, and inexpensive. The current app has no live Watch bridge or breathing/swallowing classifier; synchronized audio supports listening and later analysis.

Taylor wants confident, direct research collaboration and concrete findings, without repeated stock caveats. Report uncertainty when it changes an interpretation or next action. Taylor has explicitly consented to using their recordings in this project. Original face/voice recordings remain in the local session store; reusable nonparticipant fixtures belong in tests/fixtures.

## Existing implementation

- Python stdlib server, plain browser JS/CSS, locally vendored MediaPipe. No npm install or frontend build step.
- `start.py` and `Open Signal.command` launch the existing app on 127.0.0.1:8766.
- `static/app.js` owns preview, trial flow, recording, and review. `analysis.py` owns Watch import and descriptive comparisons.
- Use frame-by-frame IMAGE inference on the captured canvas. Drawing VIDEO-mode tracking results over an independently advancing preview produced visible drift on Taylor's Mac. The displayed frame and overlay now share the same pixels and dimensions.
- Preserve Opus for microphone recordings: the installed Chrome advertises AAC but fails during encoding. Wait for the recorder's stop event and final upload before finishing a session, including error paths.
- Apply saved Watch clock correction consistently to plots, analysis, and displayed counts.

## Verification and changes

- Tests live at the public browser UI/media output and existing import/analysis interfaces. Hardware is faked only at browser media APIs; the model, app, server, and saved playback are real.
- For fixes: reproduce, add one failing regression, make the smallest change, run that test. Run the full suite once at the end; repeat only after changes/failures justify it.
- Commands and browser prerequisites are in README.md. Do not put participant recordings, Health exports, or credentials in commits.
- Local Git baseline before the first review: `603e49d`. The original directory had no repository or issue tracker; the review used the README and Taylor's requests as its spec. Use Git history for later baselines rather than inventing or rebuilding earlier work.
- Use Taylor's isolated Codex browser according to `~/browser.md`. Keep synthetic tests in separate temporary data directories. Preserve an active real recording when refreshing the app.


## October 12 measurement expansion

Read `docs/measurement-spec.md` and `docs/research/README.md` before adding signals. `measurements.mjs` exposes pixel-space geometry and closure events, `audio.mjs` owns audio level, and `dictation.mjs` and `speech.py` handle local Vosk dictation via ordered PCM blocks. `setup_speech.py` installs the pinned Mac-compatible package and checksum-verified model; `start.py` selects that isolated environment. Do not call an iris ring a pupil boundary. Preserve raw ratios, centered and raw iris coordinates, event gaps, microphone metadata and approximate transcript timing. Animal findings inform measurement design, not human thresholds. The pre-expansion review baseline is `a1c25d453d5d9aa7f00b3e7becfa56431ea3ffa1`.

## October 12 affect research and lean interface

Read `docs/affect-spec.md` and `docs/research/facial-affect-review.md`. Segment annotations are participant supplied; optional valence/arousal are self-reports with no default rating. `POST /api/sessions/:id/segments` creates/updates/deletes annotations while preserving acquisition data. `analysis.summarize` retains full channel summaries, including bilateral/raw iris values and selected-baseline differences. Keep old recordings compatible and missing channels missing. Preserve exact fractional recording endpoints in time controls.

The main interface is video plus signals/detail trace and synchronized dictation. Recording settings are collapsed; Prepare/Record stays exposed. Session tools holds annotations, ratings, metadata, imports and exports. Do not restore the summary tiles, separate Words & Events card, comparison card, or Watch placeholder tile. Current expansion baseline: `e728590`; use Git history and the source specs instead of rebuilding existing capabilities.
