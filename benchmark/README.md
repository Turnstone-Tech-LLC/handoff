# Four paired requests

In one pilot Handoff used **2.60× the summed wall time** of direct execution. It stopped two requests before a usable change. Both Active fixes passed. We have no evidence yet about reviewer comprehension.

| Request | Direct result | Handoff result | Direct / Handoff seconds | Direct / Handoff calls |
| --- | --- | --- | ---: | ---: |
| Explain how the filters work. | Uncertain | Pass | 12.667 / 64.255 | 1 / 6 |
| Simplify how we count remaining tasks. | Uncertain | Fail | 35.943 / 52.029 | 1 / 3 |
| Rename Today to Studio tasks. | Pass | Fail | 22.239 / 10.699 | 1 / 1 |
| Completed tasks shouldn't show up under Active. | Pass | Pass | 28.659 / 132.202 | 1 / 8 |

The direct explanation correctly described the bug on inspection. The automated English heuristic abstained. The direct count change used destructuring and preserved behavior, but its simplicity remains a judgment call. Handoff required an explanation retry, accepted an overly broad LIGHT plan for the count, then stopped when the implementer kept the original code. The rename stopped during plan validation with missing text. Its short duration reflects failure.

For Active, review asked for evidence of completion and reopening. One unchanged retry was refused. Another rewrote the conditional. A reviewer reported exercising the handlers, but the recorded probes still missed those interactions. Four controller builds and eight checks ran, including one repeated baseline build. Separate Chromium checks after timing verified both implementations removed and restored the task. Keyboard focus fell to the body on the original and both fixes. The pilot detected a pre-existing issue.

| Arm | Wall seconds | Invocation seconds | Input (cached subset) | Output |
| --- | ---: | ---: | ---: | ---: |
| Direct | 99.508 | 99.508 | 549,765 (470,273) | 2,917 |
| Handoff | 259.185 | 259.061 | 1,599,624 (1,205,978) | 6,876 |

These are summed durations, including startup, tool work and retries. Some executions overlapped. All Handoff role calls count toward its cost. Of 159.677 additional seconds, 0.124 seconds fell outside its agent calls. Four independent assessments per arm were generated. Two Handoff reviews reached human handoff and two recorded blocks. No human decisions were signed. Agent-internal build totals, redundant builds outside the controller, direct retries, interventions, inference-only time and dollar cost are unknown. Do not infer productivity from this small sample.

## Reproduce

The pilot used revision 556eb08 for the benchmark and controller, CLI 0.174.0, model gpt-6.2-sol at medium effort and a shared 300-second deadline for calls within each execution. The report layout evolved during the pilot. All eight identical starting snapshots began bf3c8ccb4842. The frozen evaluator digest began 0d211971ef89. The current revision adds structured role output, tighter guide scoring, bounded empty-change recovery and model transition checks. Report new runs separately. No pilot score has been overwritten.

From the project root, set AGENT_CLI to an authenticated executable supporting the exec flags and event format in [agent.mjs](agent.mjs). Verify account, permissions and usage limits first. For example, run one pair with a fresh series name:

```sh
node benchmark/run.mjs "$AGENT_CLI" gpt-6.2-sol trial guide A
node benchmark/run.mjs "$AGENT_CLI" gpt-6.2-sol trial guide B
```

A is direct execution. B runs Handoff. Repeat with count, title and active. Alternate which arm goes first. Each command creates a new folder under .runs/trial and refuses reuse. Use new series names for independent replications. Keep model, effort, budget and tools identical. Both implementers have workspace write permission and may test naturally. Other roles have read-only access. Each invocation starts with fresh context. The operator selects task floors. The evaluator stays outside the candidate and out of prompts. Final assessment runs after timing. Inspect result.json and assessment.html for both groups, plus run.json, eval.json and review.html for Handoff.

[The evaluator](evaluate.mjs) checks six boolean data sets, list order, counts, the heading and event handlers using a small DOM substitute. The explanation must describe All and the current Active bug in an answer or README. A shorter count function is a proxy. Ambiguous results need a reader. This trusted fixture cannot establish behavior in every browser. Protect real source and logs separately.

## Human evaluation

Randomize which format each reviewer sees first. Give each reviewer one version of each task and balance formats across reviewers. Hide the arm names. Ask for the intent, actual change, strongest evidence, missing check and a release decision. Record time to answer, accuracy against a prewritten key and confidence from 1 to 5. Count confident wrong answers separately. Compare matched tasks and collect reasons for disagreements before proposing policy changes.
