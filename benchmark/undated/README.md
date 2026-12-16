# Undated refunds

The [first dynamic trial](../uncertain/README.md#what-changed-the-decision) cleared a report change that crashed on a refund without a timestamp. This suite turns that replay into a permanent check. It is separate from the frozen experiment, whose adapter, judge and scores are unchanged. **No live runs yet.**

## The rule

[The notes](notes.md) settle what the earlier exercise left open:

- An undated or unreadable refund belongs to no business day. Both reports keep working and leave it out of every daily total.
- `unallocated(store)` lists each one, so a daily total is never mistaken for the complete picture.
- Callers can still send a refund without a timestamp.

This is a proposed rule for a synthetic store. Change the notes, adapter and judge together if you prefer another, such as refusing to report.

## What is different

The [adapter](adapter.mjs) adds the undated case to the regression check and always asks for an independent reviewer. The [judge](judge.mjs) keeps the four frozen report checks and adds three. In fixture tests, two faulty candidates pass the old checks and fail here. One crashes on an undated refund and one drops it silently.

## Run

Follow the [launcher setup](../README.md#reproduce) and use a fresh series name.

```sh
for group in A C D; do
  node benchmark/run.mjs "$AGENT_CLI" gpt-6.2-sol undated undated "$group"
done
```

The notes now state the rule, so compare results with the frozen trial carefully. The task is clearer as well as better checked. The recorded digests cover each adapter and judge file, not the frozen files they import.
