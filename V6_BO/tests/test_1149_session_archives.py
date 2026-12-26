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

    def test_isolated_learning_and_auction_files_only(self):
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp)
            data=root/'data'
            data.mkdir()
            for name in ('stats.json','auction_log.json','auction_snapshot.json','config.json','access.json','holdings.json','paper.json'):
                (root/name).write_text(json.dumps({'name':name}))
            for mode in ('import','am','pm'):
                target=root/mode
                target.mkdir()
                if mode=='pm':
                    (root/'stats.json').unlink()
                    (root/'stats.json').symlink_to(root/'access.json')
                    with self.assertRaises(OSError):
                        retain(data,target,isolated_run=True)
                    result=json.loads((target/'journal-index.json').read_text())
                    self.assertEqual(result['failed'],['research/stats.json'])
                else:
                    result=retain(data,target,isolated_run=mode=='am')
                paths={'research/auction_snapshot.json','research/auction_log.json','research/stats.json'} if mode=='am' else (
                    {'research/auction_snapshot.json','research/auction_log.json'} if mode=='pm' else set())
                self.assertEqual(set(result['files']),paths)
                self.assertEqual({str(f.relative_to(target)) for f in target.rglob('*.json')},paths|{'journal-index.json'})
                for path in paths:
                    self.assertEqual((target/path).read_bytes(),(root/Path(path).name).read_bytes())

    def test_optional_daily_history_is_explicit_and_separate_from_live_quotes(self):
        from unittest.mock import patch
        scripts=Path(__file__).resolve().parents[1]/'scripts'
        record=runpy.run_path(str(scripts/'verify-1149-next-session.py'))['record_prior_history']
        launch=runpy.run_path(str(scripts/'check-close-workbench.py'))['launch']
        with tempfile.TemporaryDirectory() as temp:
            work=Path(temp)
            history=work/'daily'
            history.mkdir(mode=0o700)
            daily=history/'600884.json'
            daily.write_bytes(b'{}')
            daily.chmod(0o600)
            selected=record(history,work)
            self.assertEqual(selected,history)
            self.assertFalse(json.loads((work/'prior-history.json').read_text())['liveQuote'])
            with patch('subprocess.Popen') as node, patch('shutil.copytree'), patch('shutil.copy'), patch.dict(
                    'os.environ',{'V6_CLOSE_HISTORY_DIR':'/wrong','V6_LOCAL_BREADTH_DIR':'/wrong'}):
                for explicit in [None,selected]:
                    launch(work,None,None,None,12345,intraday=True,prior_history=explicit)
                    env=node.call_args.kwargs['env']
                    self.assertEqual(env.get('V6_CLOSE_HISTORY_DIR'),str(history) if explicit else None)
                    self.assertNotIn('V6_LOCAL_BREADTH_DIR',env)
                    self.assertNotIn('V6_REVIEW_QUOTES_FILE',env)
            (history/'access.json').write_bytes(b'{}')
            self.assertIsNone(record(history,work))
            self.assertTrue((work/'prior-history.failed').exists())
            (history/'access.json').unlink()
            (history/'600885.json').symlink_to(daily)
            self.assertIsNone(record(history,work))
