# A11 / B11 continuation notes — 2026-12-07

Baseline: dev 1cbcb3bdf414601af8b6e24062bdbd34b3b5a5ac. Shared worktree work/fayo-141-evidence-continuation-20261207. No checkout, commit, push, config registration, global ledger, deployment, restart or message writes performed by this agent.

## A11 result and closeout recommendation

Recommend candidate completion of the ORIGINAL LOCAL REFERENCE MECHANISM after independent review, exact-head original CI and normal merge. Existing nofx stays reference-only and uninstalled. This is not nofx enablement, external order/broker/wallet execution or production acceptance.

Original record requires manual approval, original order state/failure reconciliation and independent stop/recovery. Verified actual original account service, loss latch under original account lock, CAS approval release, HTTP editor/viewer/anonymous permissions, original partial fills/recovery, and existing B15 real worker pause/drain/durable-failure/restart-authorized-recovery tests. Stop closes new exposure/admission; it does not forcibly kill an already-admitted writing process or disable risk reservation.

Found and reproduced: version-1 defensive history may contain 1000 valid events ending open. A new manual stop then rejects for original budget exhaustion while new buys still succeed. A release at event 999 could consume the last emergency slot, and risk projection incorrectly reported resolved. Baseline first four independent counterexamples: 0/4 pass. Original cap and existing history must remain.

Fix: shared account reconciliation adds DEFENSIVE_HISTORY_EXHAUSTED restriction at original 1000-event cap without changing stored state or hashes. Defense view reports stop-slot availability separately from historical state; releases must leave the last slot for an emergency stop. Original rights cash debit and plan observer consume that same availability. Existing buy submission/fill use the original reconciliation gate. Cancels, exact historic retries, original T+1/mature sells and passive cash receipts remain available, without enlarging budget, truncating history or granting permissions. A real risk failure can still use the final emergency slot.

Boundary: a full historical archive remains conservatively restricted; no automated archive/reset or promise of resumption after full-history archival is introduced. Original lawful-capacity manual release and interrupted worker recovery actually pass. Full production runtime/source permissions remain unverified and cannot be inferred from these isolated tests.

## B11 result and closeout recommendation

Keep B11 YELLOW. Actual original acceptance is 51 identity de-duplication AND one functional consumer chain for identical functionality. This batch fixes two concrete local registry defects, but does not claim whole-runtime semantic de-duplication.

1. Root GitHub source URLs with slash, query/fragment or clone transports could bypass repository de-duplication. Canonical roots are compared without relaxing pinned HTTPS observations or execution authority.
2. inventoryReport re-read shared presence/blob callbacks across group/candidate consumers. Now a single report owns one observation per exact original path, including unavailable results; all dependent consumers see the same selected-file evidence. It still cannot certify an atomic whole-repository snapshot or runtime acceptance.
3. Actual four original CLI modes execute in a separate Node process with network/child-process/Worker/write attempts rejected. All 51 candidates, seven repeated projects, exact source route uniqueness and zero planned/executed external actions hold. Four modes remain read-only and runtimeVerified=false.

Remaining B11 gap: no complete per-trigger/per-consumer runtime evidence that all 14 proposed reuse groups and all original business flows use a sole semantic chain. A static alias map and zero side-effect management CLI do not prove every operational flow is de-duplicated. Do not increment B11.

## Local validation

Node v24.22.3. Final 26-file original/native combination: 160/160 pass, 0 fail/cancelled/skipped/TODO. Includes 7 new A11 cases (6 original account boundary cases + 1 actual authenticated HTTP), 3 B11 cases and existing order/account/reconciliation/risk/client/worker/governance consumers. Initial B11 1/3 pass and 2 concrete failures before source fix. A late additional loss-slot test initially set its loss policy before a release without required imported prior-close evidence; the original gate correctly rejected. Fixture ordering was corrected (approve first, then configure original loss rule); no rule/threshold/assertion was weakened.

Four changed implementation files pass node --check; git diff --check passes. Full repository CI/browser and exact final source/merge tree remain parent responsibility.

New tests are untracked until parent adds them. Related historical A09 source receipts referencing skills-manager must remain historical/file-changed unless refreshed with actual new exact-head evidence; do not rewrite old source SHA.

## Exact local files and logs

```json
{
  "files": [
    {
      "path": "V6_BO/scripts/skills-manager.js",
      "gitBlob": "6cd3766714f871113a7c14967058b3fa1a28273e",
      "sha256": "eaf22e67de0d1eff2cc7bfc04ae4898c9b046c634cd957c17c90bbbd8e82ea97"
    },
    {
      "path": "V6_BO/src/core/account-safety-state.js",
      "gitBlob": "15f185cca5a4afb388d0a426b6f0fce70410bb91",
      "sha256": "d34545d2259f30a6523959da0ee100d6cd0e84a79f74f079310a5e3774597c42"
    },
    {
      "path": "V6_BO/src/core/paper-application-service.js",
      "gitBlob": "c0412815143d0c9aa87b4ea7d91758e89bcc2c7c",
      "sha256": "00577790474d043fe531bbeee9c93f7bf7b2f19e1807bf1af268ae07764bdba7"
    },
    {
      "path": "V6_BO/src/core/paper-plan-entry-check.js",
      "gitBlob": "4571330bbe3feb4a87a0ae4404e4de432efdfadf",
      "sha256": "a5046c237ea10ac66c3565a6ce4de3e343e5527cef21dc3c2f7c2dd9ce8987bd"
    },
    {
      "path": "V6_BO/tests/fayo-a11-defense-capacity.test.js",
      "gitBlob": "f1e44a4fd9f95c1b17b21c96f1e959eb4395f649",
      "sha256": "f7c2b312575257b7f5bc0501bf3b43bd66aaf15130186032b3bfbf81f2947fd0"
    },
    {
      "path": "V6_BO/tests/fayo-a11-defense-http.test.js",
      "gitBlob": "5c0f1f6531358bfe9daa2f9c59a8f8d3470ec229",
      "sha256": "5e24abfcfc077e04fb81db97d87ced29d995c67ff30f04bae07f0b7f3078cc23"
    },
    {
      "path": "V6_BO/tests/fayo-b11-reuse-boundaries.test.js",
      "gitBlob": "3af222a5a58649f99ded6fecf1e9483439004854",
      "sha256": "715aba6e28f5428019c3b3256ed4fb6368ace7304c5a6e8242bc3dd3c3fd1600"
    }
  ],
  "logs": [
    {
      "path": "/workspace/scratch/f2e2c37f123b/a11-defense-before.tap",
      "sha256": "dd9ab6c936134264966c36680df728bfab0ca6603c684936832f74193a553fef"
    },
    {
      "path": "/workspace/scratch/f2e2c37f123b/b11-before.tap",
      "sha256": "278004ec19066f87f7fa9f5a3a6f7c8338f8e93344a9adf79e16df640948f3f7"
    },
    {
      "path": "/workspace/scratch/f2e2c37f123b/a11-b11-after.tap",
      "sha256": "4ab90691d7e38503d8a3f929cd36ebda9f847e6a130dbb0247290f75851f4b3b"
    }
  ]
}
```
