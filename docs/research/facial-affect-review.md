# Literature review: facial movement and affective state

Focused review for Signal, 12 October 2026. Ten papers are covered across this synthesis and [five complementary empirical studies](affect-empirical-evidence.md). This is a targeted design review, not a systematic review. All included papers are peer reviewed; source access is recorded below.

## Abstract

Facial movements contain useful information about changing affect in studied settings. The strongest design for this prototype is to preserve individual movements and their time course, then compare them with the participant's own ratings and known task phases. Dynamic film studies, component-based FACS studies and response-coherence experiments supply concrete hypotheses for brow, cheek, eyelid and lip channels. They also show why context and speaking controls belong in the experiment. [Zhang et al. 2024](https://pmc.ncbi.nlm.nih.gov/articles/PMC11341571/), [Namba et al. 2017](https://pmc.ncbi.nlm.nih.gov/articles/PMC5415601/), [Mauss et al. 2005](https://doi.org/10.1037/1528-3542.5.2.175).

The literature debates how best to describe emotion: a few discrete categories, broader dimensions, richer semantic spaces, or changing appraisal components. Those disagreements need not stall measurement. Separate reported pleasantness and activation, retain episode context, and preserve observable channels instead of making every movement an emotion label. Our implementation choices are documented in [the bounded spec](../affect-spec.md).

## Core papers

### 1. Dynamic actions and reported affect

