# Design decisions

- **One controller.** The CLI and driver supply data to the same transitions. The interactive path records what executed, including loops. A second graph definition would introduce drift.
- **A handoff is enough by default.** Only a separately controlled, pinned reviewer key can produce signed approval, rejection or override. There is no unsigned approval action.
- **One pass, one build per snapshot.** Reuse the frozen model across probes. A cross-run cache would require reproducible dependency and environment identities. The pilot repeated a baseline on retry. That remains a measured cost.
- **Evidence follows the proposal.** Changes and answers can be revised. Keep previous dissent in history, pin the panel, and bind answer reviews to the attempt because answers can share a tree.
- **Keep evaluation separate.** Freeze the rubric before comparing runs. A suggestion can become a future check after review. It cannot change the active policy.
- **Publish a fixture only.** The static demo contains a curated sample and supplemental browser captures. Real prompts, command logs and run files remain local.
- **Let an operator supply settled criteria.** Planning and evaluation calls add overhead even when no checks run. A preset can save those two calls on a clean low-risk run. Keep independent review and record that no qualitative evaluation ran. The live comparison predates this option.
- **Separate effort, verification and roles.** A small regression can require two builds but only one implementation and one independent review. Preserve existing routing for old tasks. With explicit mode and kind the operator owns classification and the controller enforces floors.
- **Keep improvement advisory.** Measure duration and usage at dispatch, including failed calls. Show what each role contributed. Treat adjustments, objections, repeated work and high coordination time as hypotheses for a later experiment. An observation can never approve work or rewrite policy.
- **Decide after verification.** In dynamic mode the adapter can clear a bounded first-pass edit for an unsigned handoff. Missing clearance, dissent, retries, increased risk and protected decisions preserve independent scrutiny. An agent cannot grant itself clearance. A requested review that agrees on the first pass needs no separate evaluator, matching adaptive mode.
- **No change can be the right change.** An operator can allow a refactor to end with a recommendation to keep the code. It always needs an independent reviewer because no check can support it.
