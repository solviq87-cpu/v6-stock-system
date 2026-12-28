"""No network, synthetic times test dispatch only and never appear in a field receipt."""
import contextlib
import datetime as dt
import io
import json
import os
from pathlib import Path
import runpy
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch, Mock

SCRIPTS = Path(__file__).resolve().parents[1]/'scripts'
capture = runpy.run_path(str(SCRIPTS/'capture-opening-1228.py'))
intraday = runpy.run_path(str(SCRIPTS/'verify-1149-intraday.py'))
at, day = capture['at'], capture['DAY']


class Opening(unittest.TestCase):
    def setUp(self):
        # The live guard uses Shanghai civil time while the deadline uses
        # epoch seconds. Bind both clocks, including the pre-existing live
        # tests which must keep checking the legacy default after Dec 28.
        self.freeze(at(8, 40))

    def freeze(self, instant):
        class Frozen(dt.datetime):
            @classmethod
            def now(cls, tz=None):
                return cls.fromtimestamp(instant.timestamp(), tz)
        clock = patch.object(dt, 'datetime', Frozen)
        clock.start()
        self.addCleanup(clock.stop)
        epoch = patch.object(capture['time'], 'time', return_value=instant.timestamp())
        epoch.start()
        self.addCleanup(epoch.stop)

    def test_next_day_roster_budget_and_session_boundaries(self):
        target='2026-12-29'
        self.freeze(at(9,13,target))
        with tempfile.TemporaryDirectory() as w, patch.object(subprocess,'run',
                side_effect=subprocess.CalledProcessError(1, 'exchange', stderr=b'timed out')) as call:
            log=Mock()
            self.assertFalse(capture['roster_check'](Path(w),True,log,target))
            call.assert_called_once()
            self.assertEqual(call.call_args.kwargs['timeout'],60)
            log.assert_called_once_with(step='roster',failure='timed out',exit=1)
            self.freeze(at(9,14,target))
            self.assertFalse(capture['roster_check'](Path(w),True,log,target))
            call.assert_called_once()
            log.assert_called_with(step='roster',failure='preflight-window-ended')

    def test_target_day_dispatch_preserves_permission_and_clean_version_guards(self):
        target='2026-12-29'
        self.freeze(at(9,13,target))
        branch='integration/fayo-wb129-phoenix-20261226'
        session={'BRANCHES':[branch],'run':Mock(),'wait_until':Mock()}
        old=os.umask(0o077)
        self.addCleanup(os.umask,old)
        for dirty in ['changed','']:
            def git(*args):
                return {'rev-parse':'abc','status':dirty,'branch':branch}[args[0]]
            with tempfile.TemporaryDirectory() as w, patch.dict(os.environ), \
                    patch.object(sys,'argv',['capture',w,'--live','--day',target]), \
                    patch.object(subprocess,'check_output',return_value='node'), \
                    patch.object(subprocess,'run') as run, patch.object(runpy,'run_path',return_value=session), \
                    contextlib.redirect_stdout(io.StringIO()),contextlib.redirect_stderr(io.StringIO()), \
                    patch.dict(capture['main'].__globals__,git=git,permitted_sources=lambda:(),roster_check=Mock()) as g:
                with self.assertRaises(SystemExit) as error:
                    capture['main']()
                self.assertEqual(error.exception.code,2 if dirty else 3)
                self.assertFalse((Path(w)/target/'candidate.json').exists())
                self.assertFalse((Path(w)/day).exists())
                run.assert_not_called()
                session['run'].assert_not_called()
                session['wait_until'].assert_not_called()
                if dirty:
                    g['roster_check'].assert_not_called()
                else:
                    g['roster_check'].assert_called_once()
                    self.assertEqual(g['roster_check'].call_args.args[-1],target)
                    rows=[json.loads(s) for s in (Path(w)/target/'checks.jsonl').read_text().splitlines()]
                    self.assertTrue(all(row['at'].startswith(target+'T09:13:00') for row in rows))
                    self.assertEqual([r['step'] for r in rows if r.get('failure')=='permission-pending'],
                                     ['opening','continuous'])

    def test_live_rejects_the_old_default_on_the_new_day(self):
        self.freeze(at(9,13,'2026-12-29'))
        with tempfile.TemporaryDirectory() as w, patch.object(sys,'argv',
                ['capture',str(Path(w)/'archive'),'--live']), patch.object(subprocess,'check_output') as cmd:
            with self.assertRaises(SystemExit) as error:
                capture['main']()
            self.assertEqual(error.exception.code,2)
            cmd.assert_not_called()
            self.assertFalse((Path(w)/'archive').exists())

    def test_explicit_session_date_drives_market_clock(self):
        next_day='2026-12-29'
        self.assertEqual(at(9,25,next_day).isoformat(),'2026-12-29T09:25:00+08:00')
        with patch.object(capture['time'],'time',return_value=at(9,13,next_day).timestamp()):
            self.assertEqual(capture['preflight_seconds'](True,300,next_day),60)

    def test_explicit_session_date_reaches_continuous_runner(self):
        next_day='2026-12-29'
        calls=[]
        def run(block,date,work,*args):
            calls.append((block,date,*args))
            report=Path(work)/date/block/'report.json'
            report.parent.mkdir()
            report.write_text(json.dumps({'unverified':[]}))
        with tempfile.TemporaryDirectory() as w, \
                patch.object(capture['time'],'time',return_value=at(9,31,next_day).timestamp()), \
                patch.dict(capture['main'].__globals__,
                           permitted_sources=lambda:capture['QUOTES'],
                           ensure_version=Mock()):
            dest=Path(w)/next_day
            dest.mkdir()
            self.assertTrue(capture['capture_continuous'](
                {'run':run},Path(w),dest,'branch','sha',Mock(),next_day))
        self.assertEqual(calls[0][:2],('am',next_day))
        self.assertEqual(calls[0][3:5],(at(9,30,next_day),at(9,45,next_day)))

    def test_live_run_rejects_a_different_calendar_day_before_touching_state(self):
        with tempfile.TemporaryDirectory() as w, patch.object(sys,'argv',
                ['capture',str(Path(w)/'archive'),'--live','--day','2026-12-29']), \
                patch.object(subprocess,'check_output') as command:
            with self.assertRaises(SystemExit) as error:
                capture['main']()
            self.assertEqual(error.exception.code,2)
            command.assert_not_called()
            self.assertFalse((Path(w)/'archive').exists())

    def test_preflight_never_overruns_auction(self):
        with patch.object(capture['time'], 'time', return_value=at(9,13).timestamp()):
            self.assertEqual(capture['preflight_seconds'](True,300),60)
        with patch.object(capture['time'], 'time', return_value=at(9,14).timestamp()):
            self.assertEqual(capture['preflight_seconds'](True,300),0)

    def test_bse_scope_failure_is_identified_without_source_payload(self):
        logs = []
        error = subprocess.CalledProcessError(1, 'exchange', stderr=b'private-data: wrong BSE scope')
        with tempfile.TemporaryDirectory() as work, patch.object(subprocess, 'run', side_effect=error):
            self.assertFalse(capture['roster_check'](Path(work), False, lambda **row: logs.append(row)))
        self.assertEqual(logs, [dict(step='roster', failure='wrong BSE scope', exit=1)])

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

    def test_permission_rejects_pending_missing_mismatched_and_duplicate(self):
        grant=dict(id='tencent',adapter='public-quotes',upstream='tencent',access='enabled-private-research')
        with tempfile.TemporaryDirectory() as w, patch.dict(capture['main'].__globals__,HERE=Path(w)/'scripts'):
            folder=Path(w)/'config'
            folder.mkdir()
            path=folder/'data-source-catalog.json'
            self.assertEqual(capture['permitted_sources'](),())
            for rows,expected in [([grant],('tencent',)),([grant,grant],()),
                                  ([dict(grant,upstream='other')],()),([dict(grant,access='permission-pending')],())]:
                path.write_text(json.dumps(dict(scope='private-research',schemaVersion=1,sources=rows)))
                self.assertEqual(capture['permitted_sources'](),expected)

    def test_pending_never_calls_quote_or_session(self):
        branch='integration/fayo-wb129-phoenix-20261226'
        def git(*args):
            return {'rev-parse':'abc','status':'','branch':branch}[args[0]]
        session={'BRANCHES':[branch],'run':Mock(),'wait_until':Mock()}
        old=os.umask(0o077)
        self.addCleanup(os.umask,old)
        with tempfile.TemporaryDirectory() as w, patch.dict(os.environ), patch.object(sys,'argv',['capture',w,'--live']), \
                patch.object(capture['time'],'time',return_value=at(8,40).timestamp()), \
                patch.object(subprocess,'check_output',return_value='node'), patch.object(subprocess,'run') as run, \
                patch.object(runpy,'run_path',return_value=session), contextlib.redirect_stdout(io.StringIO()), \
                patch.dict(capture['main'].__globals__,git=git,permitted_sources=lambda:(),roster_check=Mock()) as g:
            with self.assertRaises(SystemExit) as error:
                capture['main']()
            self.assertEqual(error.exception.code,3)
            self.assertFalse((Path(w)/day/'candidate.json').exists())
            run.assert_not_called()
            session['run'].assert_not_called()
            session['wait_until'].assert_not_called()
            g['roster_check'].assert_called_once()

    def test_single_auction_source_cannot_start_paired_server(self):
        for provider in ('eastmoney','tencent'):
            call=Mock(return_value=True)
            run=Mock()
            logs=[]
            def log(**entry):
                logs.append(entry)
            with tempfile.TemporaryDirectory() as w, patch.dict(capture['main'].__globals__,
                    ensure_version=Mock(),permitted_sources=lambda:(provider,)), \
                    patch.object(capture['time'],'time',return_value=at(9,21).timestamp()):
                capture['capture_auction'](Path(w),'branch','sha',call,log)
                call.assert_called_once()
                ok=capture['capture_continuous']({'run':run},Path(w),Path(w),'branch','sha',log)
                self.assertFalse(ok)
                run.assert_not_called()
                self.assertEqual(set(logs[-1]['missing']),set(capture['QUOTES'])-{provider})

    def test_child_relaunch_uses_fresh_segment_and_stops_on_success(self):
        call=Mock(side_effect=[False,True])
        with tempfile.TemporaryDirectory() as w, patch.dict(capture['main'].__globals__,
                ensure_version=Mock(),permitted_sources=lambda:capture['QUOTES']), \
                patch.object(capture['time'],'sleep') as sleep, \
                patch.object(capture['time'],'time',return_value=at(9,18).timestamp()):
            capture['capture_auction'](Path(w),'branch','sha',call,Mock())
            sleep.assert_called_once_with(3)
            self.assertEqual(call.call_count,2)
            self.assertEqual(call.call_args_list[0].args[1][2],'opening.jsonl')
            self.assertEqual(call.call_args_list[0].args[1][-1],day)
            self.assertRegex(call.call_args_list[1].args[1][2],r'^opening-\d{19}\.jsonl$')
            self.assertEqual(call.call_args_list[1].args[1][-1],day)

    def test_socket_failure_does_not_claim_or_duplicate_continuous_session(self):
        import socket
        runner=runpy.run_path(str(SCRIPTS/'verify-1149-next-session.py'))
        run=Mock(wraps=runner['run'])
        with tempfile.TemporaryDirectory() as w, patch.dict(capture['main'].__globals__,
                ensure_version=Mock(),permitted_sources=lambda:capture['QUOTES']), \
                patch.object(capture['time'],'sleep') as sleep, \
                patch.object(capture['time'],'time',return_value=at(9,31).timestamp()), \
                patch.object(socket,'socket',side_effect=PermissionError):
            dest=Path(w)/day
            dest.mkdir()
            args=({'run':run},Path(w),dest,'branch','sha',Mock())
            with self.assertRaises(PermissionError):
                capture['capture_continuous'](*args)
            self.assertEqual(run.call_count,3)
            self.assertEqual([c.args[0] for c in sleep.call_args_list],[3,10])
            self.assertFalse((dest/'am').exists())
            def reserve(*args):
                (dest/'am').mkdir()
                raise PermissionError
            run.side_effect=reserve
            with self.assertRaises(PermissionError):
                capture['capture_continuous'](*args)
            self.assertEqual(run.call_count,4)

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
                patch.object(runpy,'run_path',return_value=session), patch.dict(capture['main'].__globals__,git=git,permitted_sources=lambda:capture['QUOTES']), \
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
            self.assertRegex(run.call_args.args[0][2],r'^opening-\d{19}\.jsonl$')
            self.assertEqual(run.call_args.args[0][-1],day)
            self.assertTrue(run.call_args.kwargs['pass_fds'])


if __name__=='__main__':
    unittest.main()
