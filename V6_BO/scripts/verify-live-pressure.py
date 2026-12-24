"""Read-only replay of actual research contention, including every returned batch."""
import hashlib,json,os,runpy,subprocess,sys
from pathlib import Path
from scan_receipt import check_version

root=Path(os.environ['FAYO_DATA_ROOT'])
here=Path(__file__).resolve()
check=runpy.run_path(str(here.with_name('verify-1149-intraday.py')))['scan_pressure']


def verify(trace):
    assert trace['live'] and trace['session']==['2026-12-22','morning-continuous-window']
    evidence=trace['evidence']
    sys8,sys12=evidence['SYS08'],evidence['SYS12']
    a,=[o for o in trace['observations'] if o.get('snapshotVersion')==sys12['snapshotVersion']]
    assert a['snapshotVersion']==sys8['snapshotVersion'] and a['rosterSha256']==sys8['rosterSha256']==sys12['rosterSha256']
    assert a['captureSession']['status']=='continuous' and sys8['listings']==a['listings']
    path=root/f"opening123-{a['stockSnapshotAt']}.json"
    version,quotes=check_version(root,path,a,trace)
    batches=[s['receipt'] for s in sys12['samples']]
    replay=check(dict(a,batchTimings=batches,batches=len(batches),errors=0))
    assert replay and all(sys12[k]==v for k,v in replay.items())
    assert all(b['screening']=='read' and b['admittedAtRead']==b['returned'] for b in batches)
    assert sum(b['returned'] for b in batches)==len(quotes)==a['listings']['expected']==5582
    assert [b['strategyReadAt'] for b in batches]==[b['strategyReadAt'] for b in a['batches'] if b['returned']]
    gates=json.loads(subprocess.check_output(['node','-e',"""
const {rows}=require(process.argv[1]),batches=JSON.parse(process.argv[2]),pub=Number(process.argv[3]);
const assert=require('node:assert/strict'),{quoteUseEligibility,baseQuoteEligibility}=require('./src/core/quote-observation-view');
const seen=new Set();let stale=0,lateRead=0;
for(const b of batches){
 const batch=rows.filter(q=>q.receivedAt===b.receivedAt);
 assert.equal(batch.length,b.returned);
 for(const q of batch){
  assert(!seen.has(q.code));seen.add(q.code);
  // Saved flags reflect publication. Never backdate them to grant earlier admission.
  assert(baseQuoteEligibility(q,pub).screeningEligible);
  for(const at of [b.strategyReadAt,pub]){
   if(at-q.quoteAt<=15000)continue;
   const gate=quoteUseEligibility(q,at);
   assert.equal(gate.canNotify,false);assert.equal(gate.canTrade,false);
   if(at===pub)stale++;else lateRead++;
  }
 }
}
assert.equal(seen.size,rows.length);
console.log(JSON.stringify({rows:rows.length,blockedAtPublication:stale,blockedAtFirstStrategyRead:lateRead}));
""",str(path),json.dumps(batches),str(a['publishedAt'])],cwd=here.parents[1]))
    assert gates['blockedAtPublication']==5582-a['rosterQuality']['usableTime']
    assert [p['width'] for p in trace['batchScreens']]==[1440,390]
    assert all(p['version']==a['snapshotVersion'] and '覆盖 5582' in p['coverage'] for p in trace['batchScreens'])
    assert not any(trace['poolScreens'].values())
    assert trace['poolGaps']['FD182'][-1]['width']==390
    assert trace['poolGaps']['FD182'][-1]['rows']==6 and trace['poolGaps']['FD182'][-1]['missing']==3
    assert trace['emptyPairedWindow']['count']<=trace['emptyPairedWindow']['batches']<=128
    assert trace['focusOverruns']['tencent']['maxMs']>10000
    second,=[o for o in trace['observations'] if o.get('snapshotVersion') and o!=a]
    saved,_=check_version(root,root/f"opening123-{second['stockSnapshotAt']}.json",second,trace)
    assert second['rosterSha256']==a['rosterSha256']
    assert all([v['version'] for v in group]==[a['snapshotVersion'],second['snapshotVersion']]
               for group in trace['poolGaps'].values())
    pair=next(s['providers'] for s in trace['focusSamples'] if
              all((s['providers'].get(k) or {}).get('pairedEmpty',0)>=7 for k in ('eastmoney','tencent')))
    return dict(version=version,pressure=replay,gateReplay=gates,pages=trace['batchScreens'],
                nextVersion=saved,pairedCheckpoint=pair)


if __name__=='__main__':
    raw=(root/'intraday123.json').read_bytes()
    trace=json.loads(raw)
    assert not trace['errors'] and not trace.get('partial')
    result=verify(trace)
    result.update(rawTraceSHA256=hashlib.sha256(raw).hexdigest(),start=trace['start'],end=trace['end'],
                  gaps=trace['poolGaps'],overruns=trace.get('focusOverruns'),empty=trace.get('emptyPairedWindow'),
                  physicalDevice=False)
    with Path(sys.argv[1]).open('x') as output:
        json.dump(result,output,indent=2,ensure_ascii=False)
        output.write('\n')
