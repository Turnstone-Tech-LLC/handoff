# What did fewer calls buy?

We ran five small requests once on each path. Adaptive routing cut calls from 26 to 12 and summed elapsed time by 44% versus the previous workflow. It still took 53% longer than direct execution overall. One adaptive run exhausted its repair budget.

| Request | Direct seconds / calls | Previous seconds / calls | Adaptive seconds / calls |
| --- | ---: | ---: | ---: |
| Explain how the filters work. | 12.9 / 1 | 41.1 / 6 | 13.0 / 1 |
| Simplify how we count remaining tasks. | 24.6 / 1 | 79.6 / 5 | 78.8 / 5 |
| Rename Today to Studio tasks. | 18.1 / 1 | 58.1 / 5 | 23.6 / 2 |
| Completed tasks shouldn't show up under Active. | 25.8 / 1 | 58.5 / 5 | 27.2 / 2 |
| Cancelled bookings should free up seats. | 26.7 / 1 | 57.4 / 5 | 22.5 / 2 |

| Path | Elapsed seconds | Agent seconds | Input (cached subset) | Output | Rubric passes | Ready for human review |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Direct | 107.973 | 107.973 | 681,190 (557,352) | 3,117 | 5/5 | N/A |
| Previous | 294.804 | 294.687 | 1,778,120 (1,145,649) | 7,601 | 4/5 | 5/5 |
| Adaptive | 165.026 | 164.898 | 1,075,948 (786,081) | 4,559 | 5/5 | 4/5 |

The previous filter explanation was inconclusive under the wording heuristic. All three Active fixes retained an unresolved keyboard focus question. The rubric measures a limited set of behaviors. It cannot establish overall correctness or reviewer confidence.

## Where the time went

Almost all measured time was inside agent invocations, including startup and tool use. Skipping separate planning, challenge and evaluation calls on routine changes is a plausible source of savings. We held effort fixed, so these runs say nothing about the benefit of cheaper models or lower effort.

The adaptive count task alone consumed 48% of adaptive elapsed time. A reviewer found the proposed reducer harder to understand. The next attempt restored the original expression. The final attempt shortened the predicate and passed the boolean examples, but changed how missing values were counted. Review blocked it. A useful next experiment would allow an explicit, reviewed recommendation to leave clear code alone. First decide whether missing values are valid and add a case if they are. Keep the original scores. The [allowKeep option](../AGENTS.md#leaving-code-alone) now supports this. It has not been tried in a live comparison.

## Repeat the comparison

Follow the [setup and human evaluation protocol](README.md#reproduce). A is direct, B uses the original route, C uses adaptive routing. Use a fresh series name.

```sh
for id in guide count title active booking; do
  for group in A B C; do
    node benchmark/run.mjs "$AGENT_CLI" gpt-6.2-sol routes "$id" "$group"
  done
done
node src/cli.mjs trends .runs/routes/*-C/eval.json
```

For the historical B controller, use a separate copy of this release with its src directory replaced by src from revision 42c0b98. The command above uses the current compatibility path for B. C was measured during development before final reporting changes. The evaluator digest began 23b04263fe3b. Starting file hashes matched across arms for each request. The same launcher used medium effort and a shared 300-second call deadline per execution. Each role had fresh context. Requests and check floors were supplied externally. The evaluator ran separately after timing.

These 15 live executions are separate from the [earlier 24](README.md). Three lanes overlapped without randomized order. Durations are sums across tasks. One observation per cell cannot separate scheduling, cache and model variability. Internal builds, redundant work outside the controller, direct retries, human effort and dollar cost remain unknown. Measure reviewer accuracy, time and confidence before drawing conclusions about comprehension debt.
