"""Evidence-only planning dispositions and final reports for v3.1.

Model classifications are routing hints, not task acceptance evidence.
No network calls, secrets, execution of generated code or repository writes.
"""
import json
import os
from pathlib import Path
import re
import sys

import runner as r
import campaign_registry as registry

CATEGORIES = (
    "NO_WORK", "ALREADY_COMPLETED", "BLOCKED", "UNSUPPORTED",
    "COORDINATION", "UNMERGED", "NEW_FILES_OR_TESTS", "DEPLOY_AUTH",
    "LIVE_VALIDATION", "NEEDS_EVIDENCE", "DEFERRED",
)
BLOCKED = {"BLOCKED", "COORDINATION", "UNMERGED", "DEPLOY_AUTH",
           "LIVE_VALIDATION", "NEEDS_EVIDENCE", "DEFERRED", "ALREADY_COMPLETED"}
UNSUPPORTED = {"UNSUPPORTED", "NEW_FILES_OR_TESTS"}
TASK_ID = re.compile(r"^[A-Z][A-Z0-9_-]{0,39}$")
PATH = re.compile(r"^[A-Za-z0-9_.-]+(?:/[A-Za-z0-9_.-]+)+$")
MAX_ISSUES = 60


def bounded(value, limit):
    return bool(r.clean_text(value).strip()) and len(value.encode()) <= limit


def public_path(path):
    return isinstance(path, str) and len(path) <= 300 and bool(PATH.fullmatch(path)) and all(
        p not in (".", "..") for p in path.split("/")) and not r.SECRET.search(path)


def inventory(master):
    """Only explicit counts/IDs, never invent a denominator from path counts."""
    ids = sorted(set(re.findall(r"(?m)^\s*\|\s*([A-Z][A-Z0-9_-]{0,39})\s*\|", master)))
    counts = {int(n) for n in re.findall(r"原始任务总数\s*[：:=]?\s*(\d{1,6})", master)}
    for match in re.finditer(r"原管理盘\s*=\s*(\d+)项技能\s*\+\s*(\d+)项治理\s*\+\s*(\d+)条联动\s*=\s*(\d+)", master):
        a, b, c, total = map(int, match.groups())
        if a + b + c == total:
            counts.add(total)
    declared = next(iter(counts)) if len(counts) == 1 and next(iter(counts)) > 0 else None
    return {
        "declared_original_task_count": declared,
        "explicit_table_ids": ids[:500],
        "table_ids_truncated": len(ids) > 500,
        "count_is_owner_declared_not_verified": declared is not None,
        "table_ids_are_not_a_proven_original_registry": True,
    }


def validate_issues(items, *, legacy=False):
    r.need(isinstance(items, list) and len(items) <= MAX_ISSUES, "Invalid unresolved issue count.")
    result = []
    for item in items:
        if isinstance(item, str) and legacy:
            r.need(bounded(item, 2000), "Invalid legacy unresolved text.")
            result.append({"category": "NEEDS_EVIDENCE", "task_ids": [], "paths": [],
                           "reason": item, "next_action": "Review the original task and evidence."})
            continue
        r.need(isinstance(item, dict) and set(item) == {
            "category", "task_ids", "paths", "reason", "next_action"
        }, "Invalid unresolved issue fields.")
        ids, paths = item["task_ids"], item["paths"]
        r.need(item["category"] in CATEGORIES and bounded(item["reason"], 2000)
               and bounded(item["next_action"], 1000)
               and isinstance(ids, list) and len(ids) <= 100
               and all(isinstance(x, str) and TASK_ID.fullmatch(x) for x in ids)
               and len(ids) == len(set(ids))
               and isinstance(paths, list) and len(paths) <= 50
               and all(public_path(p) for p in paths)
               and len(paths) == len(set(paths)), "Invalid unresolved issue data.")
        result.append(dict(item))
    return result


def disposition(batches, issues, *, verified_complete=False):
    """ALREADY_COMPLETED requires independent, reviewed full acceptance.
    Current automated runs intentionally never set verified_complete.
    """
    if batches:
        return "READY"
    cats = {i["category"] for i in issues}
    if verified_complete and cats <= {"ALREADY_COMPLETED", "NO_WORK"}:
        return "ALREADY_COMPLETED"
    if cats & BLOCKED:
        return "BLOCKED"
    if cats & UNSUPPORTED:
        return "UNSUPPORTED"
    return "NO_WORK"


def read(path, limit=600000):
    return r.load(path, limit)


