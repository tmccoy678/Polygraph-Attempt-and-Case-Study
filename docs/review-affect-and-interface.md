# Affect research and compact interface review

12 October 2026. Baseline: `e728590`; review covers the implementation patch and its source specs. Scope: Taylor’s requested psychology literature review, implementation of observable measurement/participant annotation capabilities, and a lean recording/review UI.

## Standards

The reviewer identified one fractional-endpoint defect: rounding a recording end outward could fail native form validation and backend bounds validation. Exact seconds and `step="any"` resolve it; a public browser regression reproduces the original failure and passes after the fix. Follow-up found no new actionable issues in the expanded channel registry, compact settings, or Stop placement. Stop retains the existing save handler and visibility on both finish paths. The review grid preserves hidden views and responsive stacking.

Final remaining findings: 0.

## Spec

The reviewer identified the same fractional-endpoint defect and an omitted-channel defect: segment statistics initially lacked saved bilateral/raw eye channels. Both are resolved. Known-value tests verify left/right statistics, peak timing, baseline differences and missingness. Follow-up confirmed collapsed settings, accessible recording controls, adjacent video/signals, and removal of the requested extra boxes. The final toolbar Stop placement and compact playback layout match the latest request.

Final remaining findings: 0.

## Verification

- Eight Python tests and 21 JavaScript/browser tests passed in the final full-suite run. They cover real local speech recognition, acquisition/playback, face alignment, missingness, neck placement, chart scaling, annotation CRUD/validation, exact recording bounds and segment statistics.
- After observing the actual 1043 × 617 browser viewport, the compact-layout regression was extended and failed because Stop was below the viewport. Moving Stop into the camera toolbar made it pass at both 1280 × 800 and 1043 × 617. The final targeted run also passed microphone recording/playback and recorder-error final-chunk preservation (3/3).
- Synthetic browser inspection used the real MediaPipe model and the existing public portrait fixture in an isolated temporary session store. All 21 captured frames contained the new upper-lip, bilateral upper-lip, lip-corner lowering and lip-puckering channels. Screenshots were inspected at both viewport sizes; this is acquisition/UI verification, not participant validation.
- JavaScript syntax and `git diff --check` passed.
- The actual local app was refreshed only after confirming the camera was off and no session was recording. The backend was restarted through the existing launcher; saved session JSON hashes were unchanged. No participant labels or ratings were assigned.

Source review and implementation specifications: [affect spec](affect-spec.md), [ten-paper psychology synthesis](research/facial-affect-review.md), [primary empirical evidence](research/affect-empirical-evidence.md). Original recordings and full paper captures remain excluded from Git.
