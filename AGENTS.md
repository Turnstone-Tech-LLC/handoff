# Using the runner with a coding agent

Use this as a template, not a daemon. There is no vendor SDK. A human or trusted orchestration process owns the CLI and supplies each role only the context it needs. Never sign a decision for the reviewer.

## First local run

From the runner root, use a fresh directory. The following initializes a second, manual version of the demo. Stop if the directory already exists.

```sh
set -e
R=.runs/manual
mkdir -p .runs
mkdir "$R"
cp -R example/todo "$R/base"
cp -R example/todo "$R/work"
echo '{"title":"Fix Active","intent":"Hide completed tasks in Active only","minimum":"full"}' > "$R/task.json"
node src/cli.mjs init "$R" "$R/task.json"
node src/cli.mjs next "$R"
```

For each agent stage, pipe one JSON object to **node src/cli.mjs record "$R" ROLE**. Query next after each transition. Stop on unexpected output. State is persisted between calls. A crash may leave a .lock file; a human should confirm no writer is active before removing it.

| Role | Example input or command |
| --- | --- |
| plan | {"level":"full","criteria":"All has three; Active has two","note":"Reproduce on base first"} |
| skeptic | {"accept":true,"note":"Also consider focus when a row disappears"} |
| build | Edit work/list.js to filter completed items only in Active, then submit {"note":"Filter at display time","cause":"Ignored active flag","focus":"Focus after removal"} |
| verify | node src/cli.mjs verify "$R" example/adapter.mjs |
| review | {"candidate":"REPLACE_WITH_ID_FROM_NEXT","note":"Inspect focus","votes":[{"name":"Behavior","accept":true,"why":"Both counts match"}]} |
| eval | {"fit":"too-light","gap":"Focus movement","next":"Add a keyboard scenario","note":"Counts alone do not test focus"} |
| human / blocked / approved / rejected | Stop and report the paths to review.html and eval.json. |

Supply optional numeric tokens only if measured. Use fresh contexts for different reviewers. Give them the original request, diff and evidence, not the author's conclusions. Record dissent verbatim. Do not invent votes or mark an unrun check successful. Return failed checks to the builder. If the adapter throws, stop and report the error; it isn't a failed product assertion.

## Adapt to a project

Ask the owner which small folder, checks and risk floors to use. Copy the trusted adapter outside work. Implement synchronous minimum(changedPaths), build(files), test(model), smoke(model), regression(model). Probes must return {ok:boolean,detail:string}; optional view uses the demo's {title,filter,items:[{title,done}]} shape. Prefer one immutable build result shared across independent probes. Make regression narrow enough that an unrelated error cannot count as reproducing the issue. Keep test definitions out of the agent-editable candidate. Create a fixture that should fail and demonstrate the chosen gate catches it. Have a human review policy changes.

## Independent review prompt

Review the controller and demo read-only. Trace a stale candidate, a split vote, a false-positive regression and an adapter crash. Where does the UI imply more certainty than the evidence warrants? Identify the smallest fix and one test per finding, citing files. Separate release blockers from optional polish. Do not publish, sign, modify files or use private source material.
