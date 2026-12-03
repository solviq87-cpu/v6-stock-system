# Stage-four model robustness and statistical validation continuation

Baseline `b12f45ef32eb67c0f33130b3038cd2242b926c33`; isolated branch `work/fayo-stage4-validation-close-20261203`. Root owns shared workbench, intelligence-evolution, Nova, main matrix and version. This file records domain checkpoints, not whole-system completion.

## First saved batch: original statistic boundaries

The inherited `0ccc2ae0` E03/E07/F05/F08 repairs are retained. Actual old failures were captured before modifying `research-stats-validity.js`:

| Boundary | Old result / counterexample | Correction |
| --- | --- | --- |
| F04 finite inputs with overflowing mean/squares | Twelve MAX_VALUE inputs returned `status:ok` with nonfinite moments; alternating extremes also escaped | Constant finite sequences preserve their finite mean and zero SE; unrepresentable moments return unknown, never nonfinite certified output |
| F04 lag work | Row and lag limits individually allowed quadratic work | Explicit maximum 20,000,000 covariance products, no sample truncation |
| F01 calendar identity | Reversed and duplicate civil-valid dates were accepted as a trading-session sequence | Require strictly increasing unique calendar dates; never sort/repair the caller's evidence |
| F02 work product | 200,000 rows × 100,000 permutations did not return within a bounded child process | Preflight maximum 5,000,000 assignments and return explicit operation-budget unknown |
| F02 invalid seed/overflow | String seed accepted; all-MAX_VALUE groups could yield a spurious small p-value from NaN comparisons | Require safe integer seed and finite observed/permuted contrasts |

`tests/research-stage4-validation-boundaries.test.js` failed **4/4** against the inherited source (`validation-boundaries-before.log`, external), then the new boundaries plus inherited statistical tests passed **13/13** under Node 22.6.0 (`validation-statistics.log`). The expensive old permutation was killed after 1.5 seconds in an isolated child; no production process was used. Existing 95% t-table/cluster and O(n) leave-one-out behavior were not weakened. No market-effect, independence, exchangeability or registration certification follows from these checks.

## Nine task entry inventory

| Task | Original entry | Actual remaining boundary / next authorized step |
| --- | --- | --- |
| E04 | `research-missing-features.simulateMissingFeatures`; real `numericDiagnosticInputState` → original `fitNumericModel/numericScore` | Original numeric scorer has missing-factor rejection, not a probability/confidence API. Use actual typed scoring vectors; do not invent confidence for a toy wrapper |
| E05 | `research-interaction-study.interactionGainStudy`; original `shortline/learning.mjs` frozen candidate `trainEnd/validationEnd/sourceIds/numericModel` | Reuse original candidate split and factor definitions, purge labels crossing boundaries and keep whole signal days together. Missing independent factors or frozen candidate stays unknown; repeated independent-test use not certified |
| E06 | `research-crosswindow-consistency.checkNestedPredictions` (earlier semantic repair retained) | Scores/point forecasts are not event probabilities. No original producer with matching event semantics supplied yet; do not manufacture nested probability input |
| E08 | `research-group-learning.fitOutOfDistributionBoundary`; same original numeric model input | Fit numeric fences using only original matured training rows; compare actual current vectors and definition identities. Industry/regime/institutional OOD coverage remains separate |
| F01 | `research-stats-validity.placeboShift` | Calendar validation repaired. Real event window, predeclared shift, cluster preservation and valid counterfactual design still required; do not force a consumer with invented events |
| F02 | `research-stats-validity.conditionalPermutation` | Budget and finite arithmetic repaired. Real matching strata, exchangeability assumptions and predeclared test still missing; leave a research candidate |
| F04 | `research-stats-validity.neweyWest` | Can consume original mature paired-window daily differences; not individual-stock rows pretending to be independent observations |
| F05 | Inherited `pairedClusterInterval`; original `workspaceStatisticalRows/commonCohorts` | Same candidate/window/version/cost/known-outcome gates must run first. Unknown/hard-risk/legacy outcomes cannot become zero; actual rejected exposure is only the original declared cash convention |
| F08 | Inherited `leaveOneOutInfluence` | Apply to genuine same-scope daily/period differences with unique IDs. No deleting extreme losers or reporting the reduced series as the main result |

The planned bounded projection is read-only and uses the original diagnostic worker/journal through root's integration. It adds no model service, package or trading permission. Raw private data and model paths stay outside Git and output.

## S4-E05-001 / P2: original pending-candidate governance read

Owner is the stage-four research line; the independent audit should cross-reference this single fix. An actual `learningAction(state,'learn:candidate')` followed by `learningGovernanceReview` threw at `c.decision.at` for a normal unapproved candidate. The original `validTime(undefined)` invoked `instant` → `cutAt(input=Date.now())`, so missing decision time became the current minute and passed the guard. The same fallback could make a missing candidate timestamp appear visible.

