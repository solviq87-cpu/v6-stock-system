"""Compare the original 12/22 archived close against independent Decimal checks.
Run with Python from V6_BO, passing the retained archive root. No remote calls.
"""
import hashlib,json,subprocess,sys
from collections import Counter
from decimal import Decimal as D,ROUND_HALF_UP

# Use the actual scan for the publication and reconciled source selection.
# Estimated TX amounts stay outside reportedHistory, not outside the strategy universe.
source=r"""
const path=require('path'),A=require('./analysis'),assert=require('node:assert/strict');
const {buildCloseScan,reportedHistory,selectHistory}=require('./src/core/close-market-scan');
const {localReviewContext}=require('./src/core/local-close-breadth');
const day='2026-12-22',now=Date.parse(day+'T22:50:00+08:00');
const data=process.argv[1]+'/close22/fayo-history';
const dirs=['close22/ths','auction152','frozen189'].map(p=>path.join(process.argv[1],p));
const scan=buildCloseScan(data,dirs,day,now,null,'2026-12-21');
assert.equal(scan.snapshotId,'41e22afc2b9320a0010e134e');
console.log(JSON.stringify({snapshot:scan.snapshotId,counts:scan.counts,rules:scan.ruleCoverage,hits:scan.items.map(x=>[x.code,x.hit.map(h=>h.id)])}));
const quotes=localReviewContext({marketClock:{trading:false},closeSession:{day,archiveOnlyRead:true}},data);
const excluded=[];
for(const q of quotes.observations()){
 if(!Number.isFinite(q.floatCap)||q.floatCap<40e8||A.isJunkName(q.name))continue;
 const code=q.code,reported=reportedHistory(scan,dirs,code);
 let rows=reported?.rows;
 if(!rows){
  let selected;
  try{selected=selectHistory(dirs,q,day,now);}
  catch(e){
   if(e.message!=='实报日线与独立收盘凭据不一致')throw e;
   excluded.push(code);continue;
  }
  if(!selected)continue;
  assert.equal(selected.k.src,'tx');
  rows=selected.k.rows;
 }
 const c=reported?.turnoverCheck;
 console.log(JSON.stringify([code,q.pct,c?.turnover??q.turnover,c?.selectedSource,rows.slice(-21).map(x=>[x.close,x.high,x.volume,x.turnover,x.ma5]),rows.at(-1).reportedVolumeShares,q.volume,q.volumeUnit]));
}
assert.deepEqual(excluded,['601988']);
"""
if not __debug__:raise RuntimeError('assertions required')
raw=subprocess.check_output(['node','-e',source,sys.argv[1]])
head,*rows=[json.loads(x,parse_float=D) for x in raw.splitlines()]
assert len(rows)==len(set(r[0] for r in rows))==head['counts']['evaluated']==2652
published=dict(head['hits'])
details={}
totals={i:Counter(hits=0,misses=0,unknown=0) for i in (2,3,4,6)}
diff=[]
for code,pct,turn,provider,bars,shares,qvol,unit in rows:
 assert len(bars)==21
 prev=bars[-6:-1]
 close,high,vol,_,ma5=bars[-1]
 mean=lambda n:sum(D(r[0]) for r in bars[-n:])/n
 avg5=ma5 or mean(5)
 turns=[r[3] for r in prev]
 ratio=(5*D(turn)/sum(turns)).quantize(D('.01'),rounding=ROUND_HALF_UP) if all(v and v>0 for v in turns) and provider!='tencent' else None
 v=[r[2] for r in prev if r[2]>0]
 checks={2:pct>0 and vol<prev[-1][2] and close*1000>=avg5*995,
 3:None if ratio is None else D('3.1')<pct<7 and D('.7')<=ratio<=D('1.92') and D('4.5')<turn<10,
 4:None if ratio is None else 3<pct<=5 and 5<turn<=10 and ratio>D('1.4'),
 6:None if not v else avg5>mean(10)>mean(20) and close>=max(r[1] for r in bars[:-1]) and vol*10*len(v)>sum(v)*13}
 if provider=='tencent':
  if not D('3.1')<pct<7:checks[3]=False
  if not 3<pct<=5:checks[4]=False
 details[code]=checks
 for i,value in checks.items():
  totals[i]['unknown' if value is None else 'hits' if value else 'misses']+=1
  if bool(value)!=(i in published.get(code,[])):diff.append([code,i,value])
assert not diff,diff
assert set(published)<=details.keys()
for i,total in totals.items():
 assert dict(id=i,**total)==head['rules'][i-1]
print(json.dumps(dict(snapshot=head['snapshot'],counts=head['counts'],rules=totals,
    sourceDay='2026-12-22',publishedMembershipMismatches=diff,live=False,quarantined=['601988'],
    inputHash=hashlib.sha256(raw).hexdigest(),outputHash=hashlib.sha256(json.dumps(details,sort_keys=True).encode()).hexdigest()),indent=2))
