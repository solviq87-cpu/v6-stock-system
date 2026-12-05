"""Regression tests: plan dispositions, preservation and evidence-only reporting."""
import copy
import json
import tempfile
import unittest
from pathlib import Path

import campaign_report as e
import runner as r


DEV = "a" * 40
COMMIT = "c" * 40
RUN = "12345"
A = "V6_BO/src/core/market-one.js"
T = "V6_BO/tests/market-one.test.js"
BRANCH = "ai-batch/" + RUN + "-1"


def issue(category="BLOCKED"):
    return {"category": category, "task_ids": ["R01"], "paths": [A],
            "reason": "Review evidence.", "next_action": "Owner coordinates."}


class RoutingTest(unittest.TestCase):
    def test_zero_batch_dispositions_are_distinct(self):
        cases = [
            ([], "NO_WORK"),
            ([issue("NO_WORK")], "NO_WORK"),
            ([issue("BLOCKED")], "BLOCKED"),
            ([issue("LIVE_VALIDATION")], "BLOCKED"),
            ([issue("DEPLOY_AUTH")], "BLOCKED"),
            ([issue("UNMERGED")], "BLOCKED"),
            ([issue("UNSUPPORTED")], "UNSUPPORTED"),
            ([issue("NEW_FILES_OR_TESTS")], "UNSUPPORTED"),
        ]
        for issues, expected in cases:
            with self.subTest(issues=issues):
                self.assertEqual(e.disposition([], e.validate_issues(issues)), expected)

    def test_existing_completion_claim_is_not_verified_acceptance(self):
        issues = [issue("ALREADY_COMPLETED")]
        self.assertEqual(e.disposition([], issues), "BLOCKED")
        self.assertEqual(e.disposition([], issues, verified_complete=True), "ALREADY_COMPLETED")
        self.assertEqual(e.disposition([], [issue("BLOCKED")], verified_complete=True), "BLOCKED")

    def test_independent_eligible_work_can_coexist_with_blocked_requirements(self):
        self.assertEqual(e.disposition([{"paths": [A]}], [issue("DEPLOY_AUTH")]), "READY")

    def test_legacy_text_is_review_only(self):
        with self.assertRaises(r.Stop):
            e.validate_issues(["no evidence"])
        self.assertEqual(e.validate_issues(["no evidence"], legacy=True)[0]["category"],
                         "NEEDS_EVIDENCE")

    def test_issue_fields_and_paths_fail_closed(self):
        for overrides in [{"category": "invented"}, {"paths": ["../../bad"]},
                          {"task_ids": ["R01", "R01"]}, {"task_ids": ["invalid id"]},
                          {"paths": [A, A]}, {"reason": ""}]:
            with self.subTest(overrides=overrides), self.assertRaises(r.Stop):
                e.validate_issues([dict(issue(), **overrides)])

    def test_inventory_keeps_declared_total_separate_from_handoff_rows(self):
        text = "原始任务总数141\n| R01 | task |\n| R02 | task |\n| R01 | repeat |"
        inv = e.inventory(text)
        self.assertEqual(inv["declared_original_task_count"], 141)
        self.assertEqual(inv["explicit_table_ids"], ["R01", "R02"])
        self.assertTrue(inv["table_ids_are_not_a_proven_original_registry"])
        self.assertIsNone(e.inventory("some tasks")["declared_original_task_count"])
        self.assertIsNone(e.inventory("原始任务总数141\n原始任务总数142")["declared_original_task_count"])


class ReportTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.env = {"GITHUB_SHA": DEV, "GITHUB_RUN_ID": RUN, "MODE": "campaign",
                    "COUNT": "0", "PLAN_RESULT": "success", "PLAN_SHA": ""}
        self.plan_dir = self.root / "fayo-v3-plan"

    def save_plan(self, batches, issues):
        plan = {"version": 3, "dev": DEV, "run_id": RUN, "task_file": "docs/task.md",
                "master": "原始任务总数141\n| R01 | test |", "batches": batches,
                "unresolved": issues}
        r.save(self.plan_dir / "plan.json", plan)
        self.env["PLAN_SHA"] = r.digest((self.plan_dir / "plan.json").read_bytes())
        self.env["COUNT"] = str(len(batches))
        r.save(self.plan_dir / "status.json", {
            "state": "planned", "planned_batches": len(batches),
            "outcome": e.disposition(batches, issues),
            "calls": [{"reserved_usd": .25, "status": "completed"}]})
        r.save(self.plan_dir / "scope.json", {"blocked_path_count": 649,
               "eligible_source_count": 487})

    def save_slot(self, *, result="success", bad_digest=False):
        self.env["SLOT_01"] = result
        proposal_dir = self.root / "fayo-v3-proposal-1"
        r.save(proposal_dir / "status.json", {
            "state": "proposal-ready" if result == "success" else "no-changes",
            "calls": [{"reserved_usd": .1}, {"reserved_usd": .2}]})
        proposal = {"run_id": RUN, "dev": DEV, "branch": BRANCH, "selected": [A]}
        r.save(proposal_dir / "proposal.json", proposal)
        val = {"proposal_sha256": "bad" if bad_digest else r.digest((proposal_dir / "proposal.json").read_bytes()),
               "publishable": True, "full_ci": "not-run", "targeted_status": "pass",
               "syntax": {A: "pass"}, "tests": {T: "pass"}}
        r.save(self.root / "fayo-v3-validation-1" / "validation.json", val)
        r.save(self.root / "fayo-v3-receipt-1" / "receipt.json",
               {"branch": BRANCH, "batch_count": 1, "changed_paths": [A],
                "commit": COMMIT, "draft_pr": None})

    def test_zero_batch_blocked_report_preserves_unknown_acceptance(self):
        self.save_plan([], [issue("LIVE_VALIDATION")])
        report = e.report_evidence(self.root, self.env)
        self.assertEqual(report["outcome"], "BLOCKED")
        self.assertEqual(report["published_batches"], 0)
        self.assertIsNone(report["acceptance"]["verified_completed"])
        self.assertIsNone(report["acceptance"]["completion_percent"])
        self.assertTrue(report["acceptance"]["prior_acceptance_preserved"])
        self.assertEqual(report["original_inventory"]["declared_original_task_count"], 141)
        self.assertEqual(report["next_round"]["remaining"], [issue("LIVE_VALIDATION")])
        self.assertFalse(report["next_round"]["automatic_resume_allowed"])
        self.assertEqual(report["reserved_usd_recorded"], .25)

    def test_successful_slot_not_counted_as_full_task_acceptance(self):
        self.save_plan([{"paths": [A], "objective": "Review one"}], [issue("LIVE_VALIDATION")])
        self.save_slot()
        report = e.report_evidence(self.root, self.env)
        self.assertEqual(report["outcome"], "PARTIAL")
        self.assertEqual(report["published_batches"], 1)
        self.assertEqual(report["published_files"], [A])
        self.assertIsNone(report["acceptance"]["verified_completed"])
        self.assertEqual(report["acceptance"]["new_full_acceptances_verified_by_this_run"], 0)
        self.assertEqual(report["slots"][0]["commit"], COMMIT)
        self.assertIsNone(report["slots"][0]["draft_pr"])
        self.assertAlmostEqual(report["reserved_usd_recorded"], .55)
        self.assertEqual(report["next_round"]["successful_receipts"][0]["commit"], COMMIT)

    def test_zero_changes_is_explicit_unfinished_work_not_fake_publication(self):
        self.save_plan([{"paths": [A], "objective": "Review one"}], [])
        self.save_slot(result="failure")
        report = e.report_evidence(self.root, self.env)
        self.assertEqual(report["slots"][0]["outcome"], "NO_WORK")
        self.assertEqual(report["published_batches"], 0)
        self.assertEqual(report["outcome"], "PARTIAL")
        self.assertEqual(report["next_round"]["remaining"][0]["reason"], "NO_WORK")

    def test_reject_mismatched_validation_digest(self):
        self.save_plan([{"paths": [A], "objective": "Review one"}], [])
        self.save_slot(bad_digest=True)
        with self.assertRaises(r.Stop):
            e.report_evidence(self.root, self.env)

    def test_plan_identity_and_missing_receipts_fail_closed(self):
        self.save_plan([{"paths": [A], "objective": "Review one"}], [])
        self.env["SLOT_01"] = "success"
        with self.assertRaises((OSError, r.Stop)):
            e.report_evidence(self.root, self.env)
        self.env["PLAN_SHA"] = "invalid"
        with self.assertRaises(r.Stop):
            e.report_evidence(self.root, self.env)

    def test_registry_artifact_preserves_original_denominator_without_acceptance(self):
        self.save_plan([], [issue("LIVE_VALIDATION")])
        plan = json.loads((self.plan_dir / "plan.json").read_bytes())
        snap = {"state": "VERIFIED_ORIGINAL_REGISTRY", "dev": DEV, "task_file": plan["task_file"],
                "registry_commit": DEV, "manifest_blob_sha": COMMIT,
                "task_blob_sha": r.blobsha(plan["master"].encode()),
                "original_task_count": 1,
                "identities": [{"kind": "skill", "original_id": "openbb"}],
                "historical_ci": [{"current_full_acceptance": False, "status": "VERIFIED_HISTORICAL_CI"}],
                "full_acceptance_count": None, "completion_percent": None}
        plan["original_registry"] = snap
        r.save(self.plan_dir / "plan.json", plan)
        r.save(self.plan_dir / "registry.json", snap)
        status = json.loads((self.plan_dir / "status.json").read_bytes())
        status["registry_sha256"] = r.digest((self.plan_dir / "registry.json").read_bytes())
        r.save(self.plan_dir / "status.json", status)
        self.env["PLAN_SHA"] = r.digest((self.plan_dir / "plan.json").read_bytes())
        report = e.report_evidence(self.root, self.env)
        self.assertEqual(report["original_inventory"]["verified_original_task_count"], 1)
        self.assertIsNone(report["acceptance"]["completion_percent"])
        self.assertEqual(report["next_round"]["original_registry"], snap)
        (self.plan_dir / "registry.json").write_bytes(b"{}")
        with self.assertRaises(r.Stop):
            e.report_evidence(self.root, self.env)

    def test_failed_planner_not_reclassified_as_no_work(self):
        self.env["PLAN_RESULT"] = "failure"
        report = e.report_evidence(self.root, self.env)
        self.assertEqual(report["outcome"], "FAILED")
        self.assertFalse(report["budget_evidence_complete"])

    def test_dry_run_has_no_paid_calls(self):
        self.env["MODE"] = "dry-run"
        r.save(self.plan_dir / "status.json", {"state": "dry-run-complete", "calls": []})
        report = e.report_evidence(self.root, self.env)
        self.assertEqual(report["outcome"], "DRY_RUN")
        self.assertEqual(report["reserved_usd_recorded"], 0.0)
