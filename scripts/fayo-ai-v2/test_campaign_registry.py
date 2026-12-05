"""Original registry identity and historical CI boundary tests."""
import copy
import json
import unittest
from unittest.mock import patch

import campaign_registry as g
import campaign_report as e
import runner as r


DEV = "a" * 40
OLD = "b" * 40
TASK = "docs/fayo-ai-v3/tasks/closure.md"
MASTER = "原管理盘=1项技能+1项治理+2条联动=4"
TASK_BLOB = r.blobsha(MASTER.encode())
SOURCES = {
    "skill": '{"candidates":[{"id":"openbb"}]}',
    "governance": '{"items":[{"id":7}]}',
    "linkage": "| L01 | first |\n| L02 | second |\n\n## historical\n| L01 | repeat |\n"
}
REF = {"run_id": 123, "workflow": "V6 CI", "head_sha": OLD}
MANIFEST = {"version": 1, "task_file": TASK, "task_blob_sha": TASK_BLOB,
            "registry_commit": OLD,
            "registry_sources": [
                {"kind": k, "path": g.SOURCES[k], "blob_sha": r.blobsha(v.encode()),
                 "count": 2 if k == "linkage" else 1}
                for k, v in SOURCES.items()],
            "historical_runs": [REF]}


class RegistryTest(unittest.TestCase):
    def test_safe_manifest_location(self):
        self.assertEqual(g.manifest_path(TASK), "docs/fayo-ai-v3/ledgers/closure.json")
        for path in ("", "../closure.md", "docs/fayo-ai-v3/tasks/../closure.md",
                     "V6_BO/config/closure.md"):
            self.assertIsNone(g.manifest_path(path))

    def test_original_ids_and_historical_table_not_double_counted(self):
        self.assertEqual(g.source_ids("skill", SOURCES["skill"]),
                         [{"kind": "skill", "original_id": "openbb"}])
        self.assertEqual(g.source_ids("governance", SOURCES["governance"]),
                         [{"kind": "governance", "original_id": 7}])
        self.assertEqual(g.source_ids("linkage", SOURCES["linkage"]),
                         [{"kind": "linkage", "original_id": "L01"},
                          {"kind": "linkage", "original_id": "L02"}])
        self.assertEqual(e.inventory(MASTER)["declared_original_task_count"], 4)

    def test_duplicate_or_invalid_original_id_stops_registry(self):
        with self.assertRaises(r.Stop):
            g.source_ids("linkage", "| L01 | a |\n| L01 | b |")
        with self.assertRaises(r.Stop):
            g.source_ids("governance", '{"items":[{"id":true}]}')
        with self.assertRaises(r.Stop):
            g.source_ids("skill", '{"candidates":[{"id":"../bad"}]}')

    def test_manifest_bound_to_exact_task_and_allowlisted_sources(self):
        self.assertEqual(g.checked_manifest(copy.deepcopy(MANIFEST), TASK, TASK_BLOB), MANIFEST)
        with self.assertRaises(r.Stop):
            g.checked_manifest(MANIFEST, TASK, DEV)
        for update in [{"path": "private/config.json"}, {"count": 0}, {"kind": "unknown"}]:
            bad = copy.deepcopy(MANIFEST)
            bad["registry_sources"][0].update(update)
            with self.assertRaises(r.Stop):
                g.checked_manifest(bad, TASK, TASK_BLOB)

    def test_historical_ci_identity_required(self):
        response = {"id": 123, "name": "V6 CI", "head_sha": OLD,
                    "repository": {"full_name": r.REPO}, "event": "pull_request",
                    "status": "completed", "conclusion": "success"}
        with patch.object(r, "gh", return_value=response):
            result = g.historical_receipt(REF)
            self.assertEqual(result["status"], "VERIFIED_HISTORICAL_CI")
            self.assertFalse(result["current_full_acceptance"])
        for change in [{"head_sha": DEV}, {"conclusion": "failure"},
                       {"repository": {"full_name": "another/repo"}}]:
            with patch.object(r, "gh", return_value=dict(response, **change)):
                self.assertEqual(g.historical_receipt(REF)["status"], "UNVERIFIED")

    def test_snapshot_imports_ids_not_current_acceptance(self):
        manifest_blob = r.blobsha(r.jsonbytes(MANIFEST))
        entries = {TASK: {"sha": TASK_BLOB}, g.manifest_path(TASK): {"sha": manifest_blob}}
        old_entries = {g.SOURCES[k]: {"sha": r.blobsha(v.encode())} for k, v in SOURCES.items()}
        content_by_sha = {r.blobsha(v.encode()): v for v in SOURCES.values()}
        content_by_sha[manifest_blob] = json.dumps(MANIFEST)
        with patch.object(r, "tree_index", return_value=old_entries), \
             patch.object(r, "read_blob", side_effect=lambda entry, limit: content_by_sha[entry["sha"]]), \
             patch.object(g, "historical_receipt", return_value={**REF, "status": "VERIFIED_HISTORICAL_CI",
                                                                 "current_full_acceptance": False}):
            result = g.snapshot(TASK, entries, DEV)
        self.assertEqual(result["state"], "VERIFIED_ORIGINAL_REGISTRY")
        self.assertEqual(result["original_task_count"], 4)
        self.assertIsNone(result["full_acceptance_count"])
        self.assertIsNone(result["completion_percent"])
        self.assertEqual(g.checked_snapshot(result, {"dev": DEV, "task_file": TASK,
                                                     "master": MASTER}), result)
        with self.assertRaises(r.Stop):
            g.checked_snapshot(result, {"dev": DEV, "task_file": TASK,
                                        "master": "altered"})
        with self.assertRaises(r.Stop):
            g.checked_snapshot(dict(result, full_acceptance_count=4),
                               {"dev": DEV, "task_file": TASK, "master": MASTER})

    def test_missing_or_stale_registry_does_not_invent_counts(self):
        self.assertIsNone(g.snapshot(TASK, {}, DEV))
        entries = {TASK: {"sha": DEV}, g.manifest_path(TASK): {"sha": OLD}}
        with patch.object(r, "read_blob", return_value=json.dumps(MANIFEST)), \
             patch.object(r, "tree_index") as tree:
            result = g.snapshot(TASK, entries, DEV)
            tree.assert_not_called()
        self.assertEqual(result["state"], "REGISTRY_UNVERIFIED")
        self.assertIsNone(result["original_task_count"])
        self.assertIsNone(result["full_acceptance_count"])
