"""Check session boundaries without treating fixtures as live observations."""
import hashlib
import json
from pathlib import Path
import runpy
import tempfile
import unittest

retain=runpy.run_path(str(Path(__file__).resolve().parents[1]/'scripts/verify-1149-next-session.py'))['retain_journals']


class SessionArchives(unittest.TestCase):
    def test_isolated_am_pm(self):
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp)
            data=root/'data'
            data.mkdir()
            (data/'access.json').write_text('{}')
            paths=['daily-pick-research/2026-12-23/000001.json','fund-batch-archive/000001.json',
                   'auction-observations/2026-12-23/600797.json','signal-evidence/test.json']
            for name in paths:
                src=data/name
                src.parent.mkdir(parents=True)
                src.write_bytes(b'{"value":1}\n')
            for block in ('am','pm'):
                output=root/block
                output.mkdir()
                result=retain(data,output)
                self.assertEqual(result,json.loads((output/'journal-index.json').read_text()))
                self.assertEqual(result['absent'],['news-evidence'])
                self.assertEqual(set(result['files']),set(paths))
                for name in paths:
                    self.assertEqual(result['files'][name],hashlib.sha256((data/name).read_bytes()).hexdigest())
                self.assertFalse((output/'access.json').exists())
                (data/paths[0]).write_text('{}')
            self.assertNotEqual((root/'am'/paths[0]).read_bytes(),(root/'pm'/paths[0]).read_bytes())

    def test_bad_source_does_not_hide_other_journals(self):
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp)
            data=root/'data'
            output=root/'am'
            output.mkdir()
            (data/'fund-batch-archive').mkdir(parents=True)
            (data/'fund-batch-archive/test.json').write_text('{}')
            (data/'news-evidence').symlink_to(root,target_is_directory=True)
            with self.assertRaises(OSError):
                retain(data,output)
            result=json.loads((output/'journal-index.json').read_text())
            self.assertEqual(result['failed'],['news-evidence'])
            self.assertIn('fund-batch-archive/test.json',result['files'])
            self.assertFalse((output/'news-evidence').exists())
