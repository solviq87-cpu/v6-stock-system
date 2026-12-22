"""Read the original 10:20 / 10:30 receipts offline. No provider or production reads."""
from pathlib import Path
from verify_brief58 import main,local_pair
import hashlib,json,os,runpy,subprocess

here=Path(__file__).resolve()
root=Path(os.environ['FAYO_DATA_ROOT'])
intraday=runpy.run_path(str(here.with_name('verify-1149-intraday.py')))
trace=json.loads((root/'intraday115.json').read_bytes())
assert trace['live'] and not trace['errors'] and trace['session']==['2026-12-22','morning-continuous-window']
samples=[x for x in trace['observations'] if x.get('snapshotVersion')]
assert len(samples)==2
versions=[]
for a in samples:
    path=root/('opening115-'+str(a['stockSnapshotAt'])+'.json')
    raw=path.read_bytes()
    rows=json.loads(raw)['rows']
    subprocess.run(['node','-e',"""
const assert=require('node:assert/strict'),r=require('./src/server/exchange-roster').readRoster(process.argv[1],'2026-12-22');
const data=require(process.argv[2]);
assert(r.identity.verifiedMembership);
assert.equal(r.sha256,process.argv[3]);
assert.equal(require('./src/server/market-snapshot-runtime').snapshotVersionOf(data),process.argv[4]);
assert.equal(data.snapshotVersion,process.argv[4]);
assert.equal(+process.argv[5],r.receivedAt);
assert.equal(r.codes.size,5582);
assert(data.rows.every(q=>r.codes.has(q.code)));
""",str(root/'roster'),str(path),a['rosterSha256'],a['snapshotVersion'],str(a['listings']['receivedAt'])],cwd=here.parents[1],check=True)
    assert len(rows)==len(set(q['code'] for q in rows))==a['listings']['covered']
    assert all(q['quoteSource']=='tencent' and q['tradeDate']==a['listings']['day'] and q['quoteAt']<=q['receivedAt']<=a['stockSnapshotAt']
               and a['startedAt']<=q['receivedAt'] and q['speed'] is None for q in rows)
    saved=next(r['receipt'] for r in trace['storageChanges'] if r['receipt'].get('status')=='normal'
               and r['receipt']['consumerVersion']==a['snapshotVersion'])
    assert saved['persistedVersion']==saved['consumerVersion'] and saved['acceptedRows']==len(rows)
    assert saved['lastAttemptAt']<=a['startedAt']<=saved['lastSaveAttemptAt']==a['stockSnapshotAt']<=saved['lastSaveSuccessAt']<=a['publishedAt']
    versions.append(dict(sha256=hashlib.sha256(raw).hexdigest(),sample=a,storage=saved))
assert samples[0]['rosterSha256']==samples[1]['rosterSha256']
assert versions[1]['storage']['lastAttemptAt']-versions[0]['storage']['lastAttemptAt']==600000
assert samples[1]['batches'][-1]['outcome']=='admission-held'
recheck=dict(evidence={})
for checkpoint in trace['focusSamples']:
    intraday['update_focus_evidence'](recheck,checkpoint['providers'],trace['evidence'].get('MD36'))
assert 'MD36' not in recheck['evidence'] and recheck['focusOverruns']['tencent']['maxMs']>10000
sample=trace['evidence']['FD182']
q,=sample['quotes']
assert sample['version']==a['snapshotVersion'] and q['publishedAt']==a['stockSnapshotAt']
assert q['quoteAt']<=q['receivedAt']<=q['publishedAt']<=sample['at']<=q['quoteAt']+15000
actual=next(row for row in rows if row['code']==q['code'])
assert all(q[k]==actual[k] for k in ('price','pct','amount','quoteSource','volume','volumeUnit','tradeDate','quoteAt','receivedAt','priceBasis'))
assert q['volumeShares']==q['volume']*100 and q['volumeUnit']=='lots'
assert q['canTrade'] is q['canNotify'] is q['verifiedLive'] is False

def verify(browser,base,password,directory):
    editor,_,token,*_=local_pair(browser,base,password)
    editor.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
    editor.goto(base+'/',wait_until='domcontentloaded')
    editor.locator('#identityName').filter(has_text='当前会话').wait_for()
    result=editor.evaluate("""({sample,market})=>{
        const quote=sample.quotes[0],snapshotVersion=sample.version,publishedAt=quote.publishedAt;
        const state={marketClock:market,dashboard:{snapshotVersion,observedAt:publishedAt}};
        const row={code:quote.code,currentCardObservation:{quote,snapshotVersion,publishedAt}};
        return [sample.at,quote.quoteAt+15000,quote.quoteAt+15001].map(t=>window.TianShuAPI.poolObservation(row,state,false,t));
    }""",dict(sample=sample,market=a['market']))
    assert all('19.81' in item['text'] and item['deadline']==q['quoteAt']+15001 for item in result[:2])
    assert '超过15秒' in result[-1]['text']
    return dict(start=trace['start'],end=trace['end'],versions=versions,storageChanges=trace['storageChanges'],
        focusOverruns=recheck['focusOverruns'],scheduler='before-change',rawTraceSHA256=hashlib.sha256((root/'intraday115.json').read_bytes()).hexdigest(),
        FD182=sample,projectionReplay=result,fullPoolPageVerified=False,unverified=sorted(set(trace['unverified'])|{'MD36','FD182'}))

if __name__=='__main__':main(verify)
