"""Compare the original 12/22 archived close against independent Decimal checks.
Run with Python from V6_BO, passing the retained archive root and the two-role rank receipt. No remote calls.
"""
import hashlib,json,subprocess,sys
from pathlib import Path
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
assert.equal(scan.counts.evaluated,2652);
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
 console.log(JSON.stringify([code,q.pct,c?.turnover??q.turnover,c?.selectedSource,rows.slice(-90).map(x=>[x.close,x.high,x.volume,x.turnover,x.ma5,x.open,x.low,x.pct,x.date]),q.floatCap]));
}
assert.deepEqual(excluded,['601988']);
"""
if not __debug__:raise RuntimeError('assertions required')
raw=subprocess.check_output(['node','-e',source,sys.argv[1]])
head,*rows=[json.loads(x,parse_float=D) for x in raw.splitlines()]
assert len(rows)==len(set(r[0] for r in rows))==head['counts']['evaluated']==2652
published=dict(head['hits'])
# The verified sample has no sector membership. The unobserved roster
# members also prevent positive certification of a top-100 rank.
means={code:(D(turn)+bars[-2][3])/2 for code,_,turn,_,bars,_ in rows
       if bars[-2][8]=='2026-12-21' and bars[-2][3] is not None and 0<=bars[-2][3]<=100}
assert len(means)==head['counts']['marketTurnoverInputs']==1650
ranks={code:i for i,code in enumerate(sorted(means,key=means.get,reverse=True),1)}
assert head['counts']['roster']-len(ranks)>100

def profitable(bars):
 # Independently accumulate profitable mass in reverse chronological
 # order instead of decaying a price-bin map on each trading day.
 target=bars[-1][0]
 total=gain=D(0)
 remaining=D(1)
 for close,high,_,turn,_,opening,low,*_ in reversed(bars):
  if turn is None or turn<0:return None
  if not turn:continue
  fraction=max(D('.1'),min(100,D(turn)))/100
  center=(D(opening)+close+low+high)/4
  span=D(high)-low
  for j in range(21):
   point=low+span*j/20
   weight=(1-abs(center-point)/max(span,D('.01')))*fraction*remaining
   total+=weight
   if point.quantize(D('.01'),rounding=ROUND_HALF_UP)<target:gain+=weight
  remaining*=1-fraction
 return gain>=total*D('.7') if total else None

def first(code,pct,bars):
 if not 0<pct<=7 or any(r[7] is not None and r[7]<=0 for r in bars[-3:]):return False
 if ranks.get(code,0)>100:return False
 if len(bars)==90 and all(r[7] is not None for r in bars):
  threshold=D('19.7') if code.startswith(('30','68')) else D('29.7') if code.startswith(('4','8','92')) else D('9.7')
  if sum(r[7]>=threshold for r in bars)<2:return False
 return False if profitable(bars) is False else None

def fifth(cap,turn,bars):
 close=bars[-1][0]
 if cap>=50000000000 or turn<=3 or close<=D('2.5'):return False
 if len(bars)>=60 and close*60000<995*sum(b[0] for b in bars[-60:]):return False
 if sum(b[2] for b in bars[-3:])<=sum(b[2] for b in bars[-6:-3]):return False
 return None

details={}
totals={i:Counter(hits=0,misses=0,unknown=0) for i in range(1,7)}
diff=[]
for code,pct,turn,provider,bars,cap in rows:
 assert len(bars)>=21
 prev=bars[-6:-1]
 close,high,vol,_,ma5,*_=bars[-1]
 mean=lambda n:sum(D(r[0]) for r in bars[-n:])/n
 avg5=ma5 or mean(5)
 turns=[r[3] for r in prev]
 ratio=(5*D(turn)/sum(turns)).quantize(D('.01'),rounding=ROUND_HALF_UP) if all(v and v>0 for v in turns) and provider!='tencent' else None
 v=[r[2] for r in prev if r[2]>0]
 checks={1:first(code,pct,bars),5:fifth(cap,turn,bars),
 2:pct>0 and vol<prev[-1][2] and close*1000>=avg5*995,
 3:None if ratio is None else D('3.1')<pct<7 and D('.7')<=ratio<=D('1.92') and D('4.5')<turn<10,
 4:None if ratio is None else 3<pct<=5 and 5<turn<=10 and ratio>D('1.4'),
 6:None if not v else avg5>mean(10)>mean(20) and close>=max(r[1] for r in bars[-21:-1]) and vol*10*len(v)>sum(v)*13}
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
 assert dict(id=i,**total)==head['rules'][i-1],(i,total)
views=json.loads(Path(sys.argv[2]).read_bytes())
assert head['snapshot']==views['snapshot'] and head['counts']==views['counts'] and views['historicalOnly']
old=json.loads((Path(__file__).resolve().parents[2]/'docs/validation/fayo-1149-history199.json').read_bytes())['views']
checks=[]
assert {v['role'] for v in views['views']}=={'edit','view'}
for view in views['views']:
 prior=next(v for v in old['views'] if v['role']==view['role'])
 shown=view['rankRanges']
 assert shown.keys()==prior['rankRanges'].keys() and len(shown)==282
 assert all(view[k]==prior[k] for k in ('matches','scores','signals','pages','common','width'))
 assert all(span==[ranks[k],ranks[k]+head['counts']['roster']-len(ranks)] for k,span in shown.items())
 changes={k:[prior['rankRanges'][k],span] for k,span in shown.items() if prior['rankRanges'][k]!=span}
 checks.append(dict(role=view['role'],width=view['width'],compared=len(shown),changes=changes,
                    rowsHash=view['rowsHash'],rankHash=hashlib.sha256(json.dumps(shown,sort_keys=True).encode()).hexdigest()))
assert checks[0]['changes']==checks[1]['changes'] and checks[0]['rowsHash']==checks[1]['rowsHash']
print(json.dumps(dict(snapshot=head['snapshot'],counts=head['counts'],rules=totals,
    sourceDay='2026-12-22',rankChecks=checks,publishedMembershipMismatches=diff,live=False,quarantined=['601988'],
    inputHash=hashlib.sha256(raw).hexdigest(),outputHash=hashlib.sha256(json.dumps(details,sort_keys=True).encode()).hexdigest()),indent=2))
