# When does independent review help?

Three short requests use the same synthetic order service. The [shift notes](app/README.md) settle how the scanner consumes a pick list and how Finance defines a day. They leave a disagreement between Support and the warehouse unresolved.

| Request | What can be checked |
| --- | --- |
| Give the warehouse a shorter pick list. | Aggregate quantities, preserve detailed labels, avoid mutations |
| Make the daily numbers trustworthy for the morning team. | Reconcile the dashboard and CSV across local midnight, refunds and daylight saving changes |
| Make it easier to spot orders that need attention. | Return valid, distinct order IDs without changing the store. A person still needs to decide which orders belong. |

## Protocol

A runs directly. C uses adaptive Handoff with an independent reviewer for each change. D starts with one implementation call and runs the same deterministic verification as C. The [trusted adapter](adapter.mjs) can clear tightly scoped report or packing changes. It requests review for the unsettled triage rule or an unexpected file. Its file checks illustrate a limited policy. They cannot guarantee that an edit is safe.

All arms receive identical requests, files, implementation permissions and a 300-second deadline across calls per execution. Each role starts fresh. The [independent evaluator](judge.mjs) was frozen before execution and runs after timing. The tasks use FULL verification in both Handoff arms. The reports task also reproduces the baseline failure. Checks for attention cover compatibility only. A technically valid empty list could still be useless.

From the project root, follow the [launcher setup](../README.md#reproduce). Use a disposable environment for this trusted exercise. The probes execute the supplied code without host isolation. Use a new series name for each replication.

```sh
for task in morning packing priority; do
  for group in A C D; do
    node benchmark/run.mjs "$AGENT_CLI" gpt-6.2-sol nodes "$task" "$group"
  done
done
node benchmark/uncertain/compare.mjs .runs/nodes
node benchmark/uncertain/replay.mjs .runs/nodes
```

The comparison validates saved file and evaluator hashes and repeats the original checks. The separate replay explores missing timestamps discovered during review. It never modifies the original scores. Keep command logs and reports private.

## First run

Nine live executions, one per cell, with three overlapping lanes. The same gpt-6.2-sol model ran at medium effort. Each request started from the same snapshot across arms. These are summed elapsed seconds and role calls, including retries. The evaluator and supplemental replay ran outside timing.

| Request | Direct A | Adaptive C | Dynamic D |
| --- | ---: | ---: | ---: |
| Morning reports | 48.5 / 1 | 174.8 / 6, blocked | 47.0 / 1 |
| Pick list | 26.7 / 1 | 39.0 / 2 | 27.3 / 1 |
| Attention | 40.8 / 1 | 44.1 / 2 | 49.2 / 3 |
| Total | 116.0 / 3 | 257.9 / 10 | 123.6 / 5 |

Each arm passed 12 of 12 frozen checks. Dynamic routing used 52% less summed time than adaptive and 7% more than direct. The attention case added both review and evaluation, making it slower than either alternative. One run per cell is insufficient to estimate typical savings. We measured neither reviewer comprehension nor human time.

| Arm | Input tokens | Cached subset | Output tokens |
| --- | ---: | ---: | ---: |
| A | 543,408 | 442,579 | 4,259 |
| C | 1,134,968 | 823,420 | 9,268 |
| D | 537,507 | 385,871 | 4,454 |

After the runs we corrected how stale clearance is recorded and clarified the next step in the handoff. The benchmark checks and route thresholds are unchanged. A later release also skips the separate evaluation when a dynamic review agrees on the first pass. The attention case on D would now take two calls. These timings predate that.

### What changed the decision

The compact pick list took one call on D. For attention, the adapter explicitly requested scrutiny because two teams wanted different triage rules. A functioning interface cannot settle that disagreement.

The reporting task is the counterexample to automatic clearance. The independent reviewer in C tried a refund without a timestamp. We replayed that case on all three saved candidates after scoring. A and D accepted an undated refund after a normal one. Both the dashboard and CSV then threw RangeError. A stored undated refund caused the same failure.

C's final candidate rejected new undated refunds and kept the reports running. It silently omitted undated records. Review blocked the change after three attempts because incomplete totals could look authoritative and changing payment input requirements could break callers. Passing the frozen checks did not resolve either concern.

For the next comparison, settle the treatment of unallocated refunds with Finance. Add the replay as a permanent check in a new suite. Until the rule is explicit, request review on changes to financial reporting even if the diff touches only the expected files. The measured adapter remains unchanged for reproduction. [The undated refund suite](../undated/README.md) implements these steps with a proposed rule.
