# Facial movement, arousal, neck motion and synchronized speech

Focused source review for Signal • 12 October 2026

## Abstract

This review asks which inexpensive observable channels can extend the existing Mac camera, microphone and Apple Watch experiment. Human FACS distinguishes lip separation from jaw drop. Human studies and animal FACS studies justify preserving individual movements, their timing, and task context. The present implementation therefore adds a geometric front-lip gap, eye-relative iris coordinates, individually named face channels, eye-closure events, a neck-motion region, audio levels, manual event markers and synchronized dictation. See the primary studies, methods and qualifications in the four evidence files below.

Animal studies contribute anatomical coding practices and testable hypotheses about time and combinations. Their action meanings and thresholds are not imported into the human pipeline. Neck and acoustic studies used specific acquisition systems and reference assessments; this prototype starts with reviewable regional image change and recorded audio. Pupil diameter and screen gaze remain separate engineering tasks from the iris landmarks already available. These distinctions determine what the app stores and displays, rather than preventing experimentation.

## Psychology of facial movement and affect

The [focused ten-paper synthesis](facial-affect-review.md) and [complementary empirical studies](affect-empirical-evidence.md) cover changing affect, response coherence, expression dynamics and speaking controls. [The implementation spec](../affect-spec.md) maps them to named lip channels, bilateral preservation, participant-reported segment labels/ratings and temporal summaries.

## Key papers

- [Human, FACS and eye evidence](human-eye-evidence.md): FACS vocabulary; Zhang et al. 2024; Höfling et al. 2020; Bradley et al. 2008; Ye et al. 2024 preprint; MediaPipe model documentation.
- [Dog and cat evidence](dog-cat-evidence.md): six studies and official anatomical coding resources.
- [Horse evidence](horse-evidence.md): five studies covering EquiFACS and context-dependent actions.
- [Neck and audio evidence](neck-audio-evidence.md): Chesney et al. 2023, Yagi et al. 2017, Kurosu et al. 2019; official Apple microphone routing documentation.

Each evidence file gives verified titles/authors/URLs, design/sample, findings, limitations and implementation implications. Full texts were inspected where available; inaccessible material and preprints are identified. This is a focused engineering review, not an exhaustive systematic review.

## Themes and consensus

Separate actions and retain time: human AU25/AU26, dog mouth actions, cat eye-event sequences and horse action networks all support preserving distinguishable channels. Context and measurement method matter: speech, head movement, lighting, attention and protocol phase belong beside physiological samples. See the primary citations and contrasting study findings in the evidence files; these are engineering inferences from those studies, not a claim that all species share one arousal signature.

## Open questions and debates

The app's model coefficients need validation against a human coding reference for the intended task. Webcam pupil segmentation needs adequate eye resolution and illumination handling. Head movement and neck-region occlusion can contaminate regional motion. Which AirPod placement makes swallowing/breathing easiest to hear remains to be tested on the actual hardware. Dictation timing is approximate and transcription errors require listening to the synchronized source audio.

## Emerging trends

The reviewed automated animal and human work increasingly analyzes temporal patterns, co-occurrence and held-out contexts. A useful next analysis is a prespecified, session-separated comparison using the saved raw channels and annotations, with missingness retained. Automated event classification should follow acquisition checks and annotated examples.

## Implementation

[Measurement spec](../measurement-spec.md) maps the evidence to this bounded expansion. The app provides a human face pipeline. It does not fit the human model to dog, cat or horse faces. Audio is single selected input; independent left/right AirPod channels were not verified.

For local dictation, the initial Web Speech route was replaced after the actual Chrome for Testing154 build could not obtain its language pack. [Chromium154's component updater](https://github.com/chromium/chromium/blob/154.0.8037.92/components/component_updater/component_updater_service.cc#L583) disables component updates by default for that build. The installed solution uses [Vosk0.3.44's Mac universal2 wheel](https://pypi.org/project/vosk/0.3.44/) and the [official small-en-us0.15 model](https://alphacephei.com/vosk/models), approximately40MB, Apache2.0. The [official streaming example](https://github.com/alphacep/vosk-api/blob/master/python/example/test_simple.py) and [API contract](https://github.com/alphacep/vosk-api/blob/master/src/vosk_api.h) define waveform input, partial/final results and word offsets. Signal streams16kHz16-bitmono PCM only to its loopback backend and derives transcript timing from audio sample offsets, not network arrival. Capture alignment and recognition boundaries remain estimates.

## Sources and rerun inputs

All source links and per-source retrieval limitations are in the evidence files. Firecrawl Research paper search, canonical inspection, body reading and related-paper expansion were used, with primary publisher/PMC/official documentation fallback when indexed bodies or graph links were missing. The source review started with human FACS/arousal/iris/pupil, DogFACS/CatFACS arousal, EquiFACS stress/positive anticipation, and non-contact neck swallowing/acoustic sensing. Root neck queries included `non contact video neck motion swallowing thyroid cartilage laryngeal movement camera acoustic swallowing microphone`; related-paper lookup for PMC10302948 and PMC5440489 returned no graph-resolved seeds. See subtopic notes for exact additional queries and source inspection details.

Only paraphrased notes and source metadata belong in Git; original recordings and full research-paper captures remain outside it.
