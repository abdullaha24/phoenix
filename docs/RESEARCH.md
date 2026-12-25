# Phoenix smart progression research — 14 October 2026

The release follows the user's choices: no introduction tier; selected volume/range/path immediately; 2.5 kg plates; visible 2+ reps-left confirmation; repeatable manual target changes that count toward progression; shared exercise progression across workout days. The same exercise + role + progression path shares working load and rep progress. Primary and secondary work stay separate; each workout retains its own selected set count and range.

The research informs recommendations. It does not establish that one exact software algorithm is universally optimal or prescribe automatic changes to the user's programme.

## Training evidence

- [ACSM's 2026 resistance-training position stand announcement](https://acsm.org/science-spotlight-acsm-releases-new-position-stand-on-resistance-training/) and [official 2026 summary](https://www.acsm.org/wp-content/uploads/2026/03/Resistance-Training-Position-Stand-infographic.pdf): current guidance updates the 2009 position stand and emphasizes consistency, personalizing training to goals, and progressive overload. Applied by respecting the user's selected prescription and making progression adjustable. The full article's [PubMed record](https://pubmed.ncbi.nlm.nih.gov/41843416/) was identified; full-text web access encountered a browser challenge, so inaccessible sections are not treated as reviewed evidence.
- [Plotkin et al., 2022 randomized trial](https://pubmed.ncbi.nlm.nih.gov/36199287/): load progression and repetition progression were both viable approaches over the studied eight-week programme. Applied by retaining both strength/load and double/rep progression rather than treating only weight increases as progress. This supports the general design; it does not validate Phoenix's exact +1-rep rule or extrapolate to every exercise/population.
- [2024 overload progression trial](https://pubmed.ncbi.nlm.nih.gov/38286426/): both load and repetition progression improved strength and muscle size in the studied early-training population. Supports treating manually performed higher reps as evidence rather than excluding them because they differ from an old prescription.
- [Larsen et al., 2021 systematic review](https://pubmed.ncbi.nlm.nih.gov/33520457/): subjective and objective autoregulation approaches can account for daily performance/readiness. Applied by accepting manually adjusted work and retaining effort information when the user supplies it.
- [Autoregulation meta-analysis, 2022](https://pmc.ncbi.nlm.nih.gov/articles/PMC8762534/): autoregulation evidence does not establish universal superiority over standardized prescription. Phoenix therefore offers adjustable progression and optional effort feedback rather than imposing a claim that one rigid scheme is best.

## Implemented progression decisions

1. No global introduction, per-exercise exposure ramp or calibration graduation. Selected sets/range/path apply immediately.
2. Shared exercise/role/path load across days. Day A secondary bench progressing to 50 kg means Day C secondary bench also starts at 50 kg. The calendar/workout name is not a progression boundary.
3. Strength: successful selected targets earn the configured increment after the user's configured number of successful exposures. No mandatory 5-to-6-rep bridge. Double progression: actual per-set reps advance toward the selected upper range, then load increases and reps return to the lower range. Fixed: repeat without automatic advancement.
4. Exact manual starting load becomes the shared baseline immediately. Current active unlogged sets update; logged results and their original targets remain intact. Remaining active work can be adjusted repeatedly. Today-only is an explicit exception to carrying edits into future progression.
5. Manually performed loads/reps count. Mixed work-set loads carry the heaviest logged work-set load forward without adding another automatic load increase. All logged work sets must qualify at a consistent load before that extra increase is earned. This is a transparent implementation choice, not a claimed research mandate.
6. No hidden requirement to enter RIR. Blank RIR is unmeasured effort, not an inferred score. Explicit RIR below 2 holds an automatic increase; missed targets recommend repeating/reviewing, without an automatic forced deload. User holds, incomplete work, and recorded symptom exclusions remain distinguishable from successful comparable work.
7. A 2.5 kg plate on each side gives +5 kg barbell total. Dumbbells retain independent per-hand increments. The app shows guidance for large relative jumps while allowing manual overrides.

## UX evidence

- [Nielsen Norman Group: visibility of system status](https://www.nngroup.com/articles/visibility-system-status/): persistent feedback confirms that an action registered. The RIR button changes to a filled checked state, a count identifies the affected logged sets, and each confirmed set displays a badge.
- [NN/G: user control and freedom](https://www.nngroup.com/articles/user-control-and-freedom/): clear reversal and exit actions. Confirmation can be undone; target edits are repeatable; future progression is the default with a clear today-only alternative; dialogs retain visible close/cancel controls.
- [W3C button pattern](https://www.w3.org/WAI/ARIA/apg/patterns/button/): a stable toggle label exposes selected state through aria-pressed. The 2+ button follows this pattern.
- [WCAG status messages](https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html): state changes are available through a polite status region. Visual success uses text/checkmarks as well as color.
- [Google Material touch target guidance](https://github.com/material-components/material-components-web/blob/master/packages/mdc-touch-target/README.md): the confirmation target is at least 48 px high. Checked at 320 px and 390 px viewport widths.

## Apps Script and persistence guidance

- [Google HTML Service communication](https://developers.google.com/apps-script/guides/html/communication): RPC calls are asynchronous and can complete out of order. Manual target edits use the existing serialized, locally persisted mutation queue with stable operation IDs and entity versions.
- [Apps Script best practices](https://developers.google.com/apps-script/guides/support/best-practices): minimize service calls and batch reads/writes. The behavior migration batches audit writes and retains request-scoped table reads.
- [LockService](https://developers.google.com/apps-script/reference/lock/lock-service): mutations and migration run under the existing script lock. Retries acknowledge operation IDs instead of applying the same change twice.
- [HTML Service best practices](https://developers.google.com/apps-script/guides/html/best-practices): the app keeps its separate HTML/CSS/client files and asynchronous bootstrap. Old bootstrap caches are rejected using the behavior version.

## Evidence limits

142 automated checks and 19 real Apps Script/Google Sheets checks cover the release. Mobile browser previews cover confirmation/undo/reload, target edits after logging, mixed-load summaries, light/dark themes and 320/390 px widths. Physical-phone use under actual gym reception remains a field check; controlled retry/recovery tests retain the prior release's safeguards.
