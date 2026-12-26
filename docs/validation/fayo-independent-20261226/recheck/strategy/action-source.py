"""Cross-check independent receipts in private storage. Retain only event identifiers, counts, hashes and first local observation times."""
from pathlib import Path
from hashlib import sha256
from decimal import Decimal
from datetime import datetime
import os,json,sys
if not __debug__:raise RuntimeError('Enable assertions')
C=Path(sys.argv[1]);D=Path(os.environ['FAYO_PRIVATE']);O=Path(sys.argv[2])
read=lambda p:json.loads(p.read_bytes())
f=C/'docs/validation/fayo-wb122-real-market-input-20261225.json'
assert sha256(f.read_bytes()).hexdigest()=='0f46bfe8afa7c0b72eb5c8e6a05e205039d5fbe149c3a897b36566f8bb40ebe6'
W=read(f)
dates=W['tradeDates'];split=W['splitDay'];start=split-60;first=split-80
assert dates[first]=='2026-03-23' and dates[start]=='2026-04-21'
def cents(x):
 n=Decimal(str(x))*100
 assert n.to_integral()==n
 return int(n)
def raw(p,c):
 m=read(D/(p+c+'.meta'))
 b=(D/(p+c+'.json')).read_bytes()
 assert len(b)==m['bytes'] and sha256(b).hexdigest()==m['sha256'] and m['http']=='200'
 assert c in m['url'] and datetime.fromisoformat(m['knownAt']).date().isoformat()>dates[-1]
 receipts.append(dict(symbol=c,part=p,**m))
 return json.loads(b.decode('gb18030' if p!='tencent'else'utf8'))
receipts=[];symbols=[];events=[];nonactions=[];differences=[]
for s in W['stocks']:
 c=s['symbol'];pair=('sh' if c.startswith('6')else 'sz')+c
 tencent=raw('tencent',c)['data'][pair]['day']
 a,b=(raw(p,c)[0] for p in ['early','sohu'])
 for chunk in [a,b]:assert chunk['code']=='cn_'+c and chunk['status']==0
 early,later=a['hq'],b['hq']
 assert early[0][0]==later[-1][0]=='2026-06-01'
 assert early[0]==later[-1] or early[0][0:10]==later[-1][0:10]
 q={v[0]:v for v in tencent};z={v[0]:v for v in later+early}
 assert len(q)==len(tencent) and len(z)==len(later)+len(early)-1
 assert sorted(z)==dates[first-1:] and sorted(q)==dates[-180:]
 for i,d in enumerate(dates[first:],first):
  r=s['bars'][i];w=[cents(r[k]) for k in ('open','high','low','close')]
  assert d==r['date'] and r['volume']>0
  sohu=[cents(z[d][k]) for k in [1,6,5,2]]
  assert sohu==w,(d,c)
  if d in q:
   assert w==[cents(q[d][k]) for k in [1,3,4,2]],(d,c)
  change=cents(z[d][2])-cents(z[d][3])-cents(z[dates[i-1]][2])
  marked=d in q and len(q[d])>6
  if marked:
   x=q[d][6];assert x['cqr']==d and x['djr']==dates[i-1]
   assert change!=0 and x.get('fh_sh')
   amount=Decimal(x['fh_sh'])/10
   events.append(dict(symbol=c,day=d,bookDay=dates[i-1],beforeReporting=i<split,independentNonzeroReferenceChange=True,simpleCashVsReferenceWithinHalfFen=abs(change+100*amount)<=Decimal('.500000001')))
   differences.append(dict(symbol=c,day=d,referenceChangeFen=change,cashPerShare=str(amount)))
  elif change:
   nonactions.append(dict(symbol=c,day=d,unexplainedChange=True))
 symbols.append(dict(code=c,wholeReportAllThree=len(dates)-split,allTargetWindowsAllThree=len(dates)-start,allFactorInputsTwo=len(dates)-first,events=sum(r['symbol']==c for r in events)))
result=dict(source='WB122 archive, Tencent unadjusted trading-day line + corporate-action annotations, Sohu unadjusted daily and reported daily net change. All downloaded after historical cutoff.',symbols=symbols,receipts=receipts,events=sorted(events,key=lambda x:x['day']),unexpectedBreaks=nonactions,reportOhlcMatched3=(len(dates)-split)*len(symbols),targetOhlcMatched3=(len(dates)-start)*len(symbols),factorInputOhlcMatched2=(len(dates)-first)*len(symbols),exDatesInReport=sum(not r['beforeReporting']for r in events),noInference='A nonzero reference change paired with a matching ex-date is a warning, never an authenticated complete action registry or a basis for a cash fill. Trading volume is not interchanged.')
(O/'action-source.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n')
(D/'action-diff.json').write_text(json.dumps(differences,indent=2))
print(len(events),nonactions,[e for e in events if not e['simpleCashVsReferenceWithinHalfFen']])