**Junyao Zhang, Wataru Sato, Naoya Kawamura, Koh Shimokawa, Budu Tang and Yuichi Nakamura (2024). “Sensing emotional valence and arousal dynamics through automated facial action unit analysis.” Scientific Reports.** [Full text](https://pmc.ncbi.nlm.nih.gov/articles/PMC11341571/); [verified DOI](https://doi.org/10.1038/s41598-024-70563-8).

Twenty-three Japanese adults watched five emotional films. FaceReader 9 supplied 20 action-unit channels; second-by-second valence/arousal reports were collected by cued recall during subsequent viewings. Brow lowering related negatively to reported valence and lip-corner pulling positively. Several other channels related to arousal. Participant-held-out random-forest correlations averaged **r=.42 for valence and r=.29 for arousal**, with no significant advantage over the linear comparator. These are correlations, not percentages correct.

The authors discuss small-sample/context limits and possible eyebrow-shadow artifacts. This was a film-viewing task, not free speech. **App inference:** separately preserve brow, cheek, eyelid, nose and lip channels; collect independent participant ratings and context. The model's features/weights do not calibrate MediaPipe. The earlier [human evidence note](human-eye-evidence.md) records an AU10 table/narrative inconsistency; it is not treated as special evidence for arousal.

### 2. A more recent temporal model

**Hiroki Nomiya, Koh Shimokawa, Shushi Namba, Masaki Osumi and Wataru Sato (2025). “An Artificial Intelligence Model for Sensing Affective Valence and Arousal from Facial Images.” Sensors.** [Full text](https://pmc.ncbi.nlm.nih.gov/articles/PMC11859956/); [verified DOI](https://doi.org/10.3390/s25041188).

A recurrent model used time-series AU inputs from a 48-person Japanese expression database containing 25 valence/arousal combinations per person. The authors performed participant-held-out validation and a separate test using the 23-person film dataset above. Test correlations were positive and comparable to FaceReader. This provides a concrete example of temporal modeling tied to affect reports; it does not independently replicate the film dataset, which is reused.

Training expressions involved instructed recall/expression, and the paper reports limits in generalization and feature coverage. Signal uses different measurements. **App inference:** retain temporal data and separate ratings so future analyses have a defined reference; do not copy published weights into differently scaled model outputs. No pretrained affect model is adopted here.

### 3. Dynamic expressions and appraisal theory

**Klaus R. Scherer, Heiner Ellgring, Anja Dieckmann, Matthias Unfried and Marcello Mortillaro (2019). “Dynamic Facial Expression of Emotion and Observer Inference.” Frontiers in Psychology.** [Full text](https://pmc.ncbi.nlm.nih.gov/articles/PMC6434775/); [verified DOI](https://doi.org/10.3389/fpsyg.2019.00508).

Twenty professional actors portrayed 13 emotions in scenario-based affect bursts; a second study used 34 observers and a subset of the portrayals. Facial action configurations broadly supported appraisal-based predictions and observers used related configurations in judging the portrayals. The study emphasizes combinations and temporal structure.

The target was production/perception of enacted expressions, not independently verified private emotion in spontaneous conversation. **App inference:** preserve combinations and timing, and distinguish instructed-action checks from spontaneous recordings. Peak timing is a useful first summary; raw traces are retained for later onset/recovery analysis.

### 4. Reliability, specificity and context

**Lisa Feldman Barrett, Ralph Adolphs, Stacy Marsella, Aleix M. Martinez and Seth D. Pollak (2019). “Emotional Expressions Reconsidered: Challenges to Inferring Emotion From Human Facial Movements.” Psychological Science in the Public Interest.** [Full text](https://pmc.ncbi.nlm.nih.gov/articles/PMC6640856/); [verified DOI](https://doi.org/10.1177/1529100619832930).

This research review evaluates reliability, specificity, generalizability and validity of facial configurations as evidence for emotion. It finds substantial variation within categories and dependence on setting, task and culture. It distinguishes recognizing stereotyped posed expressions from identifying an independently established emotional state.

**App inference:** use neutral movement names, independently reported labels, explicit context and repeated comparisons. A good-looking face mesh establishes usable tracking, while empirical association with reported experience is a separate question tested by the experiment.

### 5. Richer emotional spaces

**Alan Cowen, Disa Sauter, Jessica L. Tracy and Dacher Keltner (2019). “Mapping the Passions: Toward a High-Dimensional Taxonomy of Emotional Experience and Expression.” Psychological Science in the Public Interest.** [Full text](https://pmc.ncbi.nlm.nih.gov/articles/PMC6675572/); [verified DOI](https://doi.org/10.1177/1529100619850176).

This review argues that emotion studies should examine a richer space of experiences and expressions than six categories or two dimensions alone. It integrates work on language, face, body and voice and emphasizes gradients and multidimensional reliability.

It is a competing conceptual synthesis, not a calibration dataset for this app. **App inference:** separate valence/arousal are useful economical annotations, while flexible episode labels and context preserve distinctions those two scales cannot capture.

## Themes, debates and implementation

The studies converge on the value of timing, distinct components, reference ratings and specified context. They differ in theory, elicitation, measurement and how strongly mappings generalize. Actor enactment, observer judgment, subjective experience, EMG and automated facial coefficients are different outcomes; they are kept distinct in the notes above and in the [empirical evidence file](affect-empirical-evidence.md).

For Signal, the smallest useful implementation is participant-labeled segments, optional separate experience ratings, selected baselines, per-channel means/peaks/timing, and speech/context information. A neutral spoken passage is a useful control for spoken answers. These are engineering choices informed by the studies, not universal literature thresholds. No new sensor purchase is necessary for this step.

## Sources, access and rerun inputs

Canonical metadata and all five linked full texts were inspected using Firecrawl. The paper-index body reader returned no passages for the Barrett review, so full PMC pages were scraped successfully. Related expansion with prefixed PMC and DOI seeds did not resolve; complementary work successfully used numeric seed `3100299311443198159` as documented in the empirical notes. Full text is retained only in ignored local research captures; participant data were not sent to research services.

```yaml
workflow: firecrawl-research-papers
topic: psychology of facial movements and affective state
target_count: 10 across synthesis and empirical notes
output: applied literature review plus bounded implementation spec
queries:
  - facial movements emotion affect psychological science emotional expressions reconsidered Barrett Adolphs Marsella Martinez Pollak 2019
  - facial expression emotion self report valence arousal facial action units spontaneous automated validation 2024 2025
primary_ids:
  - pmcid:PMC11341571
  - pmcid:PMC11859956
  - pmcid:PMC6434775
  - pmcid:PMC6640856
  - pmcid:PMC6675572
verified_on: 2026-10-12
```
