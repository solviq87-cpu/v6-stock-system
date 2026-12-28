"""Offline fixtures for retention and publication boundaries. Never live receipts."""
import datetime as dt
import hashlib
import json
from pathlib import Path
import runpy
import subprocess
import tempfile
import unittest
from unittest.mock import patch

SCRIPTS=Path(__file__).resolve().parents[1]/'scripts'
retain=runpy.run_path(str(SCRIPTS/'verify-1149-next-session.py'))['retain_journals']
DAY='2026-12-25'


class RosterCapture(unittest.TestCase):
    def setUp(self):
        temp=tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root=Path(temp.name)
        self.source=self.root/'data/exchange-roster'/DAY
        self.source.mkdir(parents=True)
        self.out=self.root/'am'
        self.out.mkdir()
        self.raw=json.dumps(dict(day=DAY,sources=[dict(label='sse-main')],securities={})).encode()
        self.digest=hashlib.sha256(self.raw).hexdigest()
        (self.source/'roster.json').write_bytes(self.raw)
        (self.source/'sse-main.gz').write_bytes(b'fixture-only')

    def archive(self):
        return retain(self.root/'data',self.out,isolated_run=True,day=DAY)

    def test_only_offline_verified_receipted_files(self):
        (self.source/'unrelated.gz').touch()
        def verify(stage,day):
            self.assertEqual(day,DAY)
            self.assertEqual((stage/'roster.json').read_bytes(),self.raw)
            self.assertEqual((stage/'sse-main.gz').read_bytes(),b'fixture-only')
        with patch.object(runpy,'run_path',return_value={'verified_archive':verify}):
            index=self.archive()
        self.assertEqual(len(index['files']),2)
        self.assertEqual(index['files']['exchange-roster/'+DAY+'/roster.json'],self.digest)
        self.assertFalse((self.out/'exchange-roster'/DAY/'unrelated.gz').exists())

    def test_corruption_and_symlink_never_published(self):
        with self.assertRaises(OSError):
            self.archive()
        self.assertFalse((self.out/'exchange-roster'/DAY).exists())
        self.out=self.root/'pm'
        self.out.mkdir()
        raw=self.source/'sse-main.gz'
        raw.unlink()
        raw.symlink_to(self.source/'roster.json')
        with self.assertRaises(OSError):
            self.archive()
        self.assertFalse((self.out/'exchange-roster'/DAY).exists())

    def test_different_session_digest_never_accepted(self):
        (self.out/'report.json').write_text(json.dumps(dict(observations=[
            dict(stockSnapshotAt=1,base10m={},rosterSha256='a'*64)])))
        with patch.object(runpy,'run_path',return_value={'verified_archive':lambda *_:None}):
            with self.assertRaises(OSError):
                self.archive()
        index=json.loads((self.out/'journal-index.json').read_text())
        self.assertEqual(index['failed'],['exchange-roster/'+DAY])

    def test_only_unpublished_preopen_samples_can_be_excluded(self):
        start=int(dt.datetime.fromisoformat(DAY+'T09:30:00+08:00').timestamp()*1000)
        pre,am='pre-open-or-auction-window','morning-continuous-window'
        snapshot=dict(at=start+3,rows=[])
        version=hashlib.sha256(json.dumps(snapshot,separators=(',',':')).encode()).hexdigest()
        (self.out/'snapshot.json').write_text(json.dumps(dict(snapshot,snapshotVersion=version)))
        before=dict(startedAt=start-5,stockSnapshotAt=start-3,publishedAt=start-2,at=start,
            base10m=None,snapshotVersion='b'*64,captureSession=dict(status='outside',startWindow=pre,endWindow=pre))
        crossed=dict(before,stockSnapshotAt=start,publishedAt=start+1,at=start+1,snapshotVersion='c'*64,
                     captureSession=dict(status='crossed',startWindow=pre,endWindow=am))
        current=dict(startedAt=start+2,stockSnapshotAt=start+3,publishedAt=start+4,at=start+5,
            base10m=dict(eligible=0),snapshotVersion=version,rosterSha256=self.digest,listings=dict(day=DAY),
            baseInputs=dict(missingSpeed=0),rosterQuality=dict(beforeReceipt=0,afterReceipt=0,usableTime=0))
        def run(first=before,second=crossed,publication=version):
            report=dict(live=True,start=start,end=start+6,session=[DAY,am],focusSamples=[],
                        observations=[first,second,current],publications=[dict(version=publication)])
            path=self.out/'report.json'
            path.write_text(json.dumps(report))
            return subprocess.run(['node',str(SCRIPTS/'verify-focus-publication.cjs'),str(path),
                str(self.source/'roster.json'),str(self.out/'snapshot.json')],capture_output=True)
        audit=json.loads(run().stdout)
        self.assertEqual([s['snapshotVersion'] for s in audit['scans']],[version])
        self.assertEqual(len(audit['excluded']),2)
        self.assertNotEqual(run(second=dict(crossed,startedAt=start)).returncode,0)
        self.assertNotEqual(run(first=dict(before,base10m={})).returncode,0)
        self.assertNotEqual(run(publication=before['snapshotVersion']).returncode,0)
        (self.source/'roster.json').write_bytes(self.raw+b' ')
        self.assertNotEqual(run().returncode,0)
