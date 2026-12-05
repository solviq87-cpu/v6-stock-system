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
