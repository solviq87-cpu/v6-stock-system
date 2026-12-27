"""Rebuild cash, open holdings, realized profits and drawdown on every dated leg. No gross return is promoted."""
from collections import defaultdict
from decimal import Decimal as D,ROUND_HALF_UP
from pathlib import Path
import os,sys,tempfile,subprocess,hashlib,json
assert __debug__
root,prior=[Path(p).resolve()for p in sys.argv[1:3]];here=Path(__file__).resolve().parent
pin='54040488e65584a4ce80c9a1e77ad3088028864d';base='aa526144453b477752f72deb06c00f3418e3e3d7'
env={'PATH':os.environ['PATH'],'TZ':'UTC','GIT_OPTIONAL_LOCKS':'0','GIT_NO_LAZY_FETCH':'1'}
def git(c,*args):return subprocess.check_output(['git','-C',c,*args],env=env)
def H(b):return hashlib.sha256(b).hexdigest()
def digest(v):return H(json.dumps(v,separators=(',',':')).encode())
def j(p):return json.loads(p.read_bytes())
R='V6_BO/src/core/';entry=R+'wb129-research-evidence.cjs'
source='docs/validation/fayo-wb122-real-market-input-20261225.json'
meta=[entry,source]+[R+v for v in ('total-taskbook-closure-runtime.cjs','taskbook-real-verification-runtime.cjs','daily-pick-review.js','paper-order-lifecycle.js','a-share-price-limit.js')]
meta+=['V6_BO/src/strategy/kline-bar-validation.js']
sources={}
for d,h in [(root,pin),(prior,base)]:
 assert git(d,'rev-parse','HEAD').decode().strip()==h and not git(d,'diff','--name-only',h,'--',*meta)
assert git(root,'diff','--name-only',base,pin,'--',*meta).decode().splitlines()==[entry]
for p in meta:sources[p]=H((root/p).read_bytes())
old=H((prior/entry).read_bytes());assert old!=sources[entry]
summary=j(here.parent/'head-aa52/summary.json');costs=j(here.parent/'settlement/costs.json')
assert sources[source]==summary['input']
with tempfile.TemporaryDirectory(prefix='stress-')as t:
 env2=env|{'HOME':t,'TMPDIR':t,'LOCAL_AUDIT_PIPE':'yes'}
 q=json.loads(subprocess.check_output(['node','--require',here.parent/'head-522f/offline.cjs',here/'probe.cjs',root,prior],cwd=t,env=env2))
raw=j(root/source);days=raw['tradeDates'][raw['splitDay']:]
bars={(s['symbol'],b['date']):b for s in raw['stocks']for b in s['bars']}
assert len(days)==109 and len(bars)==24*389
def fen(value):
 x=D(str(value))*100
 assert x==x.to_integral_value()
 return int(x)
def bp(cents,rate):return (cents*rate+5000)//10000
def drawdown(eq):
 if not eq or None in eq:return None
 peak=eq[0];worst=D(0)
 for x in eq:
  peak=max(x,peak);worst=max(worst,D(peak-x)/peak)
 return float((worst*100).quantize(D('.0001'),rounding=ROUND_HALF_UP))
