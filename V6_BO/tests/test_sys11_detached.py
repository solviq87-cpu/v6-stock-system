"""Offline checks only. Never start a market collector or count fixtures as acceptance."""
import datetime as dt
import json
import runpy
import tempfile
import unittest
from pathlib import Path
from zoneinfo import ZoneInfo

helpers=runpy.run_path(str(Path(__file__).resolve().parents[1]/'scripts/verify-sys11-detached.py'))
zone=ZoneInfo('Asia/Shanghai')
day='2026-12-24'


def at(h,m):
    return int(dt.datetime(2026,12,24,h,m,tzinfo=zone).timestamp()*1000)


class Detached(unittest.TestCase):
    def test_only_fresh_public_revisions(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d)
            for i,(quote,revision,public,recorded) in enumerate([
                (11,2,True,12),(10,2,True,12),(11,1,True,12),(11,2,False,12),
                (11,2,True,21),(13,2,True,12),(None,3,True,14)]):
                row=dict(code=str(i),revision=revision,publicMarketDiscovery=public,lastAcceptedQuoteAt=quote)
                record=dict(recordedAt=recorded,evidence=dict(inputs=dict(metrics=dict(opportunityRadar=row))))
                (root/f'{i}.json').write_text(json.dumps(record))
            self.assertEqual([r['code'] for r in helpers['tracking'](root,10,20)],['0'])

    def test_only_current_persisted_review(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d)
            def read(date,time,items):
                (root/'review.json').write_text(json.dumps(dict(date=date,time=time,items=items)))
                return helpers['review_file'](root,day,at(14,44),at(15,55),zone)
            rows=[dict(code='000001')]
            self.assertIsNone(read('20261223','15:32:10',rows))
            self.assertIsNone(read('20261224','14:58:11',rows))
            self.assertIsNone(read('20261224','15:56:03',rows))
            self.assertIsNone(read('20261224','15:32:00',[]))
            self.assertEqual(read('20261224','15:41:44',rows)[1]['codes'],['000001'])

    def test_both_reopened_views_match_files(self):
        view=dict(version='b',renderedVersion='b',snapshotAt=at(14,51),startedAt=at(14,50),
                  publishedAt=at(14,52),renderedTime='快照 2026-12-24 14:51:00.000',
                  reviewDay='20261224',reviewTime='15:32:00',reviewCaption=day,renderedCodes=['000001'])
        out=dict(day=day,closedAt=at(14,44),observedThrough=at(15,40),before=[dict(version='a')]*2,
                 tracking=[dict(code='001234')],scan=dict(version='b',receivedAfterClose=1,at=at(14,51)),
                 review=dict(time='15:32:00',codes=['000001']))
        gaps=lambda:helpers['gaps'](out,zone)
        self.assertIn('reopen',gaps())
        out['after']=[dict(view,width=w) for w in (1440,390)]
        self.assertEqual(gaps(),[])
        for key,val in [('renderedVersion','a'),('startedAt',None),('startedAt',at(14,40)),
                        ('publishedAt',at(15,41)),('renderedTime','')]:
            out['after'][1]=dict(view,width=390)|{key:val}
            self.assertEqual(gaps(),['scan'])
        out['after'][1]=dict(view,width=390,renderedCodes=[])
        self.assertEqual(gaps(),['review'])
        out.pop('review')
        out.pop('tracking')
        self.assertEqual(gaps(),['tracking','review'])
