# Handoff by Turnstone

**Minimize total engineering effort while preserving correctness, appropriate human judgment and confidence in the result.**

A one-line change hides completed tasks from Active. The checks pass. What happens to keyboard focus when the checkbox disappears?

That question is easy to lose in a long execution log. The work of reconstructing intent, evidence and unresolved decisions is **comprehension debt**. Handoff is a small local workflow that puts those decisions at the top of a portable review.

[Open the interactive review](https://turnstone-tech-llc.github.io/handoff/) or download the [offline copy](docs/index.html). The example uses real Chromium captures of the included app. Its edits, opinions and votes are scripted.

![Opening of a review showing the filter fix and the unresolved keyboard question](docs/preview.png)

## Try it

With Node 22+ and Git, run these commands from the project root. The demo needs no packages, account or credentials.

```sh
npm test
npm run demo
```

Open `reports/active.review.html` and expand the diff, verification details or execution path. Compare `reports/active.eval.json` with `reports/comparison.json`. The generated demo uses labeled reconstructions. To capture the browser version, install Playwright locally and its Chromium browser, then run `node example/capture.mjs RUN_ROOT/active` using the directory printed by the demo. Open `reports/active.browser.html` for the result.

## Choose the effort before dispatch

Tell Handoff what kind of work this is and set the minimum checks your project requires. The controller recommends implementation effort, independent roles and verification separately. The adaptive examples below assume a clean first pass and one reviewer when required. Each call starts a fresh context.

| Task kind | Effort | Roles | Calls | Checks | Builds |
| --- | --- | --- | ---: | --- | ---: |
| Explain existing behavior | Low | Answer | 1 | NONE | 0 |
| Refactor a small function | Low | Implement, review | 2 | TEST-ONLY | 1 |
| Change a visible label | Medium | Implement, review | 2 | LIGHT | 1 |
| Fix a regression | Medium | Implement, review | 2 | FULL | 2 |
| Change architecture or critical behavior | High | Plan, challenge, implement, review, evaluate | 5 | FULL | 1 |

A regression needs evidence from two versions. A new feature needs a candidate acceptance check. An explanation gets one call only when the operator allows an answer, the files stay unchanged and no reviewer roster or signing key requires review. The controller records missing independent assessment as unknown. Extra reviewers, retries and scope changes add work.

Use **dynamic** to start routine work with one implementer. The controller checks the actual edit before deciding whether to call a reviewer. Only an explicit clearance from a trusted adapter and a clean first pass can skip review of an edit. Critical and architectural tasks still pause at intake. [See the adapter contract](AGENTS.md#dynamic-review).

Use **guided** to decide on every request, **adaptive** to pause on architecture and critical behavior, or **autonomous** to follow the recommendation within the same safeguards. A routing choice can never approve or ship a change. Tasks without a mode and kind keep the original workflow.

[Inspect a guided recommendation](https://turnstone-tech-llc.github.io/handoff/intake.html) or [try the CLI](AGENTS.md#choose-a-route). The sample regression uses three reviewers to illustrate disagreement.

## Follow the evidence

```mermaid
flowchart LR
  I[Request and risk] --> P[Recommend effort, roles and checks]
  P --> G{Operator or policy}
  G -->|Discuss or adjust| P
  G -->|Proceed| B[Plan when needed, then implement]
  B --> V{Verify actual changes}
  V -->|Scope grew| S[Challenge the change] --> V
  V -->|Failed| B
  V -->|Passed| Q{Review required?}
  Q -->|Yes| R[Independent review]
  Q -->|Dynamic clearance| E
  V -->|Eligible unchanged answer| E[Evaluate]
  R -->|Revise| B
  R -->|Supported| E --> H[Human handoff]
  H --> T[Look for repeated problems]
  T --> X[Propose a separate experiment]
```

Planning and implementation each have a three-attempt limit. The highest applicable floor wins. Probes share one frozen model per snapshot within a verification pass. A strict majority can advance a proposal, and the report preserves minority objections. The default endpoint is an unsigned review. Signed decisions require a separately controlled reviewer key pinned at intake.

Run `node src/cli.mjs trends .runs/team/*/eval.json` on a set of finished runs. Inspect cases where repeated objections, incomplete checks or high coordination costs suggest a better approach. Test one proposed change on fresh tasks. A person decides whether to adopt it. Evaluations never change the policy being evaluated.

## Adapt it

Start with [a manual run](AGENTS.md), wire the [adapter](example/adapter.mjs) to your checks and connect the [driver](src/drive.mjs) to an existing role launcher. Keep the controller, state and checks outside the writer's reach. Reports contain raw diffs. Keep real runs private.

## What did the experiment show?

[Compare the three routes on ambiguous requests](benchmark/uncertain/README.md). Dynamic routing cleared one report change that crashed on an undated refund. [A new suite](benchmark/undated/README.md) catches it. In the [earlier order service trial](benchmark/fulfillment/README.md), both arms passed all functional checks and direct execution caught one more injected fault.

Across five small requests, adaptive Handoff used 12 agent calls versus 26 for the previous workflow. It took 44% less total elapsed time, yet still took 53% longer than direct execution. One refactor passed the checks and stalled in review. [See why and repeat the comparison](benchmark/ADAPTIVE.md). We have yet to measure whether reviewers save time or make better decisions. [The human study](study/README.md) is ready to run.

## License

[MIT](LICENSE) · Turnstone Tech LLC
