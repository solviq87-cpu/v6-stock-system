# Fourth-stage cross-asset and research-governance continuation

Baseline: `51cea27f0ec77ebd28239fee3d8d07f5b7982c5c`. Owned branch: `work/fayo-stage4-crossasset-close-20261203`.

This checkpoint is executable development, not seven completed business acceptances. It preserves the original research store, fixed model baselines, four strategies, quote freshness, permissions and publication gates. No production deployment, credentials, account mutation, purchase or external notification was performed.

| Task | Existing asset reused | Implemented consumer and directed evidence | Honest remaining boundary |
| --- | --- | --- | --- |
| D04 | `szse-etf-monthly.js`, original background archive | `etfReview`: same-valuation NAV/price, currency/unit checks, explicit zero share count, separate turnover/share change; actual official month documents → original archive → monthly comparison → journal → diagnostics CLI | Actual monthly turnover covered; real same-time ETF price/NAV and industry link not certified, monthly turnover cannot establish premium or fund flow |
| D05 | `ecb-cross-reference.js`, original cross-market calendar/known-time contracts | `ahReview`: issuer mapping and dated rights ratio, unadjusted A/H prices, both open sessions, exact-time HKD/CNY conversion | No real fully evidenced A/H mapping/rights/quotes/FX input yet; ECB daily reference is not live same-time FX |
| D06 | Original macro-study hypothesis/receipt design | `sensitivityReview`: known-before-target-open pairs, original baseline return, opposite/zero observations, duplicate quarantine, explicit denominator | Imported calculations are descriptive; real legally usable driver/industry panel and causal/out-of-sample increment remain unverified |
| D08 | Original common-asset shock and market-state reviews | `commonStressReview`: predeclared expected IDs across four risk dimensions, common timestamp, matching units, original market state | Real complete common snapshot and stress sample coverage not available; missing member retains unknown joint state |
| E02 | `tools/fit-market-models.py` fixed ridge/ExtraTrees/HistBoost | New bounded offline Python runner executes actual InterpretML EBM and all three original baselines; final-target mutation does not change fitted terms or validation metrics | Synthetic method check only. No certified A-share holdout gain, tradability/net-return or promotion |
| F06 | Original `scorecards(...).attempts` and first-receipt strategy identities | `coverageReview`: five dimensions, attempts vs unique candidate denominator, unknown/blocked/mature states and missing classification shown | Original paper observations are not independent model tests; industry/liquidity/board remain unknown without then-known classifications |
| F07 | `research-evaluation-protocol.js` and original append-only hash chain | Revalidates original frozen paper protocols; prospective blind plan freezes objective/data/features/baseline/splits/budget/threshold, immutable trial ID, failed attempts retained | Server receipt must precede test start; no claim that historical model study was already blind. Independent test still requires original data and review |

## Real producer and original workflow contract

`V6_BO/src/core/research-stage4-crossasset.js` exports:

```js
buildCrossAssetResearch({events, archive, history, asOf, code})
// {items:[{taskId,status,metrics,inputKnownAt,evidenceIds,reason,limits,...flags}]}
importCrossAssetEvidence({workspaceRoot,input,requestId,now,beforeCommit})
```

The producer writes `diagnostic` / `stage4-crossasset-evidence-v1` into the ORIGINAL private research journal using its lock, hash chain, request ID and authorization callbacks. It does not add storage or a network API. Mutable current stock identities never supply historical issuer/classification evidence. Secret/command fields, future receipts, altered input fingerprints and unsupported synthetic evidence are rejected. A changed frozen trial objective requires a new trial ID; this is rechecked under the original writer lock.

Explicit authorized local maintenance entry (never an arbitrary-shell UI):

```sh
cd V6_BO
node src/core/research-stage4-crossasset-cli.js import --workspace /private/existing-research-workspace --input /private/evidence.json --request-id stage4_crossasset_batch_001
node src/core/research-stage4-crossasset-cli.js review --workspace /private/existing-research-workspace
```

Input top-level whitelist is `asOf,source,etfs,etfMonthlyArchive,ah,sensitivity,stress,blindReviewPlans,ebm,sampleSet`; up to 1 MiB, bounded depth/counts. Per numeric observation: original content `hash`, `source`, `publishedAt <= receivedAt <= asOf`, `valuationAt <= publishedAt`, finite `value` and explicit `unit`; entity/currency/series identity is separate. These are declared research imports, not supplier authorization or certified independent provenance. Tests illustrate contracts with isolated fixtures, not real stock evidence.

