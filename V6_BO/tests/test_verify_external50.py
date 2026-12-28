"""Regression for the disposable external-blocker verification."""
import importlib.util
from pathlib import Path
import tempfile
import unittest

SCRIPT = Path(__file__).resolve().parents[1] / "scripts/verify_external50.py"
SPEC = importlib.util.spec_from_file_location("verify_external50", SCRIPT)
VERIFY = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(VERIFY)


class ExternalBlockerVerification(unittest.TestCase):
    def test_report_preserves_all_original_external_tasks(self):
        report = VERIFY.report(VERIFY.VALIDATION, {})
        self.assertEqual(report["total"], 64)
        self.assertEqual(report["localEvidenceRows"], 0)
        self.assertEqual(len({row["id"] for row in report["rows"]}), 64)
        for row in report["rows"]:
            self.assertEqual(row["originalState"], 5)
            self.assertTrue(row["originalTask"] and row["outstanding"] and row["requiredAuthorization"])
            self.assertIsNone(row["evidence"]["localRun"])

    def test_disposable_http_routes_and_no_remote_delivery(self):
        with tempfile.TemporaryDirectory(prefix="fayo-external-test-") as directory:
            proof = VERIFY.verify(Path(directory))
        self.assertEqual(proof["RT036"]["postStatus"], 405)
        self.assertEqual(proof["RT095"]["postStatus"], 405)
        self.assertEqual(proof["RT039"]["concurrentValidVerificationSuccesses"], 1)
        self.assertFalse(proof["FD076"]["read"])
        self.assertFalse(proof["FN063"]["externalDelivery"])


if __name__ == "__main__":
    unittest.main()
