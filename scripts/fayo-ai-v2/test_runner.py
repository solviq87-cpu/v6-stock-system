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