The original `learning.mjs` guard now explicitly rejects undefined, null and blank strings before timestamp parsing. Valid explicit ISO/integer representations remain compatible. No decision remains awaiting manual review when the five original gates passed; failed gates, source revalidation, actual approval identity and original versions remain authoritative. Nothing supplies a current timestamp or authorizes approval.

Three new original-reducer/reader cases: **2 failed / 1 passed before**, **3 passed after**. The original numeric causality, governance and model-governance adjacent group passed **30/30** under Node 22.6.0 with its `--experimental-require-module` test-loader option. The first unflagged minimum-Node group had **25 passed / 1 failed file** because an inherited CommonJS test requires `.mjs` (ERR_REQUIRE_ESM), not because the application regression failed. That raw invocation is retained; no existing assertion or CI gate was removed. New tests and the new projection use dynamic ESM import and run under unflagged Node 22.6.0.

Evidence: `learning-time-before.log`, `learning-time-directed.log`, `learning-time-directed-compatible.log`, plus the actual original-consumer exception in `validation-projection-first.log` / `validation-e05-debug.log`, under the external evidence directory.

## Saved bounded original-consumer projection

`research-stage4-validation-review.js` exports async `buildStage4ValidationReview({archive,events,cohorts,validationArchive,asOf,code,deadlineAt})`. Root supplies `cohorts` from its ORIGINAL `commonCohorts(workspaceStatisticalRows(...),{asOf,horizon:5})`, and only visible original candidates/versions in `validationArchive`. This avoids a circular dependency or a second statistical service. `events` max 2,000; original numeric rows max 2,000; original factors max 12; current scoring vectors max 4 with explicit code selection; common candidates max 2,000 across max 24 groups; candidates max 20. Local wall budget is 5 seconds and also respects the caller's earlier global deadline. Budget failure affects only these research items.

E04 actually reconstructs the ORIGINAL numeric model in private memory from original eligible mature settlements and invokes `numericScore` for missing-versus-observed-zero probes. Its score is not a probability; no confidence is invented to fit the old toy helper's interface. E08 fits fences only on that model's original mature training rows, checks actual current vectors and their unit/definition identity, explicitly marks sample overlap, and never refits a fence using the checked extreme. No production weight/model is trained or written.

E05 consumes an ORIGINAL frozen candidate with matching original validation fingerprint and source-revalidation status. It preserves source IDs, label maturity and original trade-entry-day split, separately forbids a signal day crossing the boundary, and compares two original train-selected factors/product with the original `numericScore` combination on the same samples. It does not reuse validation rows as training/final-test data. The first adapter prototype incorrectly interpreted the entry boundary as a signal boundary, dropping five first-test-day observations (110 instead of 115). The exact failed assertion is in `validation-entry-split-before.log`; the actual original candidate count is now preserved. Altering only final outcomes changes held-out diagnostics while preserving training IC/selection. A later withdrawn-and-revalidated source cannot silently restore the old candidate's validation.

F04/F05/F08 use genuine source-checked same-version/cost/scope candidates and the original known pass/fail cash-exposure convention. Unknown observations never become zero. Differences are aggregated per observed signal day; HAC lags refer to that observed-day order, without zero-filling or claims of regular exchange-session spacing. Student-t daily intervals still do not establish cross-day independence; overlapping five-day labels remain dependent. Leave-one-day influence retains the original full result. All output is descriptive research and cannot alter production risk or strategy permissions.

E06, F01 and F02 explicitly remain candidates: there is no supplied matching event-probability producer, no real preregistered cluster-preserving event design, and no evidenced conditional exchangeability protocol. The projection does not manufacture probabilities, events, p-values or preregistration just to show a numeric card.

Original-model/paired-consumer projection checks passed **6/6** unflagged Node 22.6.0. Expanded affected model/statistic/boundary group passed **36/36**; full exact combined-SHA system/browser acceptance remains root-owned. These include the actual original reducer/scorer, original source-checking cohort gate, future-input invariance, definition drift, complete-candidate invalidation, deadline refusal and frozen final-label isolation. Inputs are isolated declared test fixtures, never A-share sample-out performance.

R07 is pinned in `validation-close.sources.json`: statsmodels v0.15.0 at `278ff9950636cdd4939b4055e339a8e681d79cab`, BSD-3-Clause. Source is reviewed only, no package installed or code copied. Its mean-only Bartlett sandwich matches this helper with `use_correction=False`; the library default's finite-sample correction is a distinct convention. A separate NumPy intercept-OLS dense-kernel matrix calculation is frozen in `tests/fixtures/stage4-hac-reference.json` and independently checks mean/HAC/IID standard errors. This is a mathematical reference, not market evidence.

Rollback: revert the domain checkpoint and its root projection binding; retain immutable original study/decision evidence and do not reset accounts, permissions, source configurations or later legitimate records.
