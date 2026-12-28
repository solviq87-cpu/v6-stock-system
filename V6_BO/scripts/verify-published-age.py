"""MD15/16: separate actual captured receipts and an offline display replay."""
import hashlib,json,os,runpy
from pathlib import Path
from verify_brief58 import main,local_pair

here=Path(__file__).resolve()
source=Path(os.environ['FAYO_DATA_ROOT'])
trace=json.loads((source/'intraday112.json').read_text())
assert trace['live'] and not trace['errors']
observations=[x for x in trace['observations'] if x.get('snapshotVersion')]
a=observations[0]
assert a['market']['trading'] and a['market']['openDay']
batches=a['batches']
assert batches[0]['provider']=='eastmoney' and batches[0]['outcome']=='failed'
assert all(x['provider']=='tencent' and x['outcome']=='returned' for x in batches[1:])
file_name='opening112-'+str(a['stockSnapshotAt'])+'.json'
raw=(source/file_name).read_bytes()
sha=hashlib.sha256(raw).hexdigest()
rows=json.loads(raw)['rows']
assert len({x['code'] for x in rows})==len(rows)==a['listings']['expected']==5582
assert all(x['quoteSource']=='tencent' and x['tradeDate']==a['listings']['day'] and
           x['quoteAt']<=x['receivedAt']<=a['stockSnapshotAt'] and x['receivedAt']>=a['startedAt']
           and a['publishedAt']-x['quoteAt']<=600000 for x in rows)
before=sum(x['receivedAt']-x['quoteAt']>15000 for x in rows)
fresh=sum(a['publishedAt']-x['quoteAt']<=15000 for x in rows)
after=len(rows)-before-fresh
q=a['rosterQuality']
assert (before,after,fresh)==(q['beforeReceipt'],q['afterReceipt'],q['usableTime'])==(208,3062,2312)
assert a['base10m']['backupRecovered']==len(rows) and a['baseInputs']['missingSpeed']==len(rows)
screens=trace['batchScreens']
assert [s['width'] for s in screens]==[1440,390] and all(s['version']==a['snapshotVersion'] for s in screens)
prepare=runpy.run_path(str(here.with_name('verify-market-publication.py')))['prepare']
batch_screen=runpy.run_path(str(here.with_name('verify-1149-intraday.py')))['batch_screen']

def verify(browser,base,password,root):
    editor,_,token,*_=local_pair(browser,base,password)
    replay=[]
    for width in (1440,390):
        screen=batch_screen(editor,base,token,width,a,offline_replay=True)
        assert screen and '同时段有效 2312 · 收到时已超时 208 · 收到后至发布超时 3062' in screen['coverage']
        replay.append(screen)
    return dict(task=['MD15','MD16','MD13'],rawSha256=sha,liveStart=trace['start'],liveEnd=trace['end'],
                observations=observations,liveScreens=screens,unverified=trace['unverified'],
                offlineReplay=replay,continuousCoverageCertified=False)

if __name__=='__main__':
    main(verify,lambda launch:prepare(launch,dict(a,batchTimings=batches),sha,file_name))
