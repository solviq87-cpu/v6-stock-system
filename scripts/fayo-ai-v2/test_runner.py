import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import runner as r

DEV = "a" * 40
HEAD = "b" * 40
P = "V6_BO/src/core/market-data-evidence.js"
T = "V6_BO/tests/market-data.test.js"
ENV = {
    "GITHUB_REPOSITORY": r.REPO, "GITHUB_REF": "refs/heads/dev",
    "GITHUB_EVENT_NAME": "workflow_dispatch", "GITHUB_ACTOR": "solviq87-cpu",
    "GITHUB_TRIGGERING_ACTOR": "solviq87-cpu", "GITHUB_RUN_ATTEMPT": "1",
    "GITHUB_SHA": DEV, "GITHUB_RUN_ID": "123"
}

class PolicyTests(unittest.TestCase):
    def test_allowed_sources(self):
        for p in (P, "V6_BO/em.js", "V6_BO/scripts/multi-source-quote.js", "V6_BO/public/nova/market.js"):
            self.assertTrue(r.source_allowed(p), p)

    def test_reject_sensitive_and_unrelated_sources(self):
        for p in (".github/workflows/deploy.yml", "V6_BO/src/core/account.js", "V6_BO/src/server/auth.js", "V6_BO/src/core/deploy-gateway.js", "V6_BO/src/core/../private.js", "/V6_BO/em.js", "V6_BO/config.json", "V6_BO/src/core/x.py"):
            self.assertFalse(r.source_allowed(p), p)

    def test_existing_test_scope(self):
        self.assertTrue(r.test_allowed(T))
        self.assertFalse(r.test_allowed("V6_BO/tests/private-token.test.js"))
        self.assertFalse(r.test_allowed("V6_BO/src/core/x.test.js"))

    def test_exact_replacement(self):
        self.assertEqual(r.apply_edits("const value = 1;\n", [{"old":"value = 1","new":"value = 2"}]), "const value = 2;\n")

    def test_reject_missing_ambiguous_or_noop_anchors(self):
        for source, old, new in (("a a","a","b"),("a","b","c"),("a","a","a"),("a","","b")):
            with self.subTest(source=source, old=old):
                with self.assertRaises(r.Stop):
                    r.apply_edits(source,[{"old":old,"new":new}])

    def test_reject_added_privileged_access(self):
        for line in ("const key = process.env.KEY;", "const cp = require('child_process');", "fetch('https://example.invalid');"):
            with self.assertRaises(r.Stop):
                r.apply_edits("const x = 1;", [{"old":"const x = 1;","new":line}])

    def test_reject_credential_like_text(self):
        with self.assertRaises(r.Stop):
            r.clean_text("sk-" + "x" * 40)
        with self.assertRaises(r.Stop):
            r.clean_text("github_" + "pat_" + "x" * 40)

    def test_normal_risk_and_task_paths_are_not_credentials(self):
        paths = [
            "V6_BO/public/nova/risk-workbench-read-scope.mjs",
            "V6_BO/src/core/task-market-source-evidence.js",
            "V6_BO/tests/risk-workbench-read-scope.test.js",
        ]
        payload = {"candidates": [{"path": p, "bytes": 100} for p in paths],
                   "sources": {paths[0]: "const note = 'risk-workbench-read-scope';"}}
        r.check_model_data(payload, (), "unexpected credential detection")
        r.check_model_data(r.jsonbytes(payload).decode(), (), "unexpected serialized credential detection")
        self.assertEqual(r.clean_text(paths[0]), paths[0])

    def test_embedded_explicit_and_legacy_credentials_remain_blocked(self):
        values = [
            "prefix" + "sk-" + "proj-" + "x" * 40,
            "prefix" + "sk-" + "svcacct-" + "x" * 40,
            "prefix" + "sk-" + "admin-" + "x" * 40,
            "prefix" + "sk-" + "x" * 48,
            "path/" + "sk-" + "x" * 24 + ".js",
            "prefix" + "github_" + "pat_" + "x" * 40,
            "password = '" + "x" * 30 + "'",
        ]
        for value in values:
            with self.assertRaises(r.Stop):
                r.clean_text(value)
            with self.assertRaises(r.Stop):
                r.check_model_data({"nested": [{"source": value}]}, (), "blocked")

    def test_exact_active_credentials_checked_in_keys_and_values(self):
        credentials = ("offline-synthetic-key", "offline-synthetic-github")
        for value in ({credentials[0]: "value"}, {"nested": [credentials[1]]},
                      {"sources": {"normal.js": "const x = '" + credentials[0] + "';"}}):
            with self.assertRaisesRegex(r.Stop, "^blocked$"):
                r.check_model_data(value, credentials, "blocked")

    def test_model_request_allows_valid_paths_and_blocks_before_network(self):
        fixture_key = "offline-synthetic-model"
        fixture_gh = "offline-synthetic-git"
        response = {"status": "completed", "usage": {"input_tokens": 20, "output_tokens": 5},
                    "output": [{"type": "message", "content": [{"type": "output_text",
                               "text": '{"paths":[],"tests":[]}'}]}]}
        with tempfile.TemporaryDirectory() as tmp, patch.object(r, "OUT", Path(tmp)):
            budget = r.Budget(0.5, {})
            with patch.object(r.os.environ, "get", side_effect=[fixture_key, fixture_gh]), patch.object(r, "request", return_value=response) as request:
                self.assertEqual(budget.model("plan", {"candidates": [
                    {"path": "V6_BO/public/nova/risk-workbench-read-scope.mjs", "bytes": 100}
                ]}, r.PLAN_SCHEMA, 1000), {"paths": [], "tests": []})
                self.assertEqual(request.call_count, 1)
                self.assertEqual(len(budget.calls), 1)
            budget = r.Budget(0.5, {})
            with patch.object(r.os.environ, "get", side_effect=[fixture_key, fixture_gh]), patch.object(r, "request") as request:
                with self.assertRaisesRegex(r.Stop, "Credential-like content"):
                    budget.model("plan", {"task": fixture_gh}, r.PLAN_SCHEMA, 1000)
                request.assert_not_called()
                self.assertEqual(budget.calls, [])

    def test_model_output_rejects_active_credentials(self):
        key = "offline-synthetic-model"
        gh = "offline-synthetic-git"
        response = {"status": "completed", "usage": {"input_tokens": 20, "output_tokens": 5},
                    "output": [{"type": "message", "content": [{"type": "output_text",
                               "text": json.dumps({"paths": [gh], "tests": []})}]}]}
        with tempfile.TemporaryDirectory() as tmp, patch.object(r, "OUT", Path(tmp)):
            with patch.object(r.os.environ, "get", side_effect=[key, gh]), patch.object(r, "request", return_value=response):
                with self.assertRaisesRegex(r.Stop, "Credential-like model output"):
                    r.Budget(0.5, {}).model("plan", {"candidates": []}, r.PLAN_SCHEMA, 1000)

    def test_owner_and_ref_guard(self):
        with patch.dict(r.os.environ, ENV, clear=True):
            r.manual_guard()
        for k, v in (("GITHUB_ACTOR","other"),("GITHUB_REF","refs/heads/main"),("GITHUB_RUN_ATTEMPT","2"),("GITHUB_EVENT_NAME","pull_request"),("GITHUB_TRIGGERING_ACTOR","other")):
            with patch.dict(r.os.environ,{**ENV,k:v},clear=True):
                with self.assertRaises(r.Stop):
                    r.manual_guard()

    def test_budget_persist_and_cap(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(r, "OUT", Path(tmp)):
            budget = r.Budget(0.5, {})
            budget.reserve({"input":"small"}, 3000)
            budget.reserve({"input":"small"}, 1000)
            self.assertEqual(len(json.loads((Path(tmp)/"status.json").read_text())["calls"]), 2)
            with self.assertRaises(r.Stop):
                budget.reserve({"input":"small"}, 1000)
            budget = r.Budget(0.5,{})
            with self.assertRaises(r.Stop):
                budget.reserve({"input":"x" * 200000},12000)
            self.assertEqual(budget.calls, [])

    def test_conflicts_include_rename_and_second_page(self):
        rows = [{"filename":"V6_BO/src/core/f%d.js" % i} for i in range(100)]
        with patch.object(r,"gh",side_effect=[
            [{"number":727,"head":{"ref":"work/other"},"base":{"ref":"dev"}}],
            rows,[{"filename":P,"previous_filename":"old.js"}]
        ]) as gh:
            blocked, own = r.open_conflicts()
        self.assertIn(P,blocked)
        self.assertIn("old.js",blocked)
        self.assertEqual(len(blocked),102)
        self.assertEqual(gh.call_count,3)
        self.assertIsNone(own)

    def test_resume_only_own_draft(self):
        pr={"number":9,"head":{"ref":"ai-batch/123-1","repo":{"full_name":r.REPO}},"base":{"ref":"dev"},"draft":True}
        with patch.object(r,"gh",return_value=[pr]):
            self.assertEqual(r.open_conflicts("ai-batch/123-1"),(set(),9))
        with patch.object(r,"gh",return_value=[{**pr,"draft":False}]):
            with self.assertRaises(r.Stop):
                r.open_conflicts("ai-batch/123-1")

    def test_resume_rejects_divergence(self):
        self.assertEqual(r.resume_state(DEV,"","hash")[0],DEV)
        with patch.object(r,"get_ref",return_value=HEAD),patch.object(r,"gh",return_value={"status":"diverged","behind_by":1,"total_commits":2}):
            with self.assertRaises(r.Stop):
                r.resume_state(DEV,"ai-batch/123-1","hash")

    def test_proposal_identity_and_path(self):
        inp=("draft",5,"task","",[],"1.0")
        p={"version":2,"repo":r.REPO,"run_id":"123","attempt":"1","dev":DEV,"source_sha":DEV,
           "mode":"draft","resume":"","task_hash":r.digest(b"task"),"branch":"ai-batch/123-1",
           "selected":[P],"edits":[{"path":P,"before":r.blobsha(b"old"),"after":r.blobsha(b"new"),"content":"new"}],"tests":[T]}
        with patch.dict(r.os.environ,ENV,clear=True), patch.object(r,"env_inputs",return_value=inp):
            self.assertEqual(r.verify_proposal(p),p)
            for invalid in ({**p,"branch":"dev"}, {**p,"selected":[".github/workflows/deploy.yml"]}, {**p,"task_hash":"bad"}):
                with self.assertRaises(r.Stop):
                    r.verify_proposal(invalid)

if __name__ == "__main__":
    unittest.main()
