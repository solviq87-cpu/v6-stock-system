"""Offline regression tests for the campaign adapter."""
import copy
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import orchestrator as c
import runner as r


A = "V6_BO/src/core/market-one.js"
B = "V6_BO/src/core/market-two.js"
D = "a" * 40
PLAN_HASH = "b" * 64
INPUT = {"mode": "campaign", "task": "Public market documentation",
         "batch_size": "5", "max_batches": "5", "batch_budget_usd": "1.0",
         "total_budget_usd": "6.0", "task_file": ""}
PLAN = {"batches": [{"objective": "first scope", "paths": [A]},
                    {"objective": "second scope", "paths": [B]}],
        "unresolved": ["Independent review remains required."]}


class CampaignTest(unittest.TestCase):
    def test_reservation_caps_and_defaults(self):
        for budget, total, maximum, expected in [
            ("1.0", "6.0", "5", 5), ("2.0", "3.0", "10", 1),
            ("0.5", "3.0", "10", 4), ("2.0", "21.0", "10", 10),
            ("1.0", "11.0", "3", 3)]:
            cfg = c.settings(dict(INPUT, batch_budget_usd=budget,
                                  total_budget_usd=total, max_batches=maximum))
            self.assertEqual(cfg["slots"], expected)
            self.assertLessEqual(c.PLAN_LIMIT + cfg["slots"] * cfg["per_batch"],
                                 cfg["total"])

    def test_reject_unknown_budget_and_invalid_inputs(self):
        for changes in [
            {"total_budget_usd": "100"}, {"batch_size": "99"},
            {"max_batches": "30"}, {"mode": "preview"},
            {"task": "x" * 6001}, {"task": ""},
            {"task": "", "task_file": "../secret.txt"},
            {"task": "both", "task_file": "docs/fayo-ai-v3/tasks/a.md"}]:
            with self.subTest(changes=changes), self.assertRaises(r.Stop):
                c.settings(dict(INPUT, **changes))

    def test_public_task_file_and_zero_cost_discovery_inputs(self):
        cfg = c.settings(dict(INPUT, task="", task_file="docs/fayo-ai-v3/tasks/a.md"))
        self.assertTrue(cfg["task_file"])
        self.assertEqual(c.settings(dict(INPUT, mode="dry-run", task=""))["mode"], "dry-run")

    def test_valid_ordered_plan_and_scope(self):
        cfg = c.settings(INPUT)
        candidates = {A: {"size": 100}, B: {"size": 200}}
        self.assertEqual(c.check_batches(copy.deepcopy(PLAN), cfg, candidates), PLAN)
        self.assertEqual(c.check_batches({"batches": [], "unresolved": ["No eligible work"]},
                                         cfg, candidates)["batches"], [])

    def test_reject_duplicate_protected_missing_and_oversized_files(self):
        cfg = c.settings(INPUT)
        for paths in [[A], [".github/workflows/test.yml"], ["V6_BO/src/core/not-found.js"],
                      ["V6_BO/src/core/credential-store.js"], [B, B], []]:
            invalid = copy.deepcopy(PLAN)
            invalid["batches"][1]["paths"] = paths
            with self.subTest(paths=paths), self.assertRaises(r.Stop):
                c.check_batches(invalid, cfg, {A: {"size": 100}, B: {"size": 100}})
        oversized = {"batches": [{"objective": "large", "paths": [A, B]}], "unresolved": []}
        with self.assertRaises(r.Stop):
            c.check_batches(oversized, cfg, {A: {"size": r.MAX_BATCH_BYTES},
                                             B: {"size": 1}})

    def test_reject_excess_slots_and_objective_length(self):
        cfg = c.settings(dict(INPUT, max_batches="3"))
        too_many = {"batches": [{"objective": "work", "paths": ["V6_BO/src/core/f%d.js" % i]}
                                for i in range(4)], "unresolved": []}
        with self.assertRaises(r.Stop):
            c.check_batches(too_many, cfg)
        invalid = copy.deepcopy(PLAN)
        invalid["batches"][0]["objective"] = "x" * 1501
        with self.assertRaises(r.Stop):
            c.check_batches(invalid, cfg)

    def test_same_checkpoint_identity_and_distinct_scopes(self):
        p = dict(PLAN, run_id="123", count=5, per_batch=1.0)
        first = c.batch_inputs(p, 1, PLAN_HASH)
        second = c.batch_inputs(p, 2, PLAN_HASH)
        self.assertEqual(first[2], second[2])
        self.assertEqual(first[3], "")
        self.assertEqual(second[3], "ai-batch/123-1")
        self.assertEqual(first[4], [A])
        self.assertEqual(second[4], [B])

    def test_reject_incomplete_scope_or_wrong_checkpoint(self):
        p = dict(PLAN, per_batch=1.0)
        proposal = {"selected": [B], "edits": [{"path": B}],
                    "prior": {"batch_count": 1, "changed_paths": [A]},
                    "calls": [{"status": "completed", "reserved_usd": .2},
                              {"status": "completed", "reserved_usd": .3}],
                    "reserved_usd": .5}
        with patch.object(r, "verify_proposal"):
            self.assertEqual(c.check_proposal(p, 2, proposal), proposal)
            for changes in [{"edits": []}, {"selected": [A]},
                            {"prior": {"batch_count": 0, "changed_paths": []}},
                            {"prior": {"batch_count": 1, "changed_paths": [B]}},
                            {"reserved_usd": 2.0},
                            {"calls": [{"status": "sent-or-unknown", "reserved_usd": .1}]}]:
                with self.subTest(changes=changes), self.assertRaises(r.Stop):
                    c.check_proposal(p, 2, dict(proposal, **changes))

    def test_plan_digest_and_dispatch_identity(self):
        cfg = c.settings(INPUT)
        p = dict(PLAN, version=3, dev=D, run_id="123", task_file="",
                 master=cfg["task"], count=cfg["count"], slots=cfg["slots"],
                 per_batch=cfg["per_batch"], total=cfg["total"],
                 planner_calls=[{"status": "completed", "reserved_usd": .4}])
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp) / "plan.json"
            r.save(path, p)
            env = {"CAMPAIGN_PLAN_SHA": r.digest(path.read_bytes()),
                   "CAMPAIGN_SLOT": "2", "GITHUB_SHA": D, "GITHUB_RUN_ID": "123"}
            with patch.object(c, "PLAN", path), patch.dict(os.environ, env, clear=True):
                self.assertEqual(c.load_plan(cfg), (p, 2))
                with self.assertRaises(r.Stop):
                    c.load_plan(dict(cfg, task="different"))
                os.environ["CAMPAIGN_SLOT"] = "3"
                with self.assertRaises(r.Stop):
                    c.load_plan(cfg)
                os.environ["CAMPAIGN_SLOT"] = "1"
                path.write_bytes(path.read_bytes() + b"\n")
                with self.assertRaises(r.Stop):
                    c.load_plan(cfg)

    def test_empty_generation_preserves_prior_work_and_stops_explicitly(self):
        for state in ("no-work", "no-changes"):
            with self.subTest(state=state), patch.object(r, "load", return_value={"state": state}) as load, patch.object(r, "summary") as summary, patch.object(c, "check_proposal") as check:
                with self.assertRaisesRegex(r.Stop, "Campaign slot 2: " + state):
                    c.generated_proposal({}, 2)
                load.assert_called_once_with(r.OUT / "status.json")
                check.assert_not_called()
                self.assertIn("not complete", summary.call_args.args[0])
                self.assertIn("Earlier validated commits are preserved", summary.call_args.args[0])

    def test_generation_status_must_be_ready_before_proposal(self):
        for state in ("discovered", "failed", None):
            with self.subTest(state=state), patch.object(r, "load", return_value={"state": state}) as load, patch.object(c, "check_proposal") as check:
                with self.assertRaisesRegex(r.Stop, "did not reach proposal-ready"):
                    c.generated_proposal({}, 1)
                load.assert_called_once_with(r.OUT / "status.json")
                check.assert_not_called()

    def test_generation_ready_still_requires_exact_proposal_validation(self):
        proposal = {"selected": [A]}
        with patch.object(r, "load", side_effect=[{"state": "proposal-ready"}, proposal]) as load, patch.object(c, "check_proposal", return_value=proposal) as check:
            self.assertEqual(c.generated_proposal(PLAN, 1), proposal)
            self.assertEqual(load.call_count, 2)
            check.assert_called_once_with(PLAN, 1, proposal)

    def test_planning_context_includes_screened_scope_and_existing_tests(self):
        cfg = c.settings(INPUT)
        test_ok = "V6_BO/tests/market-one.test.js"
        test_blocked = "V6_BO/tests/market-two.test.js"
        test_large = "V6_BO/tests/market-large.test.js"
        entries = {A: {"size": 100}, B: {"size": 200},
                   test_ok: {"size": 300}, test_blocked: {"size": 400},
                   test_large: {"size": r.MAX_FILE_BYTES + 1}}
        context = c.planning_context("select eligible sources", cfg, {A: entries[A]},
                                     entries, {B, test_blocked})
        self.assertEqual(context["candidates"], [{"path": A, "bytes": 100}])
        self.assertEqual(context["existing_test_paths"], [test_ok])
        self.assertEqual(context["candidate_scope"]["blocked_path_count"], 2)
        self.assertTrue(context["candidate_scope"]["open_pr_conflicts_excluded_at_scan"])
        self.assertTrue(context["candidate_scope"]["conflicts_rechecked_before_publication"])
        self.assertTrue(context["candidate_scope"]["actual_source_and_test_validation_deferred_to_batch"])

    def test_planning_context_rejects_blocked_source_in_candidate_index(self):
        cfg = c.settings(INPUT)
        with self.assertRaisesRegex(r.Stop, "blocked path"):
            c.planning_context("task", cfg, {A: {"size": 20}}, {}, {A})

    def test_planner_receives_actual_filtered_candidates_and_workflow_boundaries(self):
        cfg = c.settings(INPUT)
        test_ok = "V6_BO/tests/market-one.test.js"
        result = {"batches": [{"objective": "Improve comment", "paths": [A]}], "unresolved": []}
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            with patch.dict(os.environ, {"GITHUB_SHA": D, "GITHUB_RUN_ID": "123",
                            "GITHUB_OUTPUT": str(root / "output")}, clear=True), \
                 patch.object(c, "config", return_value=cfg), \
                 patch.object(c, "PLAN_DIR", root), patch.object(c, "PLAN", root / "plan.json"), \
                 patch.object(r, "OUT", root), patch.object(r, "manual_guard"), \
                 patch.object(r, "get_ref", return_value=D), \
                 patch.object(r, "tree_index", return_value={A: {"size": 20}, B: {"size": 30},
                              test_ok: {"size": 40}}), \
                 patch.object(r, "open_conflicts", return_value=({B}, None)), \
                 patch.object(r, "summary"), patch.object(r.Budget, "model", return_value=result) as model:
                c.plan()
                instructions, payload = model.call_args.args[:2]
                self.assertIn("already screened by the runner", instructions)
                self.assertIn("workflow operations", instructions)
                self.assertEqual(payload["candidates"], [{"path": A, "bytes": 20}])
                self.assertEqual(payload["existing_test_paths"], [test_ok])
                self.assertEqual(payload["candidate_scope"]["blocked_path_count"], 1)
                self.assertEqual(json.loads((root / "plan.json").read_bytes())["batches"], result["batches"])

    def test_dry_run_never_calls_model(self):
        cfg = c.settings(dict(INPUT, mode="dry-run", task=""))
        with tempfile.TemporaryDirectory() as temp, patch.dict(os.environ, {"GITHUB_SHA": D}), \
             patch.object(c, "PLAN_DIR", Path(temp)), patch.object(r, "OUT", Path(temp)), \
             patch.object(r, "manual_guard"), patch.object(c, "config", return_value=cfg), \
             patch.object(r, "get_ref", return_value=D), \
             patch.object(r, "tree_index", return_value={A: {"size": 20}, B: {"size": 20}}), \
             patch.object(r, "open_conflicts", return_value=({B}, None)), \
             patch.object(r, "summary"), patch.object(r.Budget, "model") as model:
            c.plan()
            model.assert_not_called()
            status = json.loads((Path(temp) / "status.json").read_bytes())
            self.assertEqual(status["state"], "dry-run-complete")
            self.assertEqual(status["candidate_files"], 1)
            self.assertEqual(status["calls"], [])
