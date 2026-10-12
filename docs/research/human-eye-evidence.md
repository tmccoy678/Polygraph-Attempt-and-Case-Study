# Human facial movement, arousal, and eye measurement

Evidence review for Signal, 2026-10-12. This is a focused implementation review, not a systematic review. It separates published observations, available model outputs, and the engineering choices proposed for this app.

## Abstract

Facial movement offers useful candidate channels for a personal experiment. Human studies have associated some facial actions with reported arousal and others with valence, but the relationship depends on eliciting task, measurement method, and participant. The practical next step is to record named movements separately, retain their timestamps and quality information, and compare them with the experimental conditions. The literature does not justify adding the channels together with fixed universal “arousal weights.” [Zhang et al., 2024](https://doi.org/10.1038/s41598-024-70563-8); [Höfling et al., 2020](https://doi.org/10.3389/fpsyg.2020.01388).

Taylor's small front-of-mouth opening is a distinct target from jaw opening: FACS distinguishes lips parting, AU25, from jaw drop, AU26. A normalized gap between the inner lips is therefore a better additional measurement than increasing the gain on `jawOpen`. The current model also supplies iris-rim landmarks for eye-relative movement. Pupil diameter requires a separate pupil-boundary measurement; iris diameter is not interchangeable with it. [CMU FACS reference](https://www.cs.cmu.edu/~face/facs.htm); [MediaPipe Iris technical report](https://research.google/blog/mediapipe-iris-real-time-iris-tracking-depth-estimation/).

## Key papers and sources

### 1. Facial Action Coding System

**Ekman, P., Friesen, W. V., & Hager, J. C. (2002). _Facial Action Coding System. Manual and Investigator's Guide._ Research Nexus.** Manual citation verified in Höfling et al.'s bibliography. The [author's official FACS page](https://www.paulekman.com/facial-action-coding-system/) verifies the 1978 origin and 2002 revision and describes FACS as anatomical coding of visible movement. The paid manual itself was not accessed; no coding thresholds are claimed from it.

The [CMU face-analysis group's FACS reference](https://www.cs.cmu.edu/~face/facs.htm) supplies the movement names relevant here: AU4 brow lowerer, AU5 upper lid raiser, AU7 lid tightener, AU23 lip tightener, AU24 lip pressor, AU25 lips part, and AU26 jaw drop. This is a historical reference, not a substitute for the current manual's full criteria. **Implementation use:** movement vocabulary and separation of lips from jaw; never equate a MediaPipe coefficient with a certified FACS intensity score.

### 2. Dynamic facial actions during emotional films

**Zhang, J., Sato, W., Kawamura, N., Shimokawa, K., Tang, B., & Nakamura, Y. (2024). _Sensing emotional valence and arousal dynamics through automated facial action unit analysis._ Scientific Reports, 14, 19563.** [DOI: 10.1038/s41598-024-70563-8](https://doi.org/10.1038/s41598-024-70563-8). Peer reviewed; [full text](https://pmc.ncbi.nlm.nih.gov/articles/PMC11341571/) checked in Methods, Results/Table 2, and Discussion.

Twenty-three Japanese adults watched five emotional films; FaceReader 9 estimated 20 AUs. Dynamic valence/arousal ratings were obtained using cued recall during subsequent viewings, not simultaneous physiological arousal measurement. Within-person AU4 activity related negatively to valence and AU12 positively. Exploratory analyses reported positive arousal associations for AU2, AU6, AU7, AU9, AU12, and AU17, and a negative association for AU43. Table 2 did not show significant arousal associations for AU4, AU5, AU23, AU24, AU25, or AU26. AU10 is significant in the table but omitted from the corresponding narrative list; do not build a special AU10 claim on that inconsistency.

Authors identify lighting/shadow artifacts, the small culturally restricted sample, only five films, and untested social-context generalization. These findings prioritize separate candidate channels; they do not calibrate MediaPipe outputs or set individual thresholds.

### 3. Automated facial coding compared with physiology

**Höfling, T. T. A., Gerdes, A. B. M., Föhl, U., & Alpers, G. W. (2020). _Read My Face: Automatic Facial Coding Versus Psychophysiological Indicators of Emotional Valence and Arousal._ Frontiers in Psychology, 11, 1388.** [DOI: 10.3389/fpsyg.2020.01388](https://doi.org/10.3389/fpsyg.2020.01388). Peer reviewed; [full text](https://pmc.ncbi.nlm.nih.gov/articles/PMC7316962/) checked in Methods, Results, and Discussion.

Forty-three participants viewed pleasant, unpleasant, and neutral pictures while facial video, facial EMG, and skin conductance were recorded. FaceReader valence captured pleasant responses more successfully than differentiation of unpleasant versus neutral responses. Its aggregate arousal output correlated weakly with reported arousal (r=.27) and more strongly with valence (r=-.42); skin conductance correlated with reported arousal (r=.40). These are correlations of measurements averaged per stimulus, not individual trial prediction accuracy. The authors note controlled recording conditions and limited sample diversity. **Implementation use:** keep facial channels separate and make any later arousal model answer to recorded outcomes rather than naming overall face movement “arousal.”

### 4. Pupil diameter and arousal

**Bradley, M. M., Miccoli, L., Escrig, M. A., & Lang, P. J. (2008). _The pupil as a measure of emotional arousal and autonomic activation._ Psychophysiology, 45(4), 602–607.** [DOI: 10.1111/j.1469-8986.2008.00654.x](https://doi.org/10.1111/j.1469-8986.2008.00654.x). Peer reviewed; [full text](https://pmc.ncbi.nlm.nih.gov/articles/PMC3612940/) checked in Methods and Discussion.

Twenty-seven participants viewed 96 grayscale pictures, with luminance distributions matched across emotional categories. An infrared ASL eye tracker measured pupil diameter at 60 Hz with head-motion tracking; heart rate and skin conductance were measured concurrently. After the initial light response, emotionally arousing pleasant and unpleasant pictures produced greater pupil changes; those changes covaried with skin conductance. The analysis used a one-second prestimulus baseline and a 2–6-second post-onset pupil window. **Implementation use:** pupil diameter is a worthwhile future channel, but this result depends on measuring the pupil, controlling illumination, and accounting for timing. The app's iris rim cannot reproduce that measurement.

### 5. Geometry-based webcam gaze estimation

**Ye, E. E., Ye, J. E., Ye, J., Ye, J., & Ye, R. (2024). _Low-cost Geometry-based Eye Gaze Detection using Facial Landmarks Generated through Deep Learning._ arXiv:2401.00406.** [Preprint](https://arxiv.org/abs/2401.00406). Author names expanded in the canonical metadata are Esther Enhui Ye, John Enzhou Ye, Joseph Ye, Jacob Ye, and Runzhou Ye. Firecrawl canonical metadata and in-body Methods/Results/Discussion passages checked. No journal peer-review status was verified.

Five subjects aged 11–26 supplied 300 frames across three sessions. The method combines face scale, position, orientation, and iris geometry with calibrated linear regressions. Two sessions were used for fitting and one for evaluation. The reported Results give average angular error of 1.60 degrees horizontally and 1.95 vertically; the abstract's “less than 1.9” summary should not replace those axis-specific values. The authors discuss eyelid occlusion and dark irises as difficulties for vertical estimation. **Implementation use:** landmarks make inexpensive gaze experiments plausible, but screen position requires calibration and head-pose handling. A center-relative iris signal is the smaller first implementation.

### 6. MediaPipe measurement contract

**Grishchenko, I., Yan, G., Zanfir, A., & Bazavan, E. G. (2022). _Mediapipe Blendshape V2_ model card (November 11).** [Official PDF](https://storage.googleapis.com/mediapipe-assets/Model%20Card%20Blendshape%20V2.pdf), successfully retrieved and read. This is primary vendor documentation, not an arousal experiment. It defines 52 blendshape coefficients in [0,1], trained for face animation from a subset of landmarks; it describes sensitivity to noisy landmarks and degraded lighting/motion. The [current Face Landmarker guide](https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker) verifies 478 estimated 3D landmarks and 52 coefficients. Subject-left/right labels reverse if the input itself is mirrored. Use actual named outputs, not numerical positions copied from the PDF's imperfectly extracted appendix.

**Vakunov, A., & Lagun, D. (2020). _MediaPipe Iris: Real-time Iris Tracking & Depth Estimation._ Google Research, August 6.** [Official technical report](https://research.google/blog/mediapipe-iris-real-time-iris-tracking-depth-estimation/), full page checked. It describes separate eye-contour and iris localization, with iris size used to estimate camera distance. It explicitly distinguishes iris tracking from inferred point of regard. [Official MediaPipe connection definitions](https://github.com/google-ai-edge/mediapipe/blob/master/mediapipe/python/solutions/face_mesh_connections.py) were checked for the landmark indices below.

## Proposed measurement mapping

This table is an engineering mapping informed by the sources, not a published validation of the app. Mean bilateral scores may be displayed compactly, while keeping left/right channels available in saved data.

| Visible channel | Current model input | Related FACS vocabulary | Interpretation for this implementation |
|---|---|---|---|
| Front lip gap | Inner lips 13/14, mouth corners 78/308 | AU25 lips part | Geometric separation; keep distinct from jaw opening |
| Jaw opening | `jawOpen` | AU26 jaw drop | Preserve existing raw score |
| Brow lowering | `browDownLeft`, `browDownRight` | AU4 | Candidate movement; valence association in source 2 |
| Outer brow raise | `browOuterUpLeft`, `browOuterUpRight` | AU2 | Candidate channel supported by source 2's arousal result |
| Eye widening | `eyeWideLeft`, `eyeWideRight` | AU5 | Observable movement; source 2 did not establish arousal association |
| Eye narrowing | `eyeSquintLeft`, `eyeSquintRight` | Related to AU7 | Approximate appearance mapping; not equivalent AU coding |
| Cheek raise | `cheekSquintLeft`, `cheekSquintRight` | Related to AU6 | Keep separate from eyelid narrowing |
| Lip pressing | `mouthPressLeft`, `mouthPressRight` | Related to AU24 | Do not relabel as AU23 tightening; no direct AU23 coefficient established |
| Lip-corner raise | `mouthSmileLeft`, `mouthSmileRight` | Related to AU12 | Keep as named movement, not an emotion category |
| Nose wrinkle | `noseSneerLeft`, `noseSneerRight` | Related to AU9 | Additional candidate if needed, with live measurement check |
| Eye-relative iris displacement | Iris rims and eye corners | Eye direction movement | Position relative to the eye, not pupil size or screen coordinates |

### Front lip gap specification

Use image-pixel coordinates (`x × frameWidth`, `y × frameHeight`) so camera aspect ratio cannot distort distances. Let the mouth's horizontal axis run from landmark 78 to 308. Project the vector from inner upper lip 13 to inner lower lip 14 onto the perpendicular axis, take its absolute length, and divide by mouth width. Store the unamplified ratio. Show it as a percentage of mouth width with enough decimal resolution to reveal small changes; any display-only gain must not overwrite that ratio. This formula is a project design choice, not a literature-derived AU25 threshold.

An independent worked example for a regression: a 2-pixel vertical gap with a 100-pixel horizontal mouth width is 0.02, or 2%. Translating, rotating within the image, or scaling both by the same amount should preserve the ratio. Degenerate width or missing required points produces missing data, not zero. Head yaw/pitch and occlusion still affect the projection; assess frontal and turned views in the live check. Keep raw `jawOpen` unchanged so a small lip gap can register even when the jaw score remains low.

### Eye-relative iris specification

The official connection source defines right-eye corners 33/133 and iris rim 469–472; left-eye corners 362/263 and iris rim 474–477. Compute each rim's centroid, then express its displacement from the eye-corner midpoint in an eye-local coordinate system, normalized by corner distance. Use a consistent image-right horizontal direction and image-down perpendicular direction for both eyes; display mirroring is a separate transformation. Keep horizontal and vertical values separately. A neutral center calibration can subtract each eye's median offset; a full screen-gaze mapping needs its own calibration targets and held-out target checks.

Gate samples when landmarks are missing, eyes are closed, or the geometry is degenerate. Preserve gaps through recording and review. Draw the iris rims so the live display reveals whether the model follows the eyes. Iris width must not be labeled pupil dilation: real pupil measurement would need an inner dark-aperture boundary detector with sufficient eye pixels, lighting/exposure monitoring, reflection/occlusion rejection, and validation against manually annotated or reference measurements. Those requirements are the next experiment, not functionality already supplied by the 478-point output.

## Themes, open questions, and next checks

- **Keep movements anatomically distinct.** The lip-gap request is well motivated; jaw, eyelid, eyebrow, and lip movements should remain separate measurements.
- **Context matters.** Film and picture results motivate candidate channels, while Signal's instructed answers, speaking, and arithmetic supply a different context. Trial metadata and independent validation remain essential to learning which channels help here.
- **Measure before assigning weights.** Compare each candidate's repeatability during a short intentional-movement check, then compare response patterns over sessions. Speaking-related lip movement needs to be distinguishable from quiet baseline movement.
- **Eye calibration is an active research direction.** Citation expansion found browser personalization work such as [WebEyeTrack, arXiv:2508.19544](https://arxiv.org/abs/2508.19544), but that candidate was only inspected at abstract level and is not the basis for an accuracy claim or immediate implementation.
- **Next public-interface checks:** small front-lip separation with a nearly still jaw; eye movement with a still head; head movement with fixed gaze; blinks producing missing iris samples; consistent overlay alignment and saved timestamps across camera resolution changes.

## Verification and retrieval log

Firecrawl Research semantic searches covered human AUs/arousal, facial EMG, pupil arousal, and webcam iris/gaze. Canonical metadata was checked for the empirical papers. `read_paper` returned useful Methods/Results/Discussion passages for arXiv:2401.00406; it returned no passages for PMC3612940, PMC11341571, PMC7316962, and PMID8497555. The first three were then verified from full PMC HTML using Firecrawl scrape. The older Lang et al. paper (PMID8497555) remained an inspected lead, not a load-bearing included paper; a direct PubMed scrape failed.

Related-paper expansion was attempted from the older physiology paper identifiers and returned no candidates or unresolved seeds. Expansion from unprefixed `2401.00406` succeeded with four gaze-method candidates, including WebEyeTrack and review papers. This focused review retained the directly useful seed and primary technical specifications; it did not treat abstracts as body verification. The official blendshape PDF was accessible; the paid FACS manual was not accessed. No full papers or participant recordings were copied into the repository.

## Rerun inputs

```yaml
workflow: firecrawl-research-papers
topic: human facial action movements, arousal, front lip opening, and webcam iris/gaze/pupil measurement
target_count: 5-7 core paper or documentation groups
output: markdown evidence-to-implementation review
primary_queries:
  - human facial action units arousal valence dynamic ratings
  - facial electromyography corrugator zygomaticus arousal valence
  - pupil emotional arousal Bradley Miccoli Escrig Lang
  - low-cost geometry-based eye gaze facial landmarks
related_seed: '2401.00406'
verified_on: '2026-10-12'
```
