# Handoff by Turnstone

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

## How it works

```mermaid
flowchart LR
  I[Request and context] --> P[Plan and criteria]
  P -->|low risk| B[Implement or answer]
  P --> S[Skeptic]
  S -->|revise| P
  S -->|accept plan| B
  B --> V{Verify}
  V -->|risk rose| S
  S -->|accept wider scope| V
  V -->|failed| B
  V -->|met| R[Independent review]
  R -->|revise| B
  R --> E[Evaluate] --> H[Human handoff]
```

A local controller selects the highest tier required by the task, plan and actual edits. Three plan attempts or three change attempts without success stop the run. Reviewers see the request, criteria, diff and evidence. A majority can advance a proposal while a minority objection stays visible.

| Floor | Example request | Checks in the supplied adapter |
| --- | --- | --- |
| NONE | Explain how the filters work. | No build. An answer can leave the files untouched. |
| TEST-ONLY | Simplify how we count remaining tasks. | Count the unfinished items. |
| LIGHT | Rename Today to Studio tasks. | Also check All and the exact label when expectedLabel is set. |
| FULL | Completed tasks shouldn't show up under Active. | Also reproduce the original symptom and verify the fix. For a new feature use candidate acceptance instead. |

A build here evaluates the small list module. Each probe shares a frozen result for the same content within that pass. The negative control leaves the bug in place. Its count passes and its Active check fails.

## Use it with a project

Start with [one manual run](AGENTS.md). Pick a small source folder and wire [the adapter](example/adapter.mjs) to your existing checks. Use the CLI one step at a time or connect [the driver](src/drive.mjs) to your own role launcher. Keep expensive checks proportional to the change.

The default endpoint is a review, with no recorded approval. Teams that need signed decisions can pin a reviewer key at intake. Handoff never merges or deploys. It assumes trusted local code and protected state. Run directories include raw diffs and may contain sensitive information.

## What did the pilot show?

Direct execution was faster overall. Handoff blocked two of four tasks and identified missing transition evidence on a third. See [the live pilot and its limits](benchmark/README.md) for the paired results, costs, failures and reproduction steps. The scripted demo tests workflow mechanics. Neither exercise measures what a human actually understood.

## License

[MIT](LICENSE) · Turnstone Tech LLC