def report_evidence(root, env):
    run = env["GITHUB_RUN_ID"]
    dev = r.checked_sha(env["GITHUB_SHA"])
    mode = env["MODE"]
    r.need(mode in ("dry-run", "campaign"), "Invalid report mode.")
    count = int(env["COUNT"])
    r.need(0 <= count <= 10, "Invalid report batch count.")
    report = {
        "version": "3.1", "run_id": run, "dev": dev, "mode": mode,
        "outcome": "FAILED", "original_inventory": None,
        "acceptance": {"verified_completed": None, "partially_completed": None,
                       "not_completed": None, "blocked_task_count": None,
                       "new_full_acceptances_verified_by_this_run": 0,
                       "completion_percent": None,
                       "prior_acceptance_preserved": True,
                       "note": "No independently reviewed original-ID acceptance ledger is imported. "
                               "Unknown counts are not zero. Passing slot tests are not full task acceptance."},
        "issues": [], "scope": None, "slots": [], "original_registry": None,
        "published_batches": 0, "published_files": [],
        "reserved_usd_recorded": 0.0, "budget_evidence_complete": True,
        "next_round": {"automatic_resume_allowed": False, "remaining": [],
                       "successful_receipts": [],
                       "note": "Retain reviewed evidence; do not reset or infer acceptance. "
                               "A new run must recheck dev and conflicts; no automatic rebase or retry."},
    }
    def record_budget(status):
        calls = status.get("calls", [])
        r.need(isinstance(calls, list) and len(calls) <= 2, "Invalid API receipt count.")
        for call in calls:
            value = call.get("reserved_usd")
            r.need(type(value) in (int, float) and 0 <= value <= 2,
                   "Invalid API reservation receipt.")
            report["reserved_usd_recorded"] += value

    plan_dir = root / "fayo-v3-plan"
    try:
        status = read(plan_dir / "status.json")
        record_budget(status)
        report["scope"] = read(plan_dir / "scope.json", 500000) if (plan_dir / "scope.json").is_file() else None
    except (OSError, ValueError, r.Stop, KeyError):
        status = {}
        report["budget_evidence_complete"] = False
    if env["PLAN_RESULT"] != "success":
        report["next_round"]["remaining"].append({"reason": "Planning did not succeed; inspect safe status artifact."})
        return report
    if status.get("registry_sha256"):
        raw_registry = (plan_dir / "registry.json").read_bytes()
        r.need(len(raw_registry) <= 400000 and r.digest(raw_registry) == status["registry_sha256"],
               "Original registry artifact digest mismatch.")
        snap = json.loads(raw_registry)
        r.need(snap.get("dev") == dev and snap.get("state") in
               ("VERIFIED_ORIGINAL_REGISTRY", "REGISTRY_UNVERIFIED")
               and snap.get("full_acceptance_count") is None,
               "Invalid original registry artifact.")
        report["original_registry"] = snap
    if mode == "dry-run":
        r.need(status.get("state") == "dry-run-complete" and count == 0
               and not status.get("calls"), "Dry-run evidence mismatch.")
        report["outcome"] = "DRY_RUN"
        return report
    raw = (plan_dir / "plan.json").read_bytes()
    r.need(len(raw) <= 150000 and r.digest(raw) == env["PLAN_SHA"],
           "Report plan digest mismatch.")
    plan = json.loads(raw)
    r.need(plan.get("dev") == dev and plan.get("run_id") == run
           and plan.get("version") == 3 and isinstance(plan.get("batches"), list)
           and len(plan["batches"]) == count, "Report plan identity mismatch.")
    issues = validate_issues(plan["unresolved"], legacy=True)
    report["issues"] = issues
    report["original_inventory"] = inventory(plan["master"])
    snap = registry.checked_snapshot(plan.get("original_registry"), plan)
    r.need(snap == report["original_registry"], "Plan and registry artifacts differ.")
    if snap is not None:
        report["original_inventory"]["verified_original_task_count"] = snap.get("original_task_count")
    report["task_file"] = plan.get("task_file") or None
    report["task_sha256"] = r.digest(plan["master"].encode())
    report["next_round"].update({"previous_run_id": run, "previous_dev": dev,
                                 "task_file": report["task_file"],
                                 "task_sha256": report["task_sha256"],
                                 "original_inventory": report["original_inventory"],
                                 "original_registry": report["original_registry"],
                                 "remaining": list(issues),
                                 "resume_preconditions": [
                                     "Reviewer reconciles original task IDs and prior acceptance evidence.",
                                     "Verify each receipt against its actual immutable Git commit and current scope.",
                                     "Verify branch ancestry and recheck open PRs and independently coordinated branches.",
                                     "Reserve a new explicit budget including failed or unknown earlier call receipts.",
                                     "Never replay a successful batch or assume a failed batch changed no files without verification."]})
    actual = disposition(plan["batches"], issues)
    r.need(status.get("planned_batches") == count and status.get("outcome") == actual,
           "Planner outcome evidence mismatch.")
    if count == 0:
        report["outcome"] = actual
        return report
    branch = "ai-batch/" + run + "-1"
    for i, batch in enumerate(plan["batches"], 1):
        result = env["SLOT_%02d" % i]
        slot = {"slot": i, "workflow_result": result, "objective": batch["objective"],
                "planned_paths": batch["paths"], "outcome": "FAILED"}
        report["slots"].append(slot)
        proposal_dir = root / ("fayo-v3-proposal-%d" % i)
        if result != "skipped":
            try:
                generated = read(proposal_dir / "status.json")
                record_budget(generated)
                slot["generation_state"] = generated.get("state")
            except (OSError, ValueError, r.Stop, KeyError):
                report["budget_evidence_complete"] = False
        if result != "success":
            slot["outcome"] = "BLOCKED" if result == "skipped" else (
                "NO_WORK" if slot.get("generation_state") in ("no-work", "no-changes") else "FAILED")
            validation_path = root / ("fayo-v3-validation-%d" % i) / "validation.json"
            if validation_path.is_file():
                slot["validation"] = read(validation_path)
            report["next_round"]["remaining"].append({"slot": i, "objective": batch["objective"],
                                                       "paths": batch["paths"], "reason": slot["outcome"]})
            continue
        raw_proposal = (proposal_dir / "proposal.json").read_bytes()
        r.need(len(raw_proposal) <= 600000, "Proposal artifact too large.")
        proposal = json.loads(raw_proposal)
        validation = read(root / ("fayo-v3-validation-%d" % i) / "validation.json")
        receipt = read(root / ("fayo-v3-receipt-%d" % i) / "receipt.json")
        expected = set(batch["paths"])
        r.need(proposal.get("run_id") == run and proposal.get("dev") == dev
               and proposal.get("branch") == branch
               and set(proposal.get("selected", [])) == expected
               and validation.get("proposal_sha256") == r.digest(raw_proposal)
               and validation.get("publishable") is True
               and validation.get("full_ci") == "not-run"
               and validation.get("targeted_status") == "pass"
               and validation.get("syntax") == {p: "pass" for p in expected}
               and bool(validation.get("tests"))
               and all(v == "pass" for v in validation["tests"].values())
               and receipt.get("branch") == branch and receipt.get("batch_count") == i
               and set(receipt.get("changed_paths", [])) == expected,
               "Successful slot lacks matching publication evidence.")
        commit = r.checked_sha(receipt["commit"])
        pr = receipt.get("draft_pr")
        r.need(pr is None or type(pr) is int and pr > 0, "Invalid draft PR receipt.")
        slot.update({"outcome": "VALIDATED_PROPOSAL", "commit": commit, "draft_pr": pr,
                     "branch": branch, "validation": validation, "published_paths": sorted(expected)})
        report["published_batches"] += 1
        report["published_files"].extend(sorted(expected))
        report["next_round"]["successful_receipts"].append({
            "slot": i, "commit": commit, "branch": branch, "draft_pr": pr,
            "paths": sorted(expected), "validation": validation})
    report["reserved_usd_recorded"] = round(report["reserved_usd_recorded"], 6)
    report["outcome"] = ("FAILED" if any(s["outcome"] == "FAILED" for s in report["slots"])
                         else "PARTIAL" if report["published_batches"] != count or issues
                         else "REVIEW_READY")
    return report


