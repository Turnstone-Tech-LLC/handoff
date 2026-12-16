# Does the review help the person deciding?

The benchmarks measure agents. This study measures people. Each reviewer sees the same finished changes as either a plain summary with a diff or the full Handoff review. We compare time, correct decisions and confident mistakes. **No results yet.**

## Prepare

1. Finish unsigned Handoff runs for at least two changes. Include some that should be held. Use an even number of tasks so each reviewer sees both formats equally.
2. Write the key before anyone reviews. `decision` is `proceed` or `hold`. `issue` is the point a careful reviewer should notice. Paths are relative to this file.

```json
{
  "reviewers": 4,
  "tasks": [
    { "id": "active", "run": "active", "decision": "hold", "issue": "Keyboard focus is lost when the task disappears." },
    { "id": "title", "run": "title", "decision": "proceed", "issue": "Only the label changes." }
  ]
}
```

3. Create the sessions, then send each person one HTML file. It works offline and asks for no name.

```sh
node study/study.mjs prepare .runs/STUDY/study.json .runs/study-1
```

Sessions contain the raw diffs. Keep `private-key.json` and the source runs to yourself.

## Run

Ask people who have not seen the changes or worked on Handoff. Everyone gets an even start: each task appears in both formats, and half the reviewers start with each format. Don't tell them what is being compared. The formats look different, so this is not a blind test.

## Score

```sh
node study/study.mjs score .runs/study-1 r1.json r2.json r3.json r4.json
```

`summary` compares decisions with the key. A confident mistake is a wrong decision at confidence 4 or 5. `grading` lists the written answers without naming the format. Mark whether each one found the issue before reading the summary.

Scoring accepts a partial set and reports how many reviewers are missing. Balance only holds when both people in a pair finish (r1 with r2, r3 with r4). Small samples can show where the report confuses people. They cannot establish a general speedup.
