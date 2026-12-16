# Running Handoff

Use a small, trusted UTF-8 folder. Keep dependencies, credentials, Git metadata, the controller, checks and run records outside the editable tree. Start with the owner's request. Agree on a floor, the reviewer roster and any required reproduction before dispatch. Never sign a decision on someone else's behalf.

## Choose a route

Set both `mode` and `kind` to use effort recommendations. The operator classifies the request. The controller does not infer sensitivity from prose. The plan in `review.html` estimates a clean first pass. To inspect a regression recommendation without running any agents:

```sh
set -e
mkdir -p .runs
R=$(mktemp -d .runs/guided-XXXXXX)
cp -R example/todo "$R/base"
cp -R example/todo "$R/work"
echo '{"title":"Fix Active","intent":"Completed tasks should disappear from Active.","minimum":"full","mode":"guided","kind":"regression","regression":true}' > "$R/task.json"
node src/cli.mjs init "$R" "$R/task.json" example/adapter.mjs
node src/cli.mjs next "$R"
```

While the stage is intake, record an operator choice with a reason. For example:

```sh
echo '{"action":"adjust","skeptic":true,"reason":"Check keyboard behavior before editing."}' | node src/cli.mjs choose "$R"
node src/cli.mjs next "$R"
```

- `accept` uses the recommendation. `discuss` records a question and leaves the run paused. `stop` closes it as blocked. Only `adjust` accepts changes to `effort`, `level`, `skeptic` or `review`. Mandatory floors, required reviews and protected panels remain in force.
- `guided` pauses every time. `adaptive` pauses on `architecture` and `critical` tasks. `autonomous` selects the policy recommendation even for those tasks and retains their checks. Records distinguish policy choices from operator input. A trusted operator controls the CLI. A choice is neither authenticated identity nor approval.
- Use `explain` with `allowAnswer:true` and `minimum:"none"` for an answer. An edit restores review. Use `refactor` with `allowKeep:true` to let the implementer [recommend leaving clear code alone](#leaving-code-alone). Other kinds are `feature` (LIGHT by default), `refactor`, `visual`, `regression` (requires `regression:true`), `architecture` and `critical`. A FULL regression requires exact reproduction. Set `regression:true` alongside a critical kind for a high-risk bug. Higher adapter floors trigger skepticism before probes.
- An optional `models` object maps low, medium and high effort to installed model names. The example launcher uses the selected name or AGENT_MODEL. A custom launcher receives `invoke(context, workDirectory, measure, selection)`. Use `measure({model, effort, input, output, cached})` for provider usage, including failed calls when available. Omit unknown values. The driver times each call. A model name records what was requested, not proof of provider execution.

### Dynamic review

Set `mode` to `dynamic` for conditional review. For example, use `{"mode":"dynamic","kind":"feature","minimum":"full"}` alongside the title and intent. For critical or architectural work, an operator must choose a route before planning. A pinned key or explicit reviewer list always preserves review.

The trusted adapter may implement a synchronous `reviewReason(changedPaths, task, candidateFiles)`. Return exactly `null` to clear a first-pass edit for unsigned handoff, or a nonempty reason to dispatch a reviewer. The adapter is part of the trust boundary. Keep its checks and routing rules outside the editable tree. Consider changes to tests, shared interfaces, unresolved product choices and the limits of your checks. A path allowlist alone cannot establish correctness. For example, [always request review for financial reporting](benchmark/undated/adapter.mjs).

Missing hooks require review. Invalid responses and exceptions block execution. A failed check returns to implementation within the attempt limit. Review remains mandatory after rework or a higher verification tier. An edit to an answer-only request also restores review. A unanimous first-pass review at the selected tier goes straight to the human handoff, as it does in adaptive mode. Dissent, rework and escalation keep a separate evaluation. See `verification[].reviewReason` and `verification[].route` in eval.json for successful dynamic edit decisions. Skipped independent assessment stays unknown. The controller cannot decide an unresolved product rule for you.

### Leaving code alone

Set `allowKeep:true` on a `refactor` when the existing code may already be the best answer. The implementer can leave every file unchanged and return `keep:true` with the reason as its note. No checks run because nothing changed. An independent reviewer always assesses the recommendation, including in dynamic mode. A rejected recommendation needs an edit or a new argument. An empty submission without `keep` still fails, and so does `keep` alongside an edit.

### Review recurring costs

Use `node src/cli.mjs trends run1/eval.json run2/eval.json` on distinct finished runs. Each signal counts once per run. Legacy evaluations without efficiency records are counted separately. Unknown usage stays unknown. An objection may prevent a defect. Time outside implementation is an investigation prompt, not evidence of waste.

Compare recommended and selected effort, actual calls, checks, retries, dissent and outcomes. For an adjustment, read the recorded reason and compare similar tasks before inferring any benefit. Add a missing regression case to a future suite. Test a policy revision separately and have an owner review it before adoption. The command reads evaluations only.

## A manual run

From the project root, in a fresh shell, run the following once. The example uses the supplied To-Do app. Set REVIEW_PUBLIC_KEY to a trusted Ed25519 public key **before init** only for signed mode.

```sh
set -e
mkdir -p .runs
R=$(mktemp -d .runs/manual-XXXXXX)
cp -R example/todo "$R/base"
cp -R example/todo "$R/work"
echo '{"title":"Fix Active","intent":"Completed tasks should disappear from Active.","minimum":"full","regression":true,"reviewers":["Behavior"]}' > "$R/task.json"
node src/cli.mjs init "$R" "$R/task.json" example/adapter.mjs
node src/cli.mjs next "$R"
```

A trusted operator owns the CLI. Follow the returned stage. For agent stages pipe a JSON object into `node src/cli.mjs record "$R" ROLE`. Query next after each step. For recommendations, use the choose command above at intake. Supply a fresh context per role. Use one response per reviewer and preserve every objection.

| Stage | Operator action |
| --- | --- |
| plan | Collect note, criteria and level. Levels are none, test-only, light and full. |
| skeptic | Collect note and boolean accept. Check scope and criteria. If actual risk rose, inspect the proposed diff as well. |
| build | Let the implementer change only work/. Collect note, cause and focus, plus boolean keep when allowKeep is set. Give it the latest failed checks or objections on retry. |
| verify | Run `node src/cli.mjs verify "$R" example/adapter.mjs`. |
| review | Give each reviewer the original request, criteria, evidence and diff or answer. Submit note, exact candidate from next, latest.attempt as attempt for an answer or keep recommendation, and votes, each with name, boolean accept and why. |
| eval | Collect note, fit (appropriate, too-light, too-heavy or unknown), gap and next. Identify wasted work, uncertainty and a future test. |
| human | Stop. Give the reviewer review.html and eval.json. |
| blocked, rejected, approved | Stop. Keep the record. Start fresh after correcting a blocked run. |

Optional tokens must be measured. A first plan with an effective tier of none skips skepticism. Rejected plans and change attempts each have a limit of three. A strict majority advances to evaluation. Signed acceptance with dissent requires an explicit override.

## Automated dispatch

After any pending choice, run `node src/cli.mjs drive "$R" example/adapter.mjs /path/to/transport.mjs`. Export `invoke(context, workDirectory)` from a trusted local module. It returns one flat object or a promise. The context includes request, role, name, format and stage-specific inputs. A reviewer returns only accept and why. Handoff binds the response to the pending candidate and reviewer slot. [The launcher](example/launch.mjs) wraps [a transport factory](benchmark/agent.mjs). For a compatible authenticated CLI set AGENT_CLI and AGENT_MODEL, then use example/launch.mjs as the last argument. Check permissions and usage limits before running it. See [driver tests](test/drive.test.mjs) for a local fixture.

Launch a fresh process per call. Put time and permission limits in your transport. Allow writes only at build. Do not grant access to sibling state, reviewer keys, operator commands or unrelated files. Tools and filesystem permissions depend on your host. A local read-only flag alone does not enforce confidentiality. For stronger boundaries use isolated copies or containers. Names identify slots, not authenticated individuals.

## Adapt the checks

Replace the single-file adapter with synchronous functions. Handoff pins that file's digest at intake. Pin imported dependencies and the runtime separately. Keep policy and probes under operator control.

- minimum(changedPaths) returns a floor. Non-Markdown changes require at least test-only. A raised tier goes back to skepticism before probes.
- build(files) returns a cloneable tree of plain data. One frozen result per content ID feeds the probes within a verification pass. Use existing project commands and capture their results. Keep outputs outside work/.
- test(model, task), smoke(model, task) and acceptance(model, task) return {ok, detail}. regression(model, task) must return {ok:false, reproduced:true, detail} for the precise original symptom and {ok:true, detail} for the corrected candidate. A crash is never evidence of reproduction.
- Use allowAnswer with minimum none for a response without a file change. Set regression true only for a known bug. Set reviewers explicitly for repeatable panels. Test the policy against a deliberately incorrect candidate.

## Recovery and optional signatures

Use `node src/cli.mjs refresh "$R"` to regenerate projections from run.json. A crash can leave .lock. Confirm the writer stopped before removing it. Never edit a failed record to make it pass. Start a new run for changed inputs or policy.

A reviewer keeps the private key outside the workspace. With OpenSSL 3, generate an Ed25519 key in a private directory and distribute only its public half. Set REVIEW_PUBLIC_KEY at intake and decision time. On the trusted reviewer machine, inspect the diff, evidence and challenge before signing. For example, to reject a pending signed-mode run:

```sh
reason='Check keyboard focus first'
node src/cli.mjs challenge "$R" reject "$reason" > "$KEYDIR/request"
cat "$KEYDIR/request"
openssl pkeyutl -sign -rawin -inkey "$KEYDIR/reviewer.pem" -in "$KEYDIR/request" -out "$KEYDIR/signature"
node src/cli.mjs decide "$R" reject "$reason" "$KEYDIR/signature"
```

Signatures bind key possession, run record, candidate, action and reason. Trust the operator and protect state separately. Compare content again before release. Snapshot IDs omit permissions, empty directories, runtime and dependencies. The report includes raw diffs and role responses. Keep real runs private.

## Short path for routine work

When the operator already knows the acceptance criteria, include `presetCriteria` at intake. For example:

```json
{
  "title": "Explain the filters",
  "intent": "Explain how the filters work.",
  "minimum": "none",
  "allowAnswer": true,
  "presetCriteria": "Explain the current behavior of All and Active, including the known defect.",
  "reviewers": ["Behavior"]
}
```

This records an intake plan without a planner call. NONE goes straight to implementation. TEST-ONLY still asks a skeptic. A unanimous first attempt at the original tier gets a controller-generated evaluation with fit marked unknown. The independent review and human handoff remain. Replanning, escalation, dissent or retries retain separate evaluation. LIGHT, FULL and regression tasks cannot use this preset. Choose the normal path when the scope is uncertain.