Actual existing-data producer, without a new collector:

```sh
node src/core/research-stage4-crossasset-cli.js import-etf-monthly --workspace /private/existing-research-workspace --background-archive /private/existing-background-archive --symbol 159915 --earlier-month 2025-03 --earlier-document W020250402560972808549.html --later-month 2025-04 --later-document W020250513504907210876.html --request-id stage4_monthly_001
```

The two original official HTML files were actually retrieved with legal HTTPS (Node direct fetch failed in this environment; ordinary Python HTTPS transport succeeded). Their exact response-body hashes are in `crossasset-close.evidence.json`; raw files stay in the external evidence directory. Original parser/archive/hash-chain/compare functions were executed. The CLI then wrote the research projection into the original private journal and read it back through `buildCrossAssetResearch`. Symbol 159915, tracking index 399006: March 2025 monthly turnover 5,254,497.96 and April 6,684,564.10, both **万元人民币**, ratio 1.2721603759077298. Source publication time, NAV, premium and net subscriptions remain unknown. Actual archive availability is 2026-12-03, so these files cannot supply 2025 point-in-time inputs.

Root integration owner will call this function in the existing diagnostics worker, save its result in the same immutable diagnostic event, and expose through the existing private research API/native Nova views. Until that combined SHA and browser path are reverified, this domain checkpoint is **not** product wiring acceptance. This branch does not edit the shared server, diagnostics aggregator, frontend, version or root deployment/handoff.

## Directed commands and evidence

External logs and fetched source files: `/workspace/fayo-resume-evidence/next/crossasset/` (no market/private payloads committed).

```sh
node --test tests/research-stage4-crossasset.test.js
PYTHONPATH=/tmp/fayo-crossasset-ebm-extra OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 MKL_NUM_THREADS=1 /tmp/fayo-stage2/ml/bin/python -m unittest discover -s tests -p test_research_stage4_crossasset_ebm.py -v
```

Initial Node run: 21 pass / 2 fail because the new paired-data fixture incorrectly put publication one millisecond *before* its own valuation. The contract correctly rejected those pairs; the fixture clock was corrected, not the validator. First saved checkpoint: 24/24 pass. Expanded original ETF/protocol/analytics adjacent group: **69 pass / 0 fail / 0 skip** on actual minimum Node **22.6.0**; prior 68-test checkpoint also passed Node 22.16.0 and default 24.22.3. Python: **6 pass / 0 fail / 0 skip** in the reviewed isolated environment; absent InterpretML, only the actual-fit test is explicitly skipped, and the capability CLI exits nonzero rather than claiming installed support. Root owns exact final-SHA full regression and browser acceptance.

Domain counterexample `XASSET-P2-01`: at the first domain checkpoint, four risk observations could meet thresholds even when the original market-state evidence had a mismatched timestamp. The status was already incomplete, but `jointThreshold` misleadingly remained true. Added the precise assertion first: directed run exited 1 with `true !== null` in `stress-baseline-counterexample-before.log`. Fixed the actual aggregation to require the original same-time baseline before reporting a joint result. Repeated directed/adjacent tests pass; the original individual cell values remain visible.

Domain counterexample `XASSET-P2-02`: the first domain projection rejected its own synthetic flags but did not reuse the original broader teaching-purpose contract. Added an original marked synthetic decision and `testSample` counterexample first: directed run exited 1 with `4 !== 0` in `sample-purpose-counterexample-before.log`. The projection now reuses original `isLearningTestSample` plus the same synthetic-identity exclusion as the existing evolution statistics. Marked teaching records cannot inflate F06/F07 observations; explicitly labeled offline EBM method checks remain separate from market result evidence.

Domain counterexample `XASSET-P2-03`: a declared macro-panel `registeredAt` was originally sufficient to mark registration. A counterexample with no original journal freeze exited 1 (`true !== false`) in `registration-clock-counterexample-before.log`. Registration now requires an original frozen plan, actual journal receipt before the independent interval, matching objective, expected pair-ID cohort hash, fixed series/unit/currency/direction fingerprint and exact protocol fingerprint. Wrong-objective EBM plans cannot certify a macro study. Missing expected pair IDs remain visible; mixed driver/industry/baseline panels cannot yield a pooled correlation. Common-snapshot studies use a separate scope fingerprint and explicit complete-coverage acceptance. Standalone imported descriptions remain unregistered.

