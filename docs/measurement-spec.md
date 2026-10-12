# Measurement expansion — 12 October 2026

Extends the existing local Signal app. Evidence is in research/*.md. No framework migration or new external audio service.

## Public measurement interface

`measureFace(points, scores, width, height)` takes normalized MediaPipe landmarks and blendshapes and returns independently named observable channels. This exported scientific interface, browser controls/media output, and saved-session API are the test seams. Preserve raw values and missingness; visualization gain must not change stored measurements.

- M1: Front lip gap is the perpendicular separation of inner lip points 13/14 divided by inner mouth width 78–308, in pixel coordinates. A 2-pixel gap across 100 pixels is .02 even on a rectangular video. Jaw opening remains a separate model channel. Display lip gap as percent of mouth width with a more sensitive meter.
- M2: Eye-relative iris centers use rings 469–472 and 474–477. Normalize by eye width; use a consistent image-right/down basis, reject closed/degenerate eyes, and support neutral-center calibration. Preserve raw and centered coordinates. Draw visible iris rings. Pupil diameter is a separate future segmentation task; do not relabel iris size as pupil size.
- M3: Preserve separate outer/inner brow raise, brow lowering, eye widening, lid tightening, cheek raise, lip-corner raise, lip press and nose wrinkle model channels. Eye-closure events have onset/end/duration using explicit provisional thresholds (.6 onset/.3 offset), with gaps interrupting events. No cross-species or universal arousal weights.
- M4: A user-positioned neck region below the chin yields brightness-normalized inter-frame pixel change. Clicking the preview places the region; it is locked during recording. Mark out-of-frame and interrupted samples missing. Region and head-motion context are recorded. This is a motion trace, not a replica of the published image-registration or contact-sensor algorithms.
- M5: Allow selection among browser audio inputs, including connected AirPods. Display RMS dBFS, record the actual track settings, keep processing requests disabled where supported, and preserve Opus. Audio remains available when a face is not visible. Device switching is preview-only and replaces tracks atomically.
- M6: Optional local English dictation uses Vosk0.3.44 with small-en-us0.15. An AudioWorklet sends ordered 16 kHz mono PCM blocks from the selected input to the loopback server; the recognizer returns audio-relative word/phrase bounds. Anchor those to the same clock as frames, retaining approximate capture alignment and sample count. Show interim/final phrases in live view, shade spoken intervals and provide clickable replay markers. Save words, confidence, timing basis and finality. Flush pending audio on stop; canceled starts cannot reopen an input. No cloud service.
- M7: Research synthesis covers human, dog, cat, horse, neck/audio evidence, exact verified source links, methods, transfer limits and rerun inputs. Commit source notes/spec/code to the existing private GitHub. Original recordings stay local.

## Acceptance

Known geometric examples verify small lip separation, image aspect ratio, eye-coordinate direction and missing eyes. Temporal examples verify blink duration and interrupted coverage. Browser tests verify selectable measurements, microphone level/selection, transcript display/persistence/replay timing through generated speech at the microphone hardware boundary and the actual local recognizer, and saved media. A live preview check reports actual observed state separately from synthetic checks.
