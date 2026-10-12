# Facial movement and affect: empirical evidence for Signal

Verified 2026-10-12. Focus: primary human studies complementing the theory/review synthesis and existing `human-eye-evidence.md`. This is a targeted research brief, not a systematic review. All five studies below are peer-reviewed; their methods and results were checked in full text.

## Synthesis

Facial behavior can track aspects of experienced affect within a person, and particular facial components can associate with reported experiences in a specified setting. The useful experimental target is the relationship between a person's changing expression, reported experience, and physiology across a defined episode. The studies below support preserving separate channels and temporal phases: their associations vary by emotion, measurement, and context.

For Signal, the strongest immediate design is repeated, labeled episodes with the same participant, synchronized movement traces, and separate valence and arousal reports. Camera-derived geometry, model coefficients, manually coded FACS, and electrode EMG are different measurements. The app recommendations below are explicitly **inferences** from these experiments; none validates Signal's present camera model or provides a transferable emotion threshold.

## Primary studies

### 1. Within-person coordination across experience, face, and physiology

**Iris B. Mauss, Robert W. Levenson, Loren McCarter, Frank H. Wilhelm, and James J. Gross (2005). “The tie that binds? Coherence among emotion experience, behavior, and physiology.”** DOI: [10.1037/1528-3542.5.2.175](https://doi.org/10.1037/1528-3542.5.2.175). [Author-laboratory full text](https://bpl.studentorg.berkeley.edu/docs/87-Tie%20that%20binds05.pdf).

- **Design:** 60 female undergraduates recruited; 59 retained. A five-minute film moved through amusement, sadness, and amusement. Participants viewed it three times under counterbalanced rating instructions. Continuous self-reports, observer ratings of facial behavior, cardiovascular measures, skin conductance, and movement supported within-person, second-by-second cross-correlations.
- **Finding:** Experience and expressive behavior were closely associated; associations involving physiology were more modest. Greater amusement intensity accompanied stronger behavioral–physiological coherence; the equivalent sadness result was absent.
- **Limits:** Facial behavior was globally rated by observers, not measured with EMG or automated AUs. Some experiential timelines came from cued recall during later viewings. Only two emotions and a young, female sample were studied.
- **Signal inference:** Analyze each participant's changes over time and retain channel-specific timing. A physiology trace need not reproduce the face trace for a trial to be informative.

### 2. Facial components and self-reported experiences

**Shushi Namba, Russell S. Kabir, Makoto Miyatani, and Takashi Nakao (2017). “Spontaneous Facial Actions Map onto Emotional Experiences in a Non-social Context: Toward a Component-Based Approach.”** DOI: [10.3389/fpsyg.2017.00633](https://doi.org/10.3389/fpsyg.2017.00633). [Full text](https://pmc.ncbi.nlm.nih.gov/articles/PMC5415601/).

- **Design:** 31 Japanese undergraduates recruited; recordings from 29 were analyzed, yielding 116 film responses. Two independent evaluators selected each response's apparent apex; facial actions there were manually FACS-coded and related to ratings of 16 emotional experiences.
- **Finding:** AU10, upper-lip raising, associated with disgust; AU12, lip-corner pulling, positively predicted amusement and contentment and negatively predicted several negative experiences. AU23, lip tightening, predicted sadness ratings. Associations were not uniformly one action–one emotion.
- **Limits:** Small sample, selected peak frames, stepwise model selection, and rare actions. Hierarchical models incorporating participant and stimulus random effects failed to converge. These exploratory associations are not independently validated classification rules.
- **Signal inference:** Retain separately named lip, brow, and eye measurements alongside participant reports. Use these results to select hypotheses to test, rather than embedding their coefficients or categorical labels into the app.

### 3. Coordination changes across anticipation, stimulation, and recovery

**Elena Constantinou, Elke Vlemincx, and Georgia Panayiotou (2023). “Testing emotional response coherence assumptions: Comparing emotional versus non-emotional states.”** DOI: [10.1111/psyp.14359](https://doi.org/10.1111/psyp.14359). [Publisher full text](https://onlinelibrary.wiley.com/doi/full/10.1111/psyp.14359).

- **Design:** Final sample 79 young adults, including 12 men. Six approximately two-minute film clips covered pleasant, unpleasant, and neutral conditions; each had 30 seconds of anticipation and recovery. Continuous pleasantness ratings were paired with corrugator and zygomatic EMG, heart rate, and skin conductance.
- **Finding:** Only experience–expression coherence was higher during emotional than neutral films. Experience–expression and experience–skin-conductance coherence increased from anticipation to emotional viewing. Of those relationships, only experience–corrugator coherence returned to baseline during recovery.
- **Limits:** Continuous arousal was not measured: distance from neutral valence was used as an intensity index, which the authors explicitly distinguish from experienced arousal. Correlations assume linearity; 30-second recovery may be too short. Two participants were excluded for valence ratings contrary to the intended film category, a selection choice relevant to generalization.
- **Signal inference:** Label anticipation/task/recovery explicitly; collect arousal separately from pleasantness. Compare individual channels across phases rather than collapsing them into one score.

### 4. Smile dynamics, context, and head-motion handling

**Karen L. Schmidt, Jeffrey F. Cohn, and Yingli Tian (2003). “Signal characteristics of spontaneous facial expressions: automatic movement in solitary and social smiles.”** DOI: [10.1016/S0301-0511(03)00098-X](https://doi.org/10.1016/S0301-0511(03)00098-X). [Full text](https://pmc.ncbi.nlm.nih.gov/articles/PMC2839541/).

- **Design:** Selected analyzable smiles from 49 solitary film viewers and 15 social interviewees, using manual coding and automated lip-corner tracking. Measurements were normalized by initial mouth width, with eye-corner anchors compensating for small head movements.
- **Finding:** Mean onset duration was under one second in both contexts and did not differ significantly. Movement amplitude differed; accompanying facial actions also related to peak/offset variation.
- **Limits:** Separate cohorts, all-male social sample, and exclusion of occlusion/excessive head movement prevent a clean causal estimate of social context. One solitary participant lacked an offset and was excluded from subsequent phase analysis. This is a movement study, not a direct self-report validation of affect.
- **Signal inference:** Preserve onset, peak, and recovery features plus pose/visibility quality. A session average discards useful expression dynamics.

### 5. Speech as a measurement control

**Wataru Sato and Takanori Kochiyama (2023). “Crosstalk in Facial EMG and Its Reduction Using ICA.”** DOI: [10.3390/s23052720](https://doi.org/10.3390/s23052720). [Full text](https://pmc.ncbi.nlm.nih.gov/articles/PMC10007323/).

- **Design/finding:** 29 Japanese adults performed frowning, smiling, chewing, and vowel utterance, separately and in combinations. Speaking and chewing produced activity in zygomatic EMG as well as masseter/suprahyoid channels. Independent component analysis reduced contamination in the recorded EMG.
- **Limit:** An electrode experiment involving instructed actions; it does not establish that the same correction works for webcam landmarks or spontaneous conversation.
- **Signal inference:** Timestamp speaking intervals and compare quiet and speaking periods separately. Add a neutral speaking control before interpreting lower-face changes during verbal answers.

## Smallest useful experiment: inferred from the evidence

Keep synchronized raw movement measures, participant ID, trial/phase boundaries, speech status, pose/visibility flags, and separate reported valence/arousal. Repeat comparable quiet and speaking conditions. Specify the facial measures and analysis windows before examining outcomes; choose calibration settings on earlier trials and evaluate on later trials. Frame count is not an independent participant count. Replication within the same person is the next question, followed by generalization across people and contexts.

## Retrieval and rerun inputs

Workflow: `firecrawl-research-papers`; topic: spontaneous human facial behavior, affect, response coherence, dynamics, and speech confounds; target: 4–6 complementary primary studies; output: applied evidence brief.

Firecrawl Research semantic search used “within-person emotional experience facial behavior autonomic physiology coherence” and “spontaneous facial actions self reported emotional valence arousal.” Canonical metadata were inspected using PMID/PMCID identifiers. Related expansion with numeric seed `3100299311443198159`, mode `citers`, found additional papers including Golland et al. (2018). Prefixed PMC graph seeds did not resolve reliably. Every selected paper's `read_paper` request returned empty passages; general Firecrawl scraping then verified the full texts linked above. Mauss's laboratory PDF parsed successfully; there were no failed selected-paper PDFs. Golland's publisher abstract/method excerpts were accessible but full body was not obtained, so it was not used as a load-bearing source. No participant recordings or identifiers were sent in research queries.
