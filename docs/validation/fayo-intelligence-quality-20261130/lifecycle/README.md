# Signal lifecycle, frozen research context and original evidence handoff

Repository: `solviq87-cpu/v6-stock-system`; source paths below are relative to its root.
Baseline: `15cbd5186c54ee3c84359bcba5c2d9d56d4d24bb`.
Branch: `work/fayo-intelligence-quality-20261130`.
No child-agent commit, stash, reset, deployment, configuration activation or external notification was performed. Root owns the final commit and full regression.

## Delivered behavior

1. `readStockResearchFollowups(root, { now })` validates the entire original immutable archive, then projects only intents enqueued and attempts completed by the cutoff. An earlier failed attempt remains visible before its later successful retry. Original IDs, hypotheses and hashes remain unchanged.
2. `readResearchWatchlist(root, { now })` applies the same registration/result cutoff. Pending session attempts become read-only `expired` entries at the frozen next-session open. Original signed `status: pending` and hashes stay intact; `lifecycle.status`, `expiredAt`, and a reason describe the current projection. `counts.expired` is separate. Root wired the monitor's existing `asOf` into this read.
3. Original screen events now retain a bounded `researchContext` on each row. Original scan order, zero scores, first rejection, stages and top drivers remain intact. Same-stock rationale must be known by the screen cutoff. Unknown, mismatched or later rationale is not borrowed.
4. Existing evolution lifecycle rows keep the original `digest([screenHash, symbol])`, previous-row link, state and raw status. Explicit original signal ID, source time, versions, validity and evidence context are additive. Outcome views carry the same signal ID, screen ID and row ID. Explicit expiry is a separate read-only lifecycle projection and validity count; no N-day deadline is guessed.
5. News revision tracking checks a stored rationale's source cutoff before treating a later saved screen as a post-revision association. Too-early/unknown contexts remain in `unresolvedCandidates` with the original signal ID. Original news versions/retractions remain visible. Associations remain `same-security-only`, `newsDependencyVerified: false`, and cannot notify.
6. Independent inspection exposed two projection gaps and fixed them: source retraction/conflict/simulation flags were being removed from frozen screen evidence, and oversized ISO fractional seconds escaped the per-context budget. Explicit negative declarations and source clocks now survive projection and make it partial; strict expiry parsing reuses `researchInstant`.
7. Cross-review of the evaluation path exposed lower-level evidence laundering: the actual decision builder dropped negative flags from stock and benchmark bars before scorecard consumption. The builder now rejects explicit invalidity or identity contradictions without silently shortening the window, preserves accepted original metadata, and leaves original source archives unchanged. The evaluation agent independently hardened legacy scorecard consumption. Both sides passed the independent counterexamples.

## Source files owned by this work

- `V6_BO/src/core/stock-research-followups.js`
- `V6_BO/src/core/stock-research-watchlist.js`
- `V6_BO/src/core/research-workspace-decision.js`
- `V6_BO/src/core/screening-research-context.js` (new)
- `V6_BO/src/core/evolution-workflow.js` (parent-approved compatibility projection)
- `V6_BO/src/core/event-candidate-tracking.js`

Tests:

- `V6_BO/tests/research-lifecycle-cutoff.test.js` (new)
- `V6_BO/tests/screening-research-context.test.js` (new)
- `V6_BO/tests/research-signal-identity.test.js` (new)
- `V6_BO/tests/research-decision-evidence-declarations.test.js` (new)
- `V6_BO/tests/event-candidate-tracking.test.js` (one added boundary test)

The original watch journal and durable persistence implementations were reused, not replaced. No account, trade, independent risk, queue or sender permissions were changed.

## Interface contract

`screen.rows[].researchContext`:

