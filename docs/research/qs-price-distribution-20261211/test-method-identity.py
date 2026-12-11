"""Historical-source compatibility controls; no market arithmetic/replay."""
import importlib.util,json,hashlib,unittest
from pathlib import Path
from unittest import mock
folder=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location('historical_distribution_verifier',folder/'verify.py')
v=importlib.util.module_from_spec(spec);spec.loader.exec_module(v)
result=json.loads((folder/'result.json').read_text())

class HistoricalMethodIdentity(unittest.TestCase):
    def test_original_git_source_survives_unrelated_current_file_changes(self):
        # A current working file must never substitute for the recorded method.
        with mock.patch.object(Path,'read_bytes',side_effect=AssertionError('current source was read')):
            self.assertEqual(v.verify_method_identity(result['methodSources']),v.HISTORICAL_METHOD_COMMIT)
            calendar=v.historical_blob('V6_BO/config/research-calendar-2026.json')
        self.assertEqual(hashlib.sha256(calendar).hexdigest(),result['sequenceGate']['calendarSha256'])

    def test_wrong_hash_or_incomplete_identity_cannot_be_relabelled(self):
        sources=dict(result['methodSources']);sources['evolution-research-statistics.js']='0'*64
        with self.assertRaisesRegex(ValueError,'historical JS implementation identity'):
            v.verify_method_identity(sources)
        sources.pop('close-sequence-research.js')
        with self.assertRaisesRegex(ValueError,'complete historical method identity'):
            v.verify_method_identity(sources)
        with self.assertRaisesRegex(ValueError,'outside fixed allowlist'):
            v.historical_blob('HEAD:unrelated')

    def test_missing_historical_object_has_no_current_file_fallback(self):
        with mock.patch.object(v.subprocess,'run',return_value=mock.Mock(returncode=128,stdout=b'')):
            with self.assertRaisesRegex(ValueError,'fixed historical Git object unavailable'):
                v.verify_method_identity(result['methodSources'])

if __name__=='__main__':unittest.main()
