#!/usr/bin/env python3
"""Regression for corruption that the original structure-only verifier accepted."""
import hashlib,importlib.util,json,tempfile,unittest
from pathlib import Path
H=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location('fusionverify',H/'verify.py');v=importlib.util.module_from_spec(spec);spec.loader.exec_module(v)
class Maintenance(unittest.TestCase):
    def test_portable_manifest_and_corrupt_missing_extra_rejection(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);data=b'{"candidatePoolCount":0}\n';p=root/'observation.json';p.write_bytes(data)
            original={'baseline':v.m.BASE,'files':[{'path':p.name,'bytes':len(data),'sha256':hashlib.sha256(data).hexdigest()}]}
            manifest=root/'MANIFEST.json';manifest.write_text(json.dumps(original))
            self.assertEqual(v.verify_manifest(root),1) # No Git directory or full historical clone.
            p.write_bytes(data.replace(b':0',b':9')) # Same length, changed fact.
            with self.assertRaisesRegex(ValueError,'SHA256'): v.verify_manifest(root)
            p.unlink()
            with self.assertRaisesRegex(ValueError,'缺失'): v.verify_manifest(root)
            p.write_bytes(data);extra=root/'unlisted.json';extra.write_text('{}')
            with self.assertRaisesRegex(ValueError,'集合'): v.verify_manifest(root)
            extra.unlink();original['files'].append(dict(original['files'][0]));manifest.write_text(json.dumps(original))
            with self.assertRaisesRegex(ValueError,'重复'): v.verify_manifest(root)
    def test_unlisted_nested_manifest_is_evidence_not_root_metadata(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);(root/'MANIFEST.json').write_text(json.dumps({'baseline':v.m.BASE,'files':[]}))
            nested=root/'extra';nested.mkdir();(nested/'MANIFEST.json').write_text('{"unverified_fact":999}')
            with self.assertRaisesRegex(ValueError,'集合'): v.verify_manifest(root)
    def test_manifest_does_not_allow_external_paths(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);(root/'MANIFEST.json').write_text(json.dumps({'baseline':v.m.BASE,'files':[{'path':'../outside'}]}))
            with self.assertRaisesRegex(ValueError,'路径'): v.verify_manifest(root)
if __name__=='__main__': unittest.main()
