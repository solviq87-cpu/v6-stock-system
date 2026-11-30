# Shared Feishu transport scheduling — 2026-11-30

Source baseline: `d86d0c091960d4dcdcd569e5b60ad85913833a94`.

Changed only the delegated transport files:

- `V6_BO/feishuq.js`
- `V6_BO/src/server/feishu-security-queue.js`
- `V6_BO/src/server/feishu-transport-scheduler.js` (new)
- `V6_BO/tests/feishu-transport-scheduler.test.js` (new)

## Defects and behavior

The baseline ordinary and OTP queues each enforced their own 1200 ms interval.
An isolated shared-bot counterexample started both requests at the exact same
time (0 ms gap). See `baseline-overlap.log` (intentional assertion failure).

The scheduler is shared by bot ID and grants request-start slots, independently
of transport receipt completion. P0 takes the next safe slot ahead of ordinary
waiting work without bypassing the shared interval. Different bots keep
independent capacity. The scheduler does not log or expose keys, credentials,
message bodies, or OTP text; idle bot state is removed after the interval.

`createQueue` now accepts optional `scheduleAttempt(text, {priority, run, reject})`.
The existing `beforeSend` authorization/evidence review and receipt watchdog run
only inside the permitted `run()`. Rejected, repeated or late permits cannot
start a settled attempt. Existing queues without this option preserve their
behavior. `createFeishuSecurityQueue` accepts `transportScheduler`, capturing the
job's existing private destination identity and retaining the expiry/current
challenge/role epoch/channel revision checks.

Two additional counterexamples were run before their fixes (`pre-hardening.tap`,
19 passed / 2 failed): synchronous review/signing work could shorten the actual
request-start interval; a transport throwing an ordinary error after starting
I/O reported an unqualified error to its callback. The scheduler now conservatively
starts its next interval after the synchronous dispatch callback returns; the
queue callback reports a fixed `送达结果未知：发送请求异常`, retaining upstream dedup
holds and avoiding private exception text. Unknown outcomes are not retried.

## Integration API for server owner

```js
const {createFeishuTransportScheduler}=require('./src/server/feishu-transport-scheduler');
const shared=createFeishuTransportScheduler({minGap:1200});

// Ordinary queue option: key must identify the captured destination whose
// identity/authority is rechecked by beforeSend/run immediately before I/O.
scheduleAttempt: (job, attempt) => shared.schedule({key:job.id,...attempt})

// Security factory: send must be the raw (already admitted) transport.
createFeishuSecurityQueue({channel,authority,send:rawProbe,transportScheduler:shared});

// Direct probes use the same shared object once, not a second throttle inside
// already admitted queue sends. Direct callers retain their own final review.
shared.schedule({key:id,priority:'P2',run:beginCheckedRawProbe,
  reject:(reason,outcome)=>settleKnownBlockedOrUnknown(reason,outcome)});
```

`run` must start its raw attempt synchronously (returning its receipt Promise is
fine); asynchronous preprocessing belongs before scheduling or must be reviewed
again inside the scheduled callback. The scheduler intentionally does not await
a receipt Promise. A blocked pre-send review may conservatively consume a slot.

## Actual validation

- `node --test --test-reporter=tap V6_BO/tests/feishu-transport-scheduler.test.js V6_BO/tests/assistant-priority-queue.test.js V6_BO/tests/assistant-security-queue.test.js V6_BO/tests/runtime-trace.test.js`: **58/58**, zero failure/cancel/skip (`related.tap`). New scheduler suite: 21 cases, included in 58.
- `node V6_BO/_test_feishu_queue.js`: **23 checks passed**, zero failed (`legacy-queue.log`). Separate legacy script; do not add to native suite counts without explaining the distinction.
- `node --check` on the four delegated JS files: passed.
- `git diff --check`: passed on the working tree at validation time.

Coverage includes shared vs independent bots, P0/FIFO, expiry boundary, revocation
and channel replacement during the wait, watchdog timing, full queues, reentrant
and throwing callbacks, unknown/late receipts, definite 429 retry re-review,
idle state cleanup, clock/timer faults, synchronous work and private error text.

All transports are isolated deterministic fixtures. No external network request,
production configuration, user notification, deployment, CI change or Git commit
was made by this subtask. `server.js` wiring belongs to the parent agent; complete
server integration/full regression is separate from these module checks.
