# Actual server transport wiring and fixture update — 2026-11-30

## Final result

Eight related native test files: **111/111 passed**, no failure, cancellation or
skip (`server-final.tap`). This contains the original six-file group (83 tests),
the actual-server wiring suite (13 tests), and the directly affected decision
evidence server contract (15 tests). Do not add the component counts again.

Original legacy scripts independently passed against the final server source:

- `_test_feishu_channel.js`: 46/46 (`legacy-final-channel.log`).
- `_test_priv_no_leak.js`: 22/22 (`legacy-final-private.log`).
- `_test_feishu_queue.js`: 23/23 (`legacy-final-queue.log`).

## Actual server coverage

`V6_BO/tests/feishu-server-transport.test.js` extracts the current server
composition and executes the original `feishuq` queues, shared scheduler,
security queue, signing code and receipt parser with one deterministic clock.
Only HTTPS I/O and persisted authority values are fixtures. Unexpected module
or network requests fail rather than reaching a real service.

The ordinary private lane, OTP lane and direct probe share exactly one scheduler.
The three private-bot requests start at 0, 1200 and 2400 ms. The first ordinary
network request remains unanswered while the OTP succeeds at its next safe
slot. There are no second acquisitions/double throttle. The public bot uses a
different configured identity and retains independent capacity; two public
requests still keep their 1200 ms interval.

The actual checks cover queued channel replacement, signing key and revision
change, replica state, authority epoch, persisted store failure/revision,
challenge revocation and exact OTP expiry. Direct probes accept only synchronous
`true` from a final request guard, reject Promise/object/exception/false values,
and review authority again after the guard. A guard changing the public channel
cannot redirect an old queued message. Unchanged guarded probes still reach the
raw HMAC implementation and return the actual receipt classification.

## Concrete defects found and closed by the parent server patch

- Raw `feishuProbeSend` caught an exception after `req.end` had begun, returning
  unqualified `发送失败` plus private exception text. The final server returns a
  fixed unknown outcome, retaining the upstream uncertain-send contract.
- Public pending sends lacked a final primary check. A role downgrade allowed
  a queued second request to start.
- Both ordinary public and private lanes lacked captured authority generation.
  Primary → replica → primary could resurrect a queued old-generation send.

Initial actual-server results were 9/11; the independent public/private ABA
counterexamples were both failing (0/2). All thirteen final cases pass. Original
failure logs are preserved as `server-wiring-first.tap`,
`server-wiring-aba-before.tap`, and `server-wiring-aba-independent-before.tap`.
The parent changed `server.js`; this subtask changed only tests after reporting
these defects.

## Existing fixture updates

Preserved all original behavioral assertions. Installed the current raw sender,
actual authority function and its store/epoch dependencies; retained the raw
signing test and also ran it through the scheduled wrapper. Updated the exact
private raw-sender source anchors and asserted the captured private bot key.
The original recommendation/news fixtures continue to isolate platform capacity
while retaining their controlled queue/evidence boundary; actual timing is
validated by the independent server suite. The original reference-integration
queue test now runs the real shared scheduler using its deterministic clock.

The first six-file run was 62/83 because the old VM fixtures omitted current
dependencies. After fixture repair it was 83/83. Adding the final ordinary
authority checks exposed omitted `feishuProbeAuthority` in existing fixtures;
only the dependencies were added. A targeted dependency scan found the same
actual function in `decision-evidence-server-contract.test.js`; its three
failures were reproduced before adding the real authority function and the
fixture store. No protection assertion was weakened.

Changed test files in this second phase:

- `V6_BO/tests/feishu-server-transport.test.js` (new)
- `V6_BO/tests/feishu-signing-runtime.test.js`
- `V6_BO/tests/feishu-dual-channel-integration.test.js`
- `V6_BO/tests/recommendation-delivery.test.js`
- `V6_BO/tests/news-final-recommendation-gate.test.js`
- `V6_BO/tests/reference-integration-quality.test.js`
- `V6_BO/tests/otp-delivery-behavior.test.js`
- `V6_BO/tests/decision-evidence-server-contract.test.js`
- `V6_BO/_test_feishu_channel.js`
- `V6_BO/_test_priv_no_leak.js`

No real gateway, production account, physical device receipt, deployment or Git
commit was performed by these tests. Full regression and coordinated delivery
remain the parent task. Source/test and log hashes are in
`server-verification.json`.