def money(x):return None if x is None else x/100
def check(label,record,problem=None):
 book=record['book'];fills=book['fillsDetail'];trades=book['closedTradeDetails']
 assert book['feeBps']==8 and book['sellTaxBps']==5 and book['holdDays']==3
 assert len(fills)==book['totalFills']==book['buyFills']+book['sellFills']
 assert len(trades)==book['closedTrades']==book['sellFills']
 if problem is None:
  mode,arm=label.split('.');prev=costs[mode][arm]
  assert record['baseDigests']=={'fills':prev['digestOriginalFills'],'closed':prev['digestClosed'],'daily':summary['arms'][label]['hashDaily']}
 assert [r['day']for r in book['equityCurve']]==days
 byDay=defaultdict(list);ids=set();sales={}
 for f in fills:
  assert f['tradeId']not in ids and f['tradingDay']in days and f['code'].isdigit()
  assert f['simulated']and f['side']in ('BUY','SELL')and f['quantity']>0 and f['quantity']%100==0
  byDay[f['tradingDay']].append(f);ids.add(f['tradeId'])
 for closed in trades:
  assert closed['sellTradeId']not in sales and closed['buyDay']<closed['sellDay']
  sales[closed['sellTradeId']]=closed
 out={'fills':len(fills),'closed':len(trades),'open':book['openPositionsAtEnd'],'days':len(days),'ledgerDigests':record['baseDigests'],'runs':[]}
 for current,previous in zip(record['current'],record['previous'],strict=True):
  m=current['multiple'];assert previous['multiple']==m
  cash=fen(book['initialCash']);low=cash;allFees=pairedFees=allTax=closedNet=0
  positions={};curve=[];charged=[];paired=[];unpriced=[]
  for day in days:
   for f in byDay[day]:
    key=f['tradeId'];symbol=f['code'];n=f['quantity'];sell=f['side']=='SELL'
    price=fen(bars[(symbol,day)]['open']);amount=price*n
    assert fen(f['amount'])==amount and abs(f['price']*100-price)<1e-7
    assert not problem or (symbol,day)!=problem
    assert fen(f['fee'])==bp(amount,8)+(bp(amount,5)if sell else 0)
    commission=bp(amount,8*m);tax=bp(amount,5*m)if sell else 0;charge=commission+tax
    cash+=(amount if sell else -amount)-charge
    allFees+=charge;allTax+=tax;low=min(low,cash);assert cash>=0
    charged.append([key,day,n,price,amount,commission,tax,cash])
    if not sell:
     assert symbol not in positions
     positions[symbol]=(key,n,day,amount,charge,price,fen(f['fee']))
    else:
     oldID,held,entered,bought,buyFee,buyPrice,originalFee=positions.pop(symbol)
     t=sales[key]
     assert (oldID,held,entered,symbol)==(t['buyTradeId'],n,t['buyDay'],t['code'])
     assert t['sellDay']==day and t['shares']==n and days.index(day)-days.index(entered)==t['holdDays']
     if book['exitPolicy']=='full-sessions-only':assert t['holdDays']>=3
     assert fen(t['sellPrice'])==price and fen(t['buyPrice'])==buyPrice
     assert fen(t['grossPnl'])==amount-bought and fen(t['netPnl'])==amount-bought-originalFee-fen(f['fee'])
     if m==1:assert (fen(t['buyFee']),fen(t['sellFee']))==(buyFee,charge)
     net=amount-bought-charge-buyFee;closedNet+=net;pairedFees+=charge+buyFee
     paired.append([oldID,key,n,buyFee,charge,net])
   marked=0
   for sym,(_,qty,*_)in positions.items():
    if (sym,day)==problem:marked=None;unpriced.append(day);break
    marked+=qty*fen(bars[(sym,day)]['close'])
   curve.append(None if marked is None else cash+marked)
  openFees=sum(v[4]for v in positions.values());assert allFees==pairedFees+openFees
  assert len(positions)==out['open']==len(book['openAtEnd']) and len(paired)==len(trades) and len(charged)==len(fills)
  for v in book['openAtEnd']:
   assert positions[v['code']][1:3]==(v['shares'],v['buyDay'])and v['realizedPnl']is None
  if curve[-1]is not None:
   openGross=sum(qty*fen(bars[(sym,days[-1])]['close'])-buy for sym,(_,qty,_,buy,*_)in positions.items())
   assert curve[-1]==fen(book['initialCash'])+closedNet+openGross-openFees
  dd=drawdown(curve)
  if m==1:
   feeBase=allFees;pairBase=pairedFees;openBase=openFees
   assert pairedFees+openFees==fen(book['feeTotal'])and closedNet==fen(book['realizedPnl'])
   assert book['finalEquity']==money(curve[-1])and book['maxDrawdownPct']==dd
   assert [r['equity']for r in book['equityCurve']]==[money(v)for v in curve]
  expected=dict(multiple=m,feeSum=money(allFees),feeDelta=money(allFees-feeBase),realizedFeeDelta=money(pairedFees-pairBase),netPnl=money(closedNet),maxDrawdownPct=dd,finalEquity=money(curve[-1]))
  assert {k:v for k,v in current.items()if k!='curve'}==expected
  assert current['curve']==[dict(day=day,equity=money(v))for day,v in zip(days,curve,strict=True)]
  assert fen(previous['netPnl'])==closedNet-(openFees-openBase)
  out['runs'].append(expected|dict(closedFees=money(pairedFees),openFees=money(openFees),openFeeDelta=money(openFees-openBase),
   commission=money(allFees-allTax),sellTax=money(allTax),cashFloor=money(low),finalCash=money(cash),
   grossUnrealizedAtEnd=money(openGross)if curve[-1]is not None else None,
   feeAudit=digest(charged),pairedAudit=digest(paired),dailyAudit=digest(curve),
   unpriced=unpriced,priorNet=previous['netPnl'],priorMaxDrawdownPct=previous['maxDrawdownPct'],priorFinal=previous['finalEquity']))
 assert [r['multiple']for r in out['runs']]==[1,2,4]
 return out
result={'sha':pin,'previous':base,'sources':sources,'previousModule':old,'node':q['node'],
 'scope':'Use archived WB122 opens and closes, ledger shares and fill chronology, integer fen and separate half-up commission and seller tax. Reprice the same filled orders in place. No training, strategy approval, action adjustment, brokerage receipt, real funds or external request. Baselines are also passed as candidate for the same independent calculation.',
 'arms':{name:check(name,row)for name,row in q['arms'].items()},'sourceControls':[],'curveControls':q['missing'],'pairControls':q['pairCases']}
for r in q['rawChanges']:
 label=r['kind'];bad=(r['code'],r['day'])
 tested=check(label,r,bad)
 assert all(v['unpriced']==[bad[1]]and v['maxDrawdownPct']is None for v in tested['runs'])
 assert all(value is not None and value<=0 for value in r['oldMarks'])
 assert (r['moved']and r['moved']>r['day'])if label=='intermediate-halt'else all(v['finalEquity']is None for v in tested['runs'])
 result['sourceControls'].append({k:r[k]for k in ('kind','code','day','oldMarks','moved')}|tested)
print(json.dumps(result,indent=2))
