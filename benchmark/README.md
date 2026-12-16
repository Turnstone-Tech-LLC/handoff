# Does the extra review pay for itself?

These are historical results. See the [new three-way comparison](ADAPTIVE.md) for adaptive routing.

Direct execution was faster in 8 of 8 pairs. Handoff took 4.18× the summed elapsed time on these small requests. It reached human handoff in 5 of 8 runs. A review record can expose risks, but we have yet to measure whether it saves people time.

## Revised workflow · 16 live executions

We ran each of the four original requests twice per arm at revision `2b21366`. The earlier pilot below adds one execution per arm per task, for **24 live executions** in total. The controller and evaluator changed after the pilot, so we report the cohorts separately. Scripted demonstrations are excluded.

| Round | Request | Direct rubric | Handoff rubric | Seconds A / B | Calls A / B |
| --- | --- | --- | --- | ---: | ---: |
| 2 | Active | Pass | Uncertain | 23.7 / 70.4 | 1 / 5 |
| 2 | Count | Uncertain | Uncertain | 30.0 / 86.0 | 1 / 5 |
| 2 | Guide | Pass | Pass (blocked) | 13.3 / 61.8 | 1 / 7 |
| 2 | Title | Pass | Pass | 18.8 / 78.6 | 1 / 5 |
| 3 | Active | Pass | Pass | 27.2 / 91.5 | 1 / 5 |
| 3 | Count | Pass | Uncertain (blocked) | 26.0 / 185.6 | 1 / 7 |
| 3 | Guide | Pass | Pass (blocked) | 12.1 / 58.7 | 1 / 7 |
| 3 | Title | Pass | Pass | 18.0 / 74.9 | 1 / 5 |

“Blocked” describes the controller outcome, independently of the functional score. “Uncertain” means the frozen evaluator deferred judgment. The comparison includes time spent on blocked attempts.

| Measure | Direct (A) | Handoff (B) |
| --- | ---: | ---: |
| Summed elapsed seconds | 169.236 | 707.459 |
| Median elapsed seconds | 21.26 | 76.72 |
| Seconds inside invocations | 169.236 | 707.214 |
| Invocations | 8 | 46 |
| Input tokens | 1,179,891 | 3,912,786 |
| Cached input subset | 993,180 | 2,583,162 |
| Output tokens | 4,900 | 20,611 |
| Completed with an automated pass | 7 | 3 |

Only 0.245 seconds of Handoff's summed time fell outside role calls. The controller recorded 6 retries, 9 model builds and 17 checks. Internal build counts, direct retries and dollar costs are unknown. The shared 300-second deadline applied to all calls in each execution. Two lanes ran concurrently, with A/B order reversed for each task in the next round. Each run used the same starting tree, model, tools and implementation permissions as its match. The evaluator ran afterward. The revised runs used the same CLI and model as the pilot with fresh contexts and starting tree bf3c8ccb4842.

### What happened

- **Filters.** Both Handoff answers passed the functional rubric but exhausted retries. Reviewers required the name or mechanics of the ignored flag even though the answers described the visible behavior.
- **Count.** The rubric measures behavior on boolean inputs and uses shorter code as a proxy for clarity. A reviewer caught a loop that throws on sparse arrays. In separate checks both Handoff loops threw on a missing array slot, including one accepted by review. One direct rewrite counted a task with no done field as unfinished. Neither input occurs in the sample UI.
- **Rename.** All four renames passed. Five calls per Handoff run bought no measured improvement over the direct result.
- **Active.** In round two the plan assumed a Completed filter already existed. The implementation added that unrequested control. The evaluator deferred judgment on changed markup. A separate Chromium pass over all 16 results confirmed all four Active fixes removed and restored tasks correctly. Keyboard focus fell back to the body in every candidate. These checks did not change the frozen scores.

### What to do with this result

Use direct execution when a quick answer is all that is needed. If a review record is useful and the criteria are already settled, try the [short path](../AGENTS.md#short-path-for-routine-work). This option and revised role instructions landed after the comparison. Fixture tests show that a clean explanation can use two calls and a small refactor three with one reviewer. No live speedup is claimed.

If someone waits for the entire execution, the extra elapsed time averages 67.3 seconds per request. To break even on time alone at equal quality, review or rework would have to shrink by that much. Asynchronous work changes the tradeoff. Measure active attention and mistakes separately using the human protocol below.

## Original pilot · 8 live executions

In the original pilot Handoff used **2.60× the summed wall time** of direct execution. It stopped two requests before a usable change. Both Active fixes passed. We have no evidence yet about reviewer comprehension.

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

The pilot used revision 556eb08 for the benchmark and controller, CLI 0.174.0, model gpt-6.2-sol at medium effort and a shared 300-second deadline for calls within each execution. The report layout evolved during the pilot. All eight identical starting snapshots began bf3c8ccb4842. The frozen evaluator digest began 0d211971ef89. Revision `2b21366` added structured role output, tighter guide scoring, bounded empty-change recovery and model transition checks. Report new runs separately. No pilot score has been overwritten.

From the project root, set AGENT_CLI to an authenticated executable supporting the exec flags and event format in [agent.mjs](agent.mjs). Verify account, permissions and usage limits first. For example, run one pair with a fresh series name:

```sh
node benchmark/run.mjs "$AGENT_CLI" gpt-6.2-sol trial guide A
node benchmark/run.mjs "$AGENT_CLI" gpt-6.2-sol trial guide B
```

A is direct execution. B runs Handoff. Repeat with count, title and active. Alternate which arm goes first. Each command creates a new folder under .runs/trial and refuses reuse. Use new series names for independent replications. Keep model, effort, budget and tools identical. Both implementers have workspace write permission and may test naturally. Other roles have read-only access. Each invocation starts with fresh context. The operator selects task floors. The evaluator stays outside the candidate and out of prompts. Final assessment runs after timing. Inspect result.json and assessment.html for both groups, plus run.json, eval.json and review.html for Handoff.

[The evaluator](evaluate.mjs) checks six boolean data sets, list order, counts, the heading and event handlers using a small DOM substitute. The explanation must describe All and the current Active bug in an answer or README. A shorter count function is a proxy. Ambiguous results need a reader. This trusted fixture cannot establish behavior in every browser. Protect real source and logs separately.

## Human evaluation

[The study kit](../study/README.md) prepares sessions and scores answers following this protocol.

Randomize which format each reviewer sees first. Give each reviewer one version of each task and balance formats across reviewers. Hide the arm names. Ask for the intent, actual change, strongest evidence, missing check and a release decision. Record time to answer, accuracy against a prewritten key and confidence from 1 to 5. Count confident wrong answers separately. Compare matched tasks and collect reasons for disagreements before proposing policy changes.
