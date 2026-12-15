# Handoff by Turnstone

**The tests passed. Where did keyboard focus go?**

A completed task was still visible in Active. The count was right. A one-line fix made the list right, too. But checking a task now removes the very checkbox that has focus.

That's the question I want at the top of a review. I can open the diff if I need it.

Handoff is a small, local workflow template. Agents propose a plan, make a change and argue about it. Code decides which checks run, which version was tested and when to stop. Each run leaves a review page and an evaluation for the next iteration. Nothing merges or ships.

## Try it

Node 22+ and Git. No install, account or model key. From the repository root:

```sh
npm test
npm run demo
open reports/active.review.html  # macOS, or open the file in any browser
```

Start with [the regression review](reports/active.review.html) (download and open locally), [its evaluation](reports/active.eval.json) and [the comparison](reports/comparison.json). Open example/todo/index.html for the buggy app. The demo prints a fresh run directory; open active/work/index.html under it to try the fix.

**What's real:** file changes, Git diffs, model-level checks on actual list logic, SHA-256 content IDs, counts, elapsed time and transitions. **What's scripted:** edits, agent notes, votes and qualitative assessments. No real human approval. The cards reconstruct check data; they are not screenshots.

### Four independent edits, same starting app

Direct means apply the same edit without orchestration and run the remaining-count check once. A build here means evaluating the tiny list module, not compiling a production app. The graph reuses that evaluated model across layers within a verification pass.

| Edit | Floor | Direct checks | Handoff checks | Handoff builds |
| --- | --- | ---: | ---: | ---: |
| Explain filters | none | 1 | 0 | 0 |
| Simplify count | test-only | 1 | 1 | 1 |
| Rename list | light | 1 | 2 | 1 |
| Fix Active | full | 1 | 4 | 2 |
| Total | | 4 | 7 | 4 |

The interesting result is a **negative control** outside the four edits. Leave the bug intact and change only the guide. The direct check passes. The full path reproduces the bug on the original, sees it again on the candidate and returns to build. The difference is the targeted assertion, not magic in the graph. Adding that assertion to the direct path would also catch it.

The light check only checks a nonempty title and list length, not the requested wording. The full check cannot establish keyboard behavior. The guide isn't fact-checked. These are useful limits to surface in an eval. This is a policy replay, not a speed, model-quality or productivity benchmark.

### Optional real screenshots

On a machine with Playwright available, install Chromium for Playwright. Run against only the included demo, replacing RUN_ROOT with the path printed above:

```sh
npm install --no-save --package-lock=false playwright
npx playwright install chromium
node example/capture.mjs RUN_ROOT/active
```

This checks the pinned inputs and visible checkbox counts, then embeds before/after Chromium captures in reports/active.browser.html. This supplemental report is outside the signed record.

## One controller

- Plan sets criteria and a proposed tier. The task sets a floor. Only a first plan at none skips skepticism. Three rejected plans block the run.
- A build is a proposed change. Verification takes the highest of plan, task, adapter floor and a non-Markdown minimum of test-only. None records the diff without running a check. Light adds smoke. Full is specifically regression mode: test + smoke on the candidate, then the same regression must fail on the base and pass on the candidate. Don't select full for an unrelated feature.
- Failed verification or lack of a strict review majority goes back to build, with at most three builds. A minority objection survives a majority. A reviewer must reject or explicitly override it. No override bypasses failed checks.
- An eval records fit, gap and next experiment before the human gate. Blocked runs still emit telemetry but have no qualitative assessment. Unknown token use stays null. Wall time includes waiting between CLI calls, not just computation. Use repeated gaps to propose a new check, not to let a run rewrite its own policy.

See [agent setup](AGENTS.md), [controller](src/controller.mjs) and [adapter](example/adapter.mjs).

## What a signature means

If version A passed and someone changes a file, version B does not inherit approval. The controller hashes relative paths and UTF-8 contents (not modes, empty directories, toolchains or dependencies), rechecks base and work at decision time, and binds the decision to the entire run record. The approval belongs to that snapshot, not a moving branch. Compare the hash again before any external release.

A separate reviewer controls an Ed25519 private key. On a trusted reviewer machine with OpenSSL 3, using a pending demo run as RUN, inspect the review and challenge before signing. Use a fresh protected directory outside the repository for KEYDIR. Never give the agent the private key.

```sh
# One-time key setup by reviewer, outside any agent-accessible environment:
openssl genpkey -algorithm ED25519 -out "$KEYDIR/reviewer.pem"
openssl pkey -in "$KEYDIR/reviewer.pem" -pubout -out "$KEYDIR/public.pem"
# Example rejection; use approve only for unanimous support, override for dissent.
reason='Verify keyboard focus first'
node src/cli.mjs challenge "$RUN" reject "$reason" > "$KEYDIR/request"
cat "$KEYDIR/request"
openssl pkeyutl -sign -rawin -inkey "$KEYDIR/reviewer.pem" -in "$KEYDIR/request" -out "$KEYDIR/signature"
REVIEW_PUBLIC_KEY="$KEYDIR/public.pem" node src/cli.mjs decide "$RUN" reject "$reason" "$KEYDIR/signature"
```

**Trust boundary:** A signature establishes key possession, not personhood. This is a trusted local prototype, not a sandbox, immutable log or CI enforcement service. Protect the controller, state, task, adapter and trusted public key separately from writers. A process with unrestricted filesystem access can rewrite state or substitute keys. Reviewer identities are labels, not authenticated independent agents. Only use trusted code: the adapter uses node:vm, which does not isolate untrusted code. Use small, curated UTF-8 folders without secrets, symlinks, Git metadata or dependencies. Reports include raw diffs. Never publish a real run without inspecting it.
