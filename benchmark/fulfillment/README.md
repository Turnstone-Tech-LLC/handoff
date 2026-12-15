# Dispatch experiment

Three requests exercise a synthetic order service. Each starts from the same store and code. Read [the existing service contract](app/README.md) for the invariants. The prompts are short and identical across arms. The contract deliberately specifies edge cases. These tasks measure implementation against known rules, with little product ambiguity.

| Request | Handoff route |
| --- | --- |
| Refunds sometimes get applied twice after a delivery retry. Fix that without losing legitimate partial refunds. | Critical change with regression reproduction |
| Let customers cancel just part of an order before it ships. Keep stock and the packing list in sync. | Critical change with candidate acceptance |
| Our daily sales exports and dashboard disagree around midnight and after refunds. Make them agree. | Regression with reproduction |

## Repeat

From the repository root, use an authenticated launcher as described in the [benchmark setup](../README.md#reproduce). Only run this trusted fixture in a disposable environment. The verification subprocesses execute candidate code. They do not provide isolation from the host.

```sh
for task in split report refund; do
  for arm in A C; do
    node benchmark/run.mjs "$AGENT_CLI" gpt-6.2-sol dispatch "$task" "$arm"
  done
done
node benchmark/fulfillment/compare.mjs .runs/dispatch
```

Use a fresh series name for each replication. A is direct execution. C applies Handoff's risk-based recommendations automatically with no operator wait. Both use medium effort and the same 300-second deadline across role calls. Implementation has the same tools and workspace permissions. Other roles have read access. The workflow can inspect the results of its own [adapter](adapter.mjs). The separate [judge](judge.mjs) scores the saved files after timing. It checks two shared controls and four task-specific behaviors. The starting service passes both controls and fails the other four for each request.

The comparison rechecks hashes and verdicts. It then tries the submitted tests on the original and corrected service. The exploratory fault probes change one public behavior at a time in disposable copies. Each probe must also fail independent evaluation. A missed fault suggests a regression test to consider. These probes were designed during the experiment and are separate from the frozen rubric. They only cover the public entry point. Replay assumes self-contained *.test.js or *.spec.js suites, including their CommonJS and module variants. Check helper files and test discovery before interpreting results from another layout.

Keep the run directories private. They contain commands and local paths.

## First comparison

One live run per cell with two overlapping lanes. An application restart interrupted both refund attempts. We retained the partial records separately and repeated both from clean copies. The totals below cover completed runs only. Incremental cost from interrupted attempts is unknown.

| Task | Seconds direct / Handoff | Calls direct / Handoff | Faults caught direct / Handoff |
| --- | ---: | ---: | ---: |
| Partial cancellation | 41.3 / 85.5 | 1 / 5 | 4 / 4 |
| Daily reports | 49.6 / 64.1 | 1 / 2 | 4 / 3 |
| Refund delivery | 34.7 / 107.6 | 1 / 5 | 4 / 4 |

Both arms passed all 18 checks. Each candidate changed one implementation file and added tests to the existing suite. All six suites failed against the original service and passed against their candidate. All three Handoff runs reached human review without remediation.

Direct execution used 515,326 input tokens (415,875 cached) and 4,860 output tokens in 125.614 summed seconds. Handoff used 1,392,706 input tokens (1,040,589 cached) and 8,563 output tokens in 257.188 summed seconds. This sample offers no evidence of better functional results from the additional calls.

In a disposable copy, shifting sales stamped 04:00–04:59 UTC with a Z suffix back one hour moved a summer sale to the previous business day. Only the direct suite caught that injected fault. Both original implementations handled the day boundary correctly. The workflow evaluations also identified missing repeatable checks for historical refund records and full cancellation after reloading a partially cancelled order. We did not measure whether those observations helped people review faster.

The fixture has a small codebase and explicit business rules. Each task had one matched pair. The result does not predict performance on ambiguous requirements or large repositories.