- `schemaVersion: 1`; `status: recorded | partial | unknown | omitted-capacity`; `reason`.
- `sourceAsOf`, `signalId`, `rationaleVersion`, `strategyVersion`, `strategyConfigHash` (only an original 64-character lowercase SHA256 value; absent/invalid stays null).
- Original explicit `expiresAt`, `validUntil`, `horizon`, `holdingPeriod`; unavailable values remain null. ISO deadlines use the existing strict research clock; no huge strings or impossible dates are accepted.
- `selection`, `market`, `sector`, `price`, `conditions: { satisfied, waiting, invalidation }`.
- `reviewPriority: { lane, order, missing, riskReasons, sourceStatus, rankingScope }`.
- `evidenceReferences`, original source/knowledge clocks and explicit source quality/withdrawal/conflict/simulation declarations.
- `evidenceIndependence`, `ruleCoverage`, `facts`, `risks`, `counterEvidence`, `limitations`.
- `truncation.fields`; research-only authority flags.

`recorded` means the bounded projection was saved intact; it does not authenticate the provider or certify an investment outcome. Missing fields remain null, and downstream priority eligibility must still check every original evidence/risk/expiry requirement.

Per-context target is 6 KiB, and added context is bounded to 768 KiB with space reserved under the existing 2 MiB event ceiling. All original screening rows are retained. Compact capacity fallbacks preserve ordinary explicit signal IDs and source/validity metadata; `researchContextCoverage` reports `recorded`, `partial`, `unknown`, `omitted`, `identityOmitted`, input scope and budget. An omitted context must not be promoted from its score.

Lifecycle additions are read projections only. `lifecycle.originalState` and `originalStatus` distinguish original judgment from current validity. `validity` reports expired, inside the explicit window, and unknown separately from the original state totals.

## Existing task linkage, verified in repository documentation

- F14.2: original source event revisions/retractions, frozen same-security screen associations, module 67 detail/export. Verified in `docs/validation/fayo-r-final-20261128/BATCH21.md`.
- F14.3: original push-attempt to durable queue, optional monitoring and daily followup. This work improves its historical and expiry read projections; activation and real end-to-end message delivery remain separate.
- F14.6: original selected run/security and outcome identity. This work retains original signal identity in lifecycle/outcome views; evaluation semantics are delivered by the evaluation agent.
- F13.6's original scanner/updateLifecycle remains an adjacent existing capability; this work does not claim that complete new-mainline/event discovery has been implemented.

No whole original numbered task is certified complete solely from these local component checks.

## Evidence and two-round checks

`before.zip` and `after.zip` contain unmodified original Node test output. `evidence-manifest.json` records the byte length and SHA256 of each archive and each enclosed log, together with the observed test totals. Both archives were reopened, checked for ZIP integrity, and verified byte-for-byte against this manifest. Historical stack traces may retain the original execution directory; they are evidence, not executable path defaults. No external dependency code is included.

The paths below refer to entries inside these archives. Counts describe separate checks at their actual phase; do not add overlapping suites together or interpret their number as strategy-performance evidence.

Round 1 reproduced and repaired historical cutoff/expiry behavior:

- `before.zip / cutoff-before.tap`: 6 tests, 2 pass / 4 fail before repair.
- `after.zip / cutoff-after.tap`: 45/45, new cutoff checks plus original followup/watchlist/closed-loop tests.

Round 2 retained original candidate/evidence context and verified actual consumers:

