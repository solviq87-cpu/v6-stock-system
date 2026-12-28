"""Exercise the sampler on a stale publication. Never register as trading evidence."""
import json,runpy,hashlib
from pathlib import Path
from unittest.mock import patch
from verify_brief58 import main,local_pair

here=Path(__file__).parent
probe=runpy.run_path(str(here/'verify-1149-intraday.py'))
archive=runpy.run_path(str(here/'verify-1149-pools-core.py'))
sample=json.loads(archive['source'].read_bytes())
stamp=dict(stockSnapshotAt=sample['at'],publishedAt=sample['at'],snapshotVersion=sample['snapshotVersion'])

def exercise(browser,base,password,root):
    edit,_,token,*_=local_pair(browser,base,password)
    observations=[]
    (root/'wash-events').write_text('')
    sampler=probe['recompute_screen']
    with patch.dict(sampler.__globals__,clock=lambda:archive['clock']+60000):
        for width in (1440,390):
            for name,path in [('quant','quant-picks'),('auction','auction-resonance')]:
                assert sampler(edit,base,token,width,name,path,stamp,gaps=observations) is None
                obs=observations[-1]
                assert obs['width']==width
                if name=='auction':
                    assert obs['missingReceipt'] and '当日竞价证据不可用' in obs['displayedReason']
                    continue
                r=obs['postReceipt']
                raw=r['raw']
                assert r['sameBatch'] and r['sameCodes'] and len(r['records'])==50
                assert raw['count']==66 and raw['completeForScope'] is False
                assert raw['note'] in r['readout'] and '主动重算' in r['readout']
                prices={v['code']:v['price'] for v in r['records']}
                assert all(v['record']==prices[v['code']] and v['current'] is None for v in r['rendered'])
                layout=r['alternateLayout']
                assert layout['mode']=='same-page-resize' and layout['width']==1830-width
                assert layout['readout']==r['readout'] and layout['fieldComparisons']==r['fieldComparisons']
                assert len(layout['rendered'])==50 and all(v['record']==prices[v['code']] and v['current'] is None for v in layout['rendered'])
                json.dumps(r,allow_nan=False)
    assert not (root/'wash-events').read_text()
    return dict(live=False,physicalDevice=False,notifications=0,simulatedClock=archive['clock']+60000,
                sourceSha256=hashlib.sha256(archive['source'].read_bytes()).hexdigest(),observations=observations)

if __name__=='__main__':main(exercise,archive['prepare'])
