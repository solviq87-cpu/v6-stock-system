# FAYO AI Developer 3.0 — Campaign phase 1

This is a separate owner-dispatched GitHub Actions development tool, not a production feature. The existing 2.0 workflow remains unchanged. Review branches and checkpoints use the existing v2 format. No merge or deployment occurs automatically.

## Start once

Open Actions / FAYO AI Developer 3.0 (campaign), select dev, and choose dry-run for no model calls, or campaign to plan and execute ordered batches. Supply either a short public task (up to 6000 UTF-8 bytes), or an existing public Markdown/text file committed on dev under docs/fayo-ai-v3/tasks/ (up to 48000 bytes). Never include keys, account information, production data, or other private content; the task and plan can appear in public artifacts.

Default: five files per batch, up to five batches, one-dollar estimated reservation per batch, six-dollar campaign reservation including planning. Choose up to ten batches and ten files per batch. A file may be planned only once. Larger tasks should be separated into independently reviewable campaigns.

## Execution and costs

- One bounded model planning request proposes ordered scopes and explicitly identifies unresolved requirements. The planner has a one-dollar reservation ceiling. The maximum number of slots is min(requested slots, floor((total budget - 1) / per-batch budget)).
- Each slot gets at most two model requests using the established v2 reservation rule. No retry of failed or unknown requests. Total planned reservation cannot exceed the configured campaign estimate. These are conservative estimates, not provider billing guarantees. No automatic top-up or new subscription.
- The main workflow and v2 share a dispatch concurrency group. Slot n starts only after slot n-1 succeeds. Each slot uses the pinned plan digest, exact planned paths, the original dev commit, and the previous successful v2 checkpoint. Scope, conflict, blob, budget, and prior-batch identity are checked again. A partial or empty proposal is not accepted as a completed batch.
- Generation receives only read permissions and the model credential; validation receives no model or write credential and runs only existing tests in the v2 offline read-only container; publication receives repository-scoped write permissions but no model credential. No model-controlled shell commands. Protected files remain excluded.
- Any generation, syntax, test, scope, identity or budget failure stops the dependent slots. Successful earlier batches remain in the isolated ai-batch/<run-id>-1 branch; the public-safe receipts and plan are available as Actions artifacts for seven days. The workflow tries to maintain a draft PR; if repository policy refuses PR creation, use the branch and authorized review interface rather than widening permissions.
- Final report lists actual slot results. It does not establish that every requirement in the original task was covered or that full CI passed. Human review and full CI remain required.

## Phase 1 boundaries

Existing allowlisted JS sources only; no new business files or tests, automatic failed-test repair, retries, autonomous rebasing, merging, production access, or deployment. Cross-run resume is not yet supported for campaigns; within one run the ordered slots resume the same checkpoint automatically. The v2 manual workflow continues to support its existing checkpoint format. A changed dev baseline stops the campaign. Plan and slot artifacts contain public task/paths and generated public source; keep all sensitive information out.

## Acceptance

Run offline unit checks via PR CI. After merging and verifying the workflow on dev, dispatch a zero-cost dry run, followed by a small two-scope campaign with a limited budget. Verify the real plan, two sequential validated commits, unchanged dev and production, and fail-stop behavior before broad use.

## 3.1 evidence report and continuation design

Planning receives the latest pinned dev tree, open-PR screened candidates and existing test index. A planning selection is a hypothesis for reading source; the editing stage must still identify a supported change. Do not treat unavailable production evidence as permission to invent an offline defect. Unresolved work has a typed category, original task IDs when available, paths, reason and next action. Unsupported or coordination-only requirements can coexist with executable planned work.

Zero planned slots now produce a classified report, not an automatic failure:
- NO_WORK: no supported change proposed; not proof that the task is complete.
- BLOCKED: coordination, unmerged work, prerequisites, live validation, authorization or unverified completion evidence.
- UNSUPPORTED: outside the current editing capabilities, including new source/test files.
- ALREADY_COMPLETED: reserved for independently reviewed full acceptance; a model's claim alone is BLOCKED pending evidence.
- FAILED: real planning, execution, validation or report integrity failure.

Artifacts: fayo-v3-plan contains the original public task, its plan, status and screened conflict scope. fayo-v3-report contains report.json and next-round.json. The report verifies current-run plan/proposal digests, test results and successful publication receipts. It lists actual branch/commit/PR receipts, recorded model budget reservations, typed unresolved work and remaining slots. It does not assert a PR was created when its receipt is missing. The original task count is an explicit owner declaration when present; table row IDs are separate. Without an independently verified task-level acceptance ledger, full completed/partial/remaining counts and percent stay unknown. No previous acceptance is overwritten, reset or counted again. Local targeted tests remain distinct from full CI and production evidence.

### Safe cross-run continuation (design; not enabled yet)

The next-round checklist binds the previous run, dev SHA, original task digest, preserved successful receipts and remaining work. An authorized reviewer should reconcile original IDs to independently verified acceptance evidence, verify actual commit ancestry and exact receipts, recheck open PRs and separately coordinated unmerged branches, and approve a new explicit reservation. Do not replay accepted scopes or treat an unknown publication result as a safe retry. The next implementation must separate task-level identity from the per-run plan digest and validate an immutable, reviewer-approved continuation ledger against current Git state before any write. Never auto-rebase, copy untrusted artifacts into dev, close other PRs, or silently reset prior evidence.

The existing sequential slot chain deliberately still stops on a failed or no-change slot. Independent requirements are separated during planning; continuing independent slots after a runtime failure requires explicit dependency edges and validated predecessor receipts, with no assumption that skipped slots published files. That change is a separate acceptance milestone, not part of the current reporting patch. No automatic cross-run resume, automatic acceptance of historic claims, or arbitrary new-file execution has been enabled.

### Acceptance for 3.1

Require offline regression tests and the original security and CI gates. Confirm a zero-slot blocked/unsupported case produces report artifacts without marking the full original task complete. Confirm two sequential published slots produce consistent receipts, and real test failures are still failures. Verify existing branch/checkpoint preservation and the next-round evidence contract. Review original acceptance records and live evidence independently.

### Original registry identity and historical evidence

For a public task file under docs/fayo-ai-v3/tasks/, a matching reviewed manifest under docs/fayo-ai-v3/ledgers/ may bind the exact task blob to the original registry commit and three allowlisted registry source blobs. The planner reads only the pinned public sources, verifies blob identity and extracts original skill, governance and linkage IDs. Later repeated linkage tables do not add new task IDs. Historical CI receipts are independently checked against the same repository, workflow, exact head SHA, event, terminal status and conclusion. These receipts are historical evidence only; they cannot establish present full acceptance.

The closure-task manifest binds the original 51 skill, 50 governance and 40 linkage identities, without rewriting the original registries or adding the 20 closure checkpoints to that denominator. The new plan and report artifacts preserve the registry snapshot and reference it by digest. A dry run using that task path can inspect the original registry with no model calls. If the manifest or original blobs cannot be verified, show REGISTRY_UNVERIFIED; do not manufacture counts or claim prior acceptance. The full task-level engineering/production acceptance ledger remains a separate reviewed input to be implemented. Cross-run automatic execution and independent runtime failure continuation are not yet enabled.
