"""No network, synthetic times test dispatch only and never appear in a field receipt."""
import contextlib
import io
import json
import os
from pathlib import Path
import runpy
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

SCRIPTS = Path(__file__).resolve().parents[1]/'scripts'
capture = runpy.run_path(str(SCRIPTS/'capture-opening-1228.py'))
intraday = runpy.run_path(str(SCRIPTS/'verify-1149-intraday.py'))
at, day = capture['at'], capture['DAY']


class Opening(unittest.TestCase):
    def test_preflight_never_overruns_auction(self):
        with patch.object(capture['time'], 'time', return_value=at(9,13).timestamp()):
            self.assertEqual(capture['preflight_seconds'](True,300),60)
        with patch.object(capture['time'], 'time', return_value=at(9,14).timestamp()):
            self.assertEqual(capture['preflight_seconds'](True,300),0)

    def test_stale_and_broken_roster_are_not_a_fatal_auction_error(self):
        logs=[]
        stale=subprocess.CalledProcessError(1,'exchange',stderr=b'private-data: stale SZSE report')
        with tempfile.TemporaryDirectory() as work, patch.object(subprocess,'run',side_effect=[stale,None]) as run:
            for _ in range(2):
                self.assertFalse(capture['roster_check'](Path(work),False,lambda **row:logs.append(row)))
            self.assertIn('--recover',run.call_args.args[0])
            self.assertEqual(logs[0]['failure'],'stale SZSE report')
            self.assertEqual(logs[1]['failure'],'FileNotFoundError')
            self.assertNotIn('private-data',str(logs))

    def test_future_roster_never_seeded(self):
        with tempfile.TemporaryDirectory() as work, patch.object(subprocess,'run') as run:
            path=Path(work)/day
            path.mkdir()
            (path/'roster.json').write_text(json.dumps(dict(receivedAt=10**15)))
            with self.assertRaisesRegex(ValueError,'时点'):
                intraday['seed_roster'](Path(work),Path(work)/'server',day)
            run.assert_not_called()

    def test_restart_retains_truncated_segment_and_does_not_duplicate_continuous_run(self):
        branch='integration/fayo-wb129-phoenix-20261226'
        def git(*args):
            return {'rev-parse':'abc','status':'','branch':branch}[args[0]]
        def continuous(block,date,work,*args):
            dest=work/date/block
            dest.mkdir()
            (dest/'report.json').write_text('{"unverified":["MD14"]}')
        session={'BRANCHES':[branch],'wait_until':lambda _:None,'run':continuous}
        old=os.umask(0o077)
        self.addCleanup(os.umask,old)
        with tempfile.TemporaryDirectory() as w, patch.dict(os.environ), patch.object(sys,'argv',['capture',w,'--live']), \
                patch.object(capture['time'],'time',return_value=at(9,21).timestamp()), \
                patch.object(subprocess,'check_output',return_value='node'), patch.object(subprocess,'run') as run, \
                patch.object(runpy,'run_path',return_value=session), patch.dict(capture['main'].__globals__,git=git), \
                contextlib.redirect_stdout(io.StringIO()),contextlib.redirect_stderr(io.StringIO()):
            folder=Path(w)/day
            folder.mkdir()
            original=folder/'opening.jsonl'
            original.write_bytes(b'partial')
            capture['main']()
            with self.assertRaises(SystemExit):
                capture['main']()
            self.assertEqual(original.read_bytes(),b'partial')
            run.assert_called_once()
            self.assertRegex(run.call_args.args[0][-1],r'^opening-\d{19}\.jsonl$')
            self.assertTrue(run.call_args.kwargs['pass_fds'])


if __name__=='__main__':
    unittest.main()
