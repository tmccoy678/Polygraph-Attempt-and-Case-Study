# Measurement expansion review

Baseline: `a1c25d453d5d9aa7f00b3e7becfa56431ea3ffa1`. Implementation: `0aaa211`, `71be9c9`, `90c7326`. Spec: [measurement-spec.md](measurement-spec.md). Research: [source review](research/README.md).

## Standards

The independent review found a microphone-switch shutdown race and a canceled dictation-start race. Post-await stream identity checks stop acquired inputs after cancellation. The final local recognizer controller captures request identity before waiting, and cleanup targets the captured stream. An additional review found that retry could overwrite earlier transcript segments; completed prefixes now survive stream restarts. The final narrow verification reported no remaining actionable finding. No broad refactor was requested or introduced.

## Spec

The initial browser speech-event implementation could assign one phrase another utterance's end, and disabling the microphone left stale level text. Audio-based word/phrase timing replaced speech-event timing; no-input updates clear the meter. The local implementation initially omitted processed sample counts and overwrote earlier phrases on retry. The saved configuration now includes every recognizer stream's engine, sample rate, capture origin, sample count and completion; a real-recognizer browser regression verifies that retry preserves both phrases. Final narrow verification: no remaining findings.

## Verification

- Six Python tests passed, including actual Vosk streaming from the generated speech fixture, audio word bounds and stream finalization.
- Eleven JavaScript/browser tests passed, including geometry/aspect, eye direction/missingness, closure durations, actual saved microphone sound, camera alignment, final video chunk after recorder error, Watch clock count, added UI channels, microphone switching, real local speech recognition/retry/timing/persistence, and shutdown while a microphone switch is awaiting recognition shutdown.
- The small lip-gap test was first red with no measurement module, then green for a 2-pixel gap across100 pixels. The new UI/audio tests first reproduced their missing behavior. Transcript-retry regression was red for discarded earlier phrases, then green with two retained phrases and stream metadata.
- Overlay regression was updated to switch off the independently positioned neck box before measuring face-overlay bounds; the original face-center tolerance remains unchanged.
- Node syntax checks, Python compile checks and Git whitespace checks passed. The Python3.9 Vosk import emits an urllib3/LibreSSL compatibility warning; no remote requests are made by the recognition path. Native Apple Silicon execution is enforced by the launcher on ARM Macs, including when the invoking Node process is Intel.

## Actual-device check

The original live preview showed aligned captured pixels/mesh at1280×960 and15 samples/second, using the built-in microphone. The updated preview was opened after confirming no recording was active. It showed a tracked face, a responsive front-lip percentage, a nonzero digital microphone level and “Listening · local English dictation”; no app notice/error. Browser input enumeration showed the Mac microphone and an iPhone microphone, but no AirPods at this check. No participant recording was created during this verification. The synthetic tests establish software behavior; actual recognition accuracy and AirPod placement quality still need the user's trials.

## Why local Vosk

Chrome for Testing154 exposes local Web Speech but disables component updates by default; its SODA packages remained version0 while installation stayed pending. The verified Chromium source and alternative are documented in the research index. Vosk0.3.44 and the checksum-verified small-en-us0.15 model run locally without modifying the browser profile. `setup_speech.py` recreates the environment/model for a fresh clone; `start.py` uses it.

## Practical boundaries

The app captures human facial movement, iris position, regional neck image change, selected audio, transcript and event times. Pupil diameter remains a separate segmentation task. Neck-motion magnitude and audio level are not automatic breath/swallow counts. Actual source recordings and Health data remain outside Git. The source notes contain no asserted IRB approval.
