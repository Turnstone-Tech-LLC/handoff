# Design decisions

- **One controller.** The CLI and driver supply data to the same transitions. The interactive path records what executed, including loops. A second graph definition would introduce drift.
- **A handoff is enough by default.** Only a separately controlled, pinned reviewer key can produce signed approval, rejection or override. There is no unsigned approval action.
- **One pass, one build per snapshot.** Reuse the frozen model across probes. A cross-run cache would require reproducible dependency and environment identities. The pilot repeated a baseline on retry. That remains a measured cost.
- **Evidence follows the proposal.** Changes and answers can be revised. Keep previous dissent in history, pin the panel, and bind answer reviews to the attempt because answers can share a tree.
- **Keep evaluation separate.** Freeze the rubric before comparing runs. A suggestion can become a future check after review. It cannot change the active policy.
- **Publish a fixture only.** The static demo contains a curated sample and supplemental browser captures. Real prompts, command logs and run files remain local.
- **Let an operator supply settled criteria.** Planning and evaluation calls add overhead even when no checks run. A preset can save those two calls on a clean low-risk run. Keep independent review and record that no qualitative evaluation ran. The live comparison predates this option.