Test effectiveness: the original journal was given a changed expected cohort while retaining the old protocol. Removing only the cohort-fingerprint guard in a temporary isolated mutation made the actual store → projection test fail (`registered=true`, expected false); original bytes were restored and the 69-test minimum-Node group passed. `cohort-guard-mutation.log` records the rejected mutant.

Domain counterexample `XASSET-P2-04`: Python `str.isdigit()` admitted full-width `６０００００` as an A-share identifier. Added the exact negative input first: Python test exited 1 because no error was raised. The offline challenger now requires six ASCII digits, matching original Node security identity. This was a defect in the new isolated candidate, not evidence of a production account/order fault.

## Reuse, cost and rollback

InterpretML `interpret-core==0.7.8`, upstream commit `8436c972bf67128f17319963ef4a917b1532538c`; MIT license, `LICENSE` SHA-256 `eef953090d9648af300e3b97f51bf7e85a44fdb10fd4590c57171e570f954c6b`. Reviewed EBM path: `python/interpret-core/interpret/glassbox/_ebm/_ebm.py`. Package wheel SHA-256 `6644f1498b8d247c5004fe691a9815ff0efc74af243f249f295a5e9f3202b483`, 15,596,047 bytes. The runner imports the installed reviewed package; no upstream source was copied into the product.

Original shared research Python is 3.12.14, NumPy 2.5.5, sklearn 1.8.0, scipy 1.18.1 and joblib 1.6.0. Only the separate `/tmp/fayo-crossasset-ebm-extra` target receives interpret-core 0.7.8, pandas 2.3.3, python-dateutil 2.9.0.post0, pytz/tzdata 2025.2 and six 1.17.0. Package plan/installed hashes retained externally; approximately 29 MB download and 152 MB expanded dev-only target. No production dependency/lock/native module, service or frontend bundle addition. EBM fixed single candidate, one worker (including BLAS), 256 rounds, additive terms and no random internal validation; maximum 4,000 rows / 24 features. One actual 40/20/20 synthetic method check took 1.644 seconds wall with 153,912 KiB child peak RSS; original three baselines 0.049 seconds and EBM 0.011 seconds internally. These are environment-specific method/runtime measurements, not market-performance evidence; final runtime file hashes accompany every result independently of caller-declared source SHA.

Rollback: revert the domain checkpoint and its root integration; original journal records remain immutable historical research. Stop using this protocol projection without deleting evidence or reverting account/permission/configuration state. No irreversible storage migration occurred.

The requested R04/R05/R06 precise source ledger is in the adjacent `crossasset-close.sources.json`; public rule/data pages are evidence sources, not licensed prediction guarantees.

## D01/D02/D03/D07 original-value and consumer review

`crossasset-close.sector-review.json` records the original producers, strong consumers, precise arithmetic counterexamples, remaining source-time requirements and rollback. With root's explicit ownership coordination, the original `research-sector-structure.js` was corrected rather than replaced: a fixed original basket includes removed members; missing removed-member returns remain unknown. In the original three-to-three example, fixed return is **-4%**, current return **16%**, composition difference **20 percentage points**; the stayed intersection **4%** is separately named. Duplicate securities cannot create two effective participants or two index contributions; MAX_VALUE weights are normalized stably, and zero-total index weights remain unknown.

D03 reuses original `assetObservations` import → private journal → `runDeepResearch` → `modules[69].assetTransmission.conditionalMarkets.index` → private deep-research API/Nova. A new test actually executes that producer/service chain and rejects visibility before the real journal receipt. D07 reuses original center history → admitted source/calendar/known-time review → `report.crossMarket.leadReview` → decision-center research API/native intelligence view, including DST, foreign holidays, late receipts and source conflicts. No synonym calculators or feeds were created.

The current sector projections do not contain complete weight vectors or constituent returns. Original raw captures expose f6/f20/f21 and frozen membership, but genuine first-available receipts are needed before a historical diagnostic may consume them. No new sector adapter was activated simply to make a helper appear wired. The actual complete historical capture remains a source condition; raw file hashes and timestamps alone are not independent historical-time proof. Targeted atom/strong-consumer group: **69/69** on Node **22.6.0**, with before-failure logs retained; these are separate from complete-system and physical-device acceptance.
