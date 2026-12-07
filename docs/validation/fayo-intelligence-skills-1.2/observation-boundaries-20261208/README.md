# Original 141: ten observation-boundary microtasks

Base: `137853ffe4271b8d26057bd736c8474c5c355b94`. Scope: B05, L01, L11/L13, A27, B09, L19 and related existing consumers. These are bounded repairs, **not ten original IDs closed**. No new dependencies, provider calls, cron jobs, permissions, fees, production changes or performance claims.

| ID | Change | Direct before/after evidence |
|---|---|---|
| 01 quote demo/paper/backtest mode | old counterexample | isolated actual source: pass |
| 02 quote source projection blocks offline provenance beyond display truncation | old counterexample | isolated actual source: pass |
| 03 declared funds status blocks fresh receipt | old counterexample | isolated actual source: pass |
| 04 offline funds labels never become analysis | old counterexample | isolated actual source: pass |
| 05 invalid monitor clock | old counterexample | isolated actual source: pass |
| 06 monitor correction and caller mutation | old counterexample | isolated actual source: pass |
| 08 withdrawn auction data | old counterexample | isolated actual source: pass |
| 09 adjusted auction data | old counterexample | isolated actual source: pass |
| 10 vendor adjusted source aliases | old counterexample | isolated actual source: pass |
| 07 watch reader | Reuse bounded private JSON reader, distinguish initial absence from later read failure, preserve 8192-byte limit and private permissions | Native filesystem regression written; not yet executed |

Six positive controls passed on the candidate in isolated JavaScript execution with exact fetched calendar and name-filter implementations; crypto, filesystem, and network were not exercised. Native regressions in `V6_BO/tests/fayo-141-observation-boundaries.test.js` require exact-head native CI and actual browser checks. Existing acceptance receipts remain historical; affected shared-source evidence must be revalidated. Discovery caches are reused only for immutable plain primitive rows; mutable snapshots are rescanned, and no additional external requests are introduced. Runtime overhead remains to be measured. Explicitly stale historical funds retain display eligibility when independently time-bounded, never current/receipt analysis. Auction changes do not claim the missing natural 09:25-to-session follow-up archive. Original 141 count remains 79/141 until formal closure.

## Consolidation of parallel boundary work

The overlapping PR #844 is superseded by this original PR, without a second acceptance count. Its independent exact-source tests exposed three further quote alias bypasses (`quoteProvider` demo/mock, recognised generic price `source` paper). All three accepted use before this follow-up; all now fail current-use eligibility and retain an invalidation marker after projection. An independent funds-source alias positive control still passes. The original stronger bounded watch reader, immutable cache checks and V6_WEB mirror are preserved; add a real filesystem disappearance regression. Exact native/HTTP/browser gates remain pending. No production operation or extra fee.
