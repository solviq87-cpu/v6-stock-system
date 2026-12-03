# Fourth-stage cross-asset and research-governance continuation

Baseline: `51cea27f0ec77ebd28239fee3d8d07f5b7982c5c`. Owned branch: `work/fayo-stage4-crossasset-close-20261203`.

This checkpoint is executable development, not seven completed business acceptances. It preserves the original research store, fixed model baselines, four strategies, quote freshness, permissions and publication gates. No production deployment, credentials, account mutation, purchase or external notification was performed.

| Task | Existing asset reused | Implemented consumer and directed evidence | Honest remaining boundary |
| --- | --- | --- | --- |
| D04 | `szse-etf-monthly.js`, original background archive | `etfReview`: same-valuation NAV/price, currency/unit checks, explicit zero share count, separate turnover/share change | Real same-time ETF price/NAV and industry link not yet certified; monthly turnover cannot establish premium or fund flow |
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

Input top-level whitelist is `asOf,source,etfs,ah,sensitivity,stress,blindReviewPlans,ebm,sampleSet`; up to 1 MiB, bounded depth/counts. Per numeric observation: original content `hash`, `source`, `publishedAt <= receivedAt <= asOf`, `valuationAt <= publishedAt`, finite `value` and explicit `unit`; entity/currency/series identity is separate. These are declared research imports, not supplier authorization or certified independent provenance. Tests illustrate contracts with isolated fixtures, not real stock evidence.

Root integration owner will call this function in the existing diagnostics worker, save its result in the same immutable diagnostic event, and expose through the existing private research API/native Nova views. Until that combined SHA and browser path are reverified, this domain checkpoint is **not** product wiring acceptance. This branch does not edit the shared server, diagnostics aggregator, frontend, version or root deployment/handoff.

## Directed commands and evidence

External logs and fetched source files: `/workspace/fayo-resume-evidence/next/crossasset/` (no market/private payloads committed).

```sh
node --test tests/research-stage4-crossasset.test.js
PYTHONPATH=/tmp/fayo-crossasset-ebm-extra OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 MKL_NUM_THREADS=1 /tmp/fayo-stage2/ml/bin/python -m unittest discover -s tests -p test_research_stage4_crossasset_ebm.py -v
```

Initial Node run: 21 pass / 2 fail because the new paired-data fixture incorrectly put publication one millisecond *before* its own valuation. The contract correctly rejected those pairs; the fixture clock was corrected, not the validator. Follow-up 23 pass / 0 fail, before the final added CLI case. Python: 6 pass / 0 fail / 0 skip in the reviewed isolated environment; absent InterpretML, only the actual-fit test is explicitly skipped, and the capability CLI exits nonzero rather than claiming installed support. Root owns exact final-SHA full regression and browser acceptance.

## Reuse, cost and rollback

InterpretML `interpret-core==0.7.8`, upstream commit `8436c972bf67128f17319963ef4a917b1532538c`; MIT license, `LICENSE` SHA-256 `eef953090d9648af300e3b97f51bf7e85a44fdb10fd4590c57171e570f954c6b`. Reviewed EBM path: `python/interpret-core/interpret/glassbox/_ebm/_ebm.py`. Package wheel SHA-256 `6644f1498b8d247c5004fe691a9815ff0efc74af243f249f295a5e9f3202b483`, 15,596,047 bytes. The runner imports the installed reviewed package; no upstream source was copied into the product.

Original shared research Python is 3.12.14, NumPy 2.5.5, sklearn 1.8.0, scipy 1.18.1 and joblib 1.6.0. Only the separate `/tmp/fayo-crossasset-ebm-extra` target receives interpret-core 0.7.8, pandas 2.3.3, python-dateutil 2.9.0.post0, pytz/tzdata 2025.2 and six 1.17.0. Package plan/installed hashes retained externally; approximately 29 MB download and 152 MB expanded dev-only target. No production dependency/lock/native module, service or frontend bundle addition. EBM fixed single candidate, one worker, 256 rounds, additive terms and no random internal validation; maximum 4,000 rows / 24 features. Runtime measurements use the real method check and are not market-performance evidence.

Rollback: revert the domain checkpoint and its root integration; original journal records remain immutable historical research. Stop using this protocol projection without deleting evidence or reverting account/permission/configuration state. No irreversible storage migration occurred.

The requested R04/R05 precise source ledger is in the adjacent `crossasset-close.sources.json` once source review is saved; public rule/data pages are evidence sources, not licensed prediction guarantees.