- `before.zip / context-before.tap`: 0/5 before the projection existed.
- `before.zip / identity-before.tap`: 0/3 before original signal/expiry compatibility projection.
- `before.zip / event-cutoff-before.tap`: original 4 tests pass, new post-revision source-cutoff test fails.
- `before.zip / intermediate/context-module-not-yet-created.tap`: 11/13 during the intermediate parallel edit when the new helper had not yet been created. This failure is retained explicitly and was superseded by the completed-module checks below.
- `after.zip / final-boundaries.tap`: 27/27 including strict expiry and original workflow worker/diagnostic consumers.
- `after.zip / cross-review-fix.tap`: 15/15, source declaration and strict deadline regression.
- `after.zip / declaration-fix.tap`: 35/35 including real builder, original decision/workspace, archive restart, bounded screen and original closed-loop consumers.
- `after.zip / final-specialty-after-cross-review.tap`: 126/126 after independent review repairs, before the later strategy-package hash addition.
- `after.zip / strategy-metadata-after.tap`: 10/10 after that addition, actual original scanner → rationale → frozen screen strategy package metadata chain plus screen-context checks. Parent-approved late addition only preserves the upstream package hash; it does not invent a horizon, signal or permission. The complete final frozen-branch gate belongs to the parent handoff.

Independent cross-review evidence:

- `before.zip / cross-review/fair-evaluation-before.tap` and `fair-evaluation-expanded-before.tap`: the evaluation agent's independent screen/source/expiry counterexamples, including preserved failures. After repairs, `after.zip / cross-review/fair-evaluation-after.tap` passed 103/103 across the independent checks and related consumers; my separate replay is `after.zip / independent-counterexamples-after.tap`, 5/5.
- `before.zip / cross-review/lifecycle-evaluation-before.tap`: my independent review of evaluation protocol/analytics consumption plus the actual source-to-builder boundary; three failures, including 10 admitted invalid benchmark cases, 8 admitted invalid legacy price cases and 9 builder declaration-loss cases.
- `after.zip / cross-review/lifecycle-evaluation-after.tap`: 3/3, all invalid-admission arrays empty.
- `after.zip / cross-review/lifecycle-evaluation-regression.tap`: 38/38 existing/new protocol, scorecard causality and selected-run metrics tests, independently rerun.

The portable regression cases are retained in the repository test files listed above, together with the evaluation agent's `research-scorecard-evaluation-causality.test.js`. The scratch-only cross-review drivers are not copied into this package. To replay the direct lifecycle regressions from the repository root:

```sh
node --test --test-reporter=tap \
  V6_BO/tests/research-lifecycle-cutoff.test.js \
  V6_BO/tests/screening-research-context.test.js \
  V6_BO/tests/research-signal-identity.test.js \
  V6_BO/tests/research-decision-evidence-declarations.test.js \
  V6_BO/tests/event-candidate-tracking.test.js
```

`git diff --check` passed after the final source changes. No test was deleted or relaxed.

## Scope and limitations

All new reproductions are explicit synthetic fixtures. Existing closed-loop tests exercise actual observeStock, queued monitor, evidence bundle, archive restart, saveScreen, workspace/export and lifecycle consumer code with isolated dependencies; they do not authenticate a live market provider or a production sender.

This comparison proves removal of specified temporal, identity, projection and capacity errors under fixed inputs. It provides no new win rate, investment value or profitability claim. Natural 1/5/20/60-session outcome accumulation, real data quality/permissions, live message identity/correction delivery and post-merge production checks remain unverified here. Existing pending/missing/unknown/unparticipable samples remain present and were not converted into mature or zero-return outcomes.

Root should run the complete repository gates, record the combined commit, retain the other team's interface boundary, and hand the branch to the integration owner. UI redesign remains deferred.

## Additional read-only push interoperability task

Parent requested a separate combination check without notification-source edits or dependency-worktree writes. `../push-interop/README.md`, `verify.cjs`, `verification.tap`, and `results.json` contain 20/20 real-module checks using this branch's renderer, rule commit `8a54454bb86aa60c4bcf77c4a4dca9ca9ceb30fb`, and the existing research producer guard from assistant workspace HEAD `3eb96d9a3e055deaf7b224cd3afa825f64fb1aab`. The assistant preferences dependency has explicitly recorded uncommitted bytes; this is not certified as a single committed integrated build. Only isolated fixture records resolve; no production approval, message identity, queue, network or transport was invoked. The new daily conclusion is still not connected to production notification call sites.
