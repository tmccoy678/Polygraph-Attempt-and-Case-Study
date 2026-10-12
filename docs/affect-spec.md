# Affect research: bounded implementation

Requested by Taylor on 12 October 2026. Extend the existing app and preserve recordings. Evidence: [psychology synthesis](research/facial-affect-review.md) and [primary studies](research/affect-empirical-evidence.md). The choices below are engineering inferences from the studies.

## Scope

1. Add separately named upper-lip raise, lip-corner lowering and lip puckering model channels. Preserve available left/right values for bilateral channels, their compact mean, and missingness. Use the existing MediaPipe model; model coefficients remain distinct from manually coded FACS intensities.
2. Let the participant annotate saved time segments with a condition/phase, optional context, and optional reported valence/arousal (separate 1–9 scales). Defaults are unrated/unlabeled. A transcript click selects approximate segment bounds; the user can refine them against playback. Labels remain participant reports, with no classification from appearance.
3. Save annotations through the existing local session API without changing original frames, audio, transcript or video. Support create/update/delete; validate bounds, identifiers, enums and ratings. Old recordings work unchanged. Removing/reclassifying a baseline clears references to it.
4. For each segment, summarize mean, peak, peak time and valid sample count for each recorded channel. An optional explicitly selected baseline supplies mean difference when each window has at least five valid samples and 75% of its observed samples valid. Preserve missing values; do not interpolate. Facial channels require detected faces; neck/audio remain independent. These thresholds are project quality rules. Peak time is an observed maximum, not a threshold-derived onset.
5. Keep the review frontend to video, recorded signals, a selected detail measurement and synchronized dictation in one timeline card. Remove the separate summary, words/events and comparison boxes. Put annotations, context/ratings, session information, Watch import and exports behind small tools controls. Show only a concise selected-channel summary beside its chart. Live dictation uses the same plain, bounded text treatment. Collapse setup into Recording settings, keep Prepare/Record accessible, and arrange camera and live signals together on laptop screens. Detailed analysis and automatic events remain in the backend/export.

## Evidence mapping

- Namba 2017 and Zhang 2024: separate facial components and participant ratings; add upper-lip/corner/pucker channels without universal weights.
- Mauss 2005 and Constantinou 2023: within-person comparisons and phase labels; keep valence and arousal separate.
- Schmidt 2003 and Scherer 2019: retain temporal information; expose peak timing while retaining raw traces for onset/recovery inspection.
- Sato and Kochiyama 2023: keep speaking context explicit and encourage a neutral speaking baseline for verbal answers. Their electrode correction is not transferred to the camera.
- Barrett 2019 and Cowen et al. 2019: preserve context, dimensional ratings and uncertainty about mappings. No fitted affect model is part of this implementation.

## Verification

Use the existing agreed seams: exported scientific measurements, `analysis.summarize`, public browser controls/media, and the saved-session API. Red/green checks cover known channel values/missingness, exact segment statistics/baseline differences, validated annotation persistence/deletion, and lean review interaction. Use synthetic media/session data. Do not alter Taylor's recording or assign truth/lie labels without Taylor's answer.