def main():
    out = Path("campaign-report")
    try:
        report = report_evidence(Path("campaign-evidence"), os.environ)
        r.check_model_data(report, (), "Unsafe report content.")
        r.save(out / "report.json", report)
        r.save(out / "next-round.json", report["next_round"])
        inventory_data = report["original_inventory"] or {}
        lines = [
            "## FAYO campaign evidence report",
            "", "Outcome: **" + report["outcome"] + "**",
            "Published and validated batches: " + str(report["published_batches"]) + "/" + os.environ["COUNT"],
            "Original declared task count: " + str(inventory_data.get("declared_original_task_count") or "unknown"),
            "Verified original identity count: " + str((report["original_registry"] or {}).get("original_task_count") or "unknown"),
            "Historical successful CI does not certify the current version.",
            "Full original-task acceptance: unknown (no independent acceptance ledger).",
            "Recorded API reservation estimate: $" + str(round(report["reserved_usd_recorded"], 6))
            + (" (complete available receipts)" if report["budget_evidence_complete"] else " (incomplete evidence)"),
            "", "See report.json for scope, unresolved categories, tests, paths, commits and draft PR receipts.",
            "See next-round.json for remaining work and preserved successful receipts.",
            "A zero-batch result does not certify completion. No automatic merge, deployment or rebase.",
        ]
        r.summary("\n".join(lines))
        print("Campaign report outcome: " + report["outcome"])
        return 1 if report["outcome"] == "FAILED" else 0
    except (OSError, ValueError, KeyError, TypeError, AttributeError, r.Stop):
        print("Campaign report FAILED: missing, inconsistent or unsafe evidence.", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
