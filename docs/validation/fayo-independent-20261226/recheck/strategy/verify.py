"""Read-only independent recalculation of #1151 WB122 historical 60-session evidence and exception scope."""
from pathlib import Path
from collections import Counter,defaultdict
from statistics import mean,median
from functools import lru_cache
from hashlib import sha256
import sys,json,csv,math,itertools
import numpy as np
from scipy.stats import rankdata
if not __debug__: raise RuntimeError('Run with assertions enabled')
C,S,O=map(Path,sys.argv[1:4])
here=Path(__file__).resolve().parent
read=lambda p:json.loads(p.read_bytes())
dump=lambda p,obj:(O/p).write_text(json.dumps(obj,ensure_ascii=False,indent=2,allow_nan=False)+'\n')
def table(p,rows):
    with (O/p).open('w',newline='',encoding='utf-8-sig') as f:
        w=csv.DictWriter(f,fieldnames=rows[0],lineterminator='\n');w.writeheader();w.writerows(rows)
f=C/'docs/validation/fayo-wb122-real-market-input-20261225.json'
assert sha256(f.read_bytes()).hexdigest()==read(here/'plan.json')['wb122']
x=read(f)
dates=x['tradeDates']
split=x['splitDay']
codes=[p['symbol'] for p in x['stocks']]
n=len(codes)
calendar=read(C/'V6_BO/config/research-calendar-2026.json')
sessions=[r['date'] for r in calendar['sessions'] if r['open'] and r['date']<=dates[-1]]
assert dates[-len(sessions):]==sessions and len(set(codes))==n==24
assert all([b['date'] for b in s['bars']]==dates for s in x['stocks'])
assert dates[-60]=='2026-09-28' and dates[-1]=='2026-12-25' and len(dates)-split==109
cls=np.array([[b['close'] for b in p['bars']] for p in x['stocks']]).T
vol=np.array([[b['volume'] for b in p['bars']] for p in x['stocks']],dtype=float).T
assert np.all((cls>0)&(vol>0))
@lru_cache(None)
def features(t):
    p=cls[t-20:t+1]
    v=vol[t-20:t+1]
    r=p[1:]/p[:-1]-1
    l=np.log(1+v[1:]/v[:-1])
    cov=((r-r.mean(axis=0))*(l-l.mean(axis=0))).mean(axis=0)
    cord=cov/r.std(axis=0)/l.std(axis=0)
    vs=(v[-1]-v[0])/np.abs(np.diff(v,axis=0)).sum(axis=0)
    w=np.abs(r)*v[1:]
    wv=w.std(axis=0,ddof=1)/w.mean(axis=0)
    sm=(p[-1]-p[0])/np.abs(np.diff(p,axis=0)).sum(axis=0)
    return np.array([cord,vs,wv,sm]).T
names=['qlib_cord20','qlib_vsumd20','qlib_wvma20','qlib_sumd20']
def cor(a,b):return float(np.corrcoef(rankdata(a),rankdata(b))[0,1])
def r6(a):return round(float(a),6)
before,after=[read(S/(z+'.json')) for z in ['before','after']]
def checkruns(obj,hh):
    reports=obj['days']; trials=0;matched=0
    for i,r in enumerate(reports,split):
        assert dates[i]==r['day'] and r['verified'] and not r['prospective'] and not r['approved']
        if i>split:
            prev=reports[i-split-1]; assert r['prior']==prev['version']
            states=lambda row:{a['id']:a['state'] for a in row['states']}
            b,a=states(prev),states(r)
            p=r['changes']
            assert p['candidateStateChanges']==sum(a[k]!=b[k] for k in a.keys()&b.keys())
            assert p['added']==len(a.keys()-b.keys()) and p['dropped']==len(b.keys()-a.keys())
        if r['trial']:trials+=1
        assert r['budget']['usedTrials']==trials and r['budget']['remainingTrials']==6-trials
        xx=np.vstack([features(i-h) for h in hh])
        yy=np.concatenate([np.round((cls[i]/cls[i-h]-1)*100,6) for h in hh])
        assert len(yy)==r['count']['maturedLabels']
        assert abs(yy.mean()-r['drift']['meanReturnPct'])<.00000051
        for name,cnt,val,_ in r['ic']:
            if name not in names:
                assert name=='amihud_illiq20_rmb' and cnt==0 and val is None
                continue
            error=abs(val-cor(xx[:,names.index(name)],yy))
            assert cnt==len(yy) and error<.00000051,(dates[i],name,val,error)
            matched+=1
        for h,dups in Counter(hh).items():
            x=r['drift']['byHorizon'][str(h)]
            assert x['observed']==dups*n and abs((cls[i]/cls[i-h]-1).mean()*100-x['meanReturnPct'])<.0000011
    assert trials==5
    return matched
horizons=[1,3,5,10,20,60]
orig=checkruns(before,[1,1,3,5,5,10,20,20,60]);patched=checkruns(after,horizons)
changes=[]
for a,b in zip(before['days'],after['days'],strict=True):
    c=dict(day=a['day'],receipts=a['count']['maturedLabels'],unique=b['count']['maturedLabels'],before=a['drift']['meanReturnPct'],after=b['drift']['meanReturnPct'],h60=b['drift']['byHorizon']['60']['meanReturnPct'],uniqueDailyStateChanges=b['changes']['candidateStateChanges'],icSigns=0,statesChanged=0)
    for (id,_,ic,st),(id2,_,ic2,st2) in zip(a['ic'],b['ic'],strict=True):
        assert id==id2
        if ic is None:continue
        c['old_'+id]=ic;c['unique_'+id]=ic2
        c['icSigns']+=int((ic>0)!=(ic2>0))
        c['statesChanged']+=int(st!=st2)
    changes.append(c)
table('daily-targets.csv',changes)
# T+60 means sixty exchange sessions from each signal day. They overlap heavily.
t60=[]
for t in range(len(dates)-60,len(dates)):
    f=features(t-60);y=100*(cls[t]/cls[t-60]-1)
    for j,sym in enumerate(codes):
        t60.append(dict(signal=dates[t-60],target=dates[t],code=sym,signalClose=cls[t-60,j],targetClose=cls[t,j],grossPct=r6(y[j]),**{k:round(float(v),9) for k,v in zip(names,f[j],strict=True)}))
table('h60.csv',t60)
factor_summary=[]
for h in horizons:
    series=defaultdict(list)
    for t in range(len(dates)-60,len(dates)):
        y=100*(cls[t]/cls[t-h]-1)
        f=features(t-h); ranks=rankdata(f,axis=0)
        for j,name in enumerate(names):
            series[name].append(cor(f[:,j],y))
        series['rank_mean'].append(cor(ranks.mean(axis=1),y))
        for j,name in enumerate(names):
            a=np.delete(ranks,j,axis=1).mean(axis=1)
            series['without_'+name].append(cor(a,y))
    for name,vals in series.items():
        delta=np.asarray(series['rank_mean'])-np.asarray(vals)
        factor_summary.append(dict(horizon=h,id=name,sessions=len(vals),nonOverlappingWindows=math.ceil(60/h),meanRankIC=r6(mean(vals)),positive=sum(v>0 for v in vals),firstHalf=r6(mean(vals[:30])),secondHalf=r6(mean(vals[30:])),deltaWithFactor=r6(delta.mean()) if name.startswith('without_') else None))
table('factors.csv',factor_summary)
def cny(v):return int(round(v*100))
def fee(v,bp):return (v*bp+5000)//10000
def money(c):return c/100
def check_book(bs):
    byday=defaultdict(list);loss=0
    for f in bs['fillsDetail']:
        assert f['simulated'] and f['quantity']%100==0
        byday[f['tradingDay']].append(f)
    cash=cny(bs['initialCash']);p={};fees=0;realized=0;equity=[];positions=[];locked=[]
    start=len(dates)-60
    for i,day in enumerate(dates[split:],split):
        for f in byday[day]:
            sym=f['code'];qty=f['quantity'];a=cny(f['amount']);pay=fee(a,8)+fee(a,5)*(f['side']=='SELL')
            assert pay==cny(f['fee']) and a==cny(x['stocks'][codes.index(sym)]['bars'][i]['open'])*qty
            if f['side']=='BUY':
                assert sym not in p
                cash-=a+pay;p[sym]=(qty,a+pay,i)
            else:
                q,init,ti=p.pop(sym)
                assert q==qty and ti<i
                cash+=a-pay; realized+=a-pay-init;loss+=int(a-pay<=init)
                if i-ti<3:locked.append({'symbol':sym,'bought':dates[ti],'sold':day,'held':i-ti,'net':money(a-pay-init)})
            fees+=pay
        nav=cash+sum(cny(cls[i,codes.index(s)])*v[0] for s,v in p.items())
        assert nav==cny(bs['equityCurve'][i-split]['equity'])
        equity.append(nav);positions.append(list(p))
    assert fees==cny(bs['feeTotal']) and realized==cny(bs['realizedPnl'])
    assert len(p)==bs['openPositionsAtEnd'] and equity[-1]==cny(bs['finalEquity'])
    startNav=equity[-61];win=equity[-61:];peak=win[0];peakTime=dates[-61];mdd=0
    for d,amount in zip(dates[-61:],win,strict=True):
        if amount>peak:peak=amount;peakTime=d
        if 1-amount/peak>mdd:
            mdd=1-amount/peak;peakDay=peakTime;troughDay=d
    rows=[f for f in bs['fillsDetail'] if f['tradingDay']>=dates[start]]
    periodFee=sum(cny(f['fee']) for f in rows)
    # Stress costs on the actual simulated quantities. Turnover and inventory stay fixed.
    pressure={}
    for slip in [0,5,25,50]:
        newCost=sum(max(500,fee(cny(f['amount']),8))+fee(cny(f['amount']),5)*(f['side']=='SELL')+fee(cny(f['amount']),slip)+(cny(f['amount'])+50000)//100000 for f in rows)
        pressure['perSide'+str(slip)+'bp']={'feesAndSlippage':money(newCost),'pct':r6(100*((win[-1]+periodFee-newCost)/startNav-1))}
    return dict(ledger109={'fills':bs['totalFills'],'buy':bs['buyFills'],'sell':bs['sellFills'],'nonPositive':loss,'fees':money(fees),'realized':money(realized),'open':len(p),'endNAV':money(equity[-1]),'drawdownPct':bs['maxDrawdownPct'],'earlyExits':locked},last60=dict(start=dates[start],end=dates[-1],initialClose=dates[start-1],startNAV=money(startNav),openingInventory=positions[-61],endInventory=positions[-1],endNAV=money(win[-1]),returnPct=r6((win[-1]/startNav-1)*100),peak=peakDay,trough=troughDay,drawdownPct=r6(100*mdd),fills=len(rows),fees=money(periodFee),stress=pressure))
books={name:{k:check_book(v) for k,v in obj['business'].items()} for name,obj in [('original',before),('isolatedPatch',after)]}
assert len(books['original']['candidate']['ledger109']['earlyExits'])==4
assert len(books['original']['baseline']['ledger109']['earlyExits'])==2
assert all(not b['ledger109']['earlyExits'] for b in books['isolatedPatch'].values())
assert len(before['days'])==109 and all(x['factor'] is not None for x in before['panelTime'])
assert all((x['factor'] is not None)==x['cohort'] for x in after['panelTime'])
checks=dict(sessions=len(sessions),decision='historical only, no proof of prospective collection',fromTarget=dates[-60],toTarget=dates[-1],fromSignal=dates[-120],toSignal=dates[-61],pairs=len(t60),positive=sum(z['grossPct']>0 for z in t60),flat=sum(z['grossPct']==0 for z in t60),grossMeanPct=r6(mean(z['grossPct'] for z in t60)),grossMedianPct=r6(median(z['grossPct'] for z in t60)),h60DistinctNonOverlappingWindows=1)
result={'source':read(here/'plan.json')['source'],'node':before['node'],'hashes':before['hashes'],'isolatedPatchedHashes':after['hashes'],'business':books,'history60':checks,'h60Control':before['controls'],'overnightControl':before['gap'],'panelTimeOriginal':before['panelTime'],'panelTimeIsolatedPatch':after['panelTime'],'independentICChecks':{'original':orig,'isolatedPatch':patched},'learning':{'days':len(changes),'receipts':sum(r['receipts'] for r in changes),'independentTargets':sum(r['unique'] for r in changes),'icSignChanges':sum(r['icSigns'] for r in changes),'healthStatusChanges':sum(r['statesChanged'] for r in changes),'sameTarget':before['dup'],'last':changes[-1],'trialDays':[r['day'] for r in before['days'] if r['trial']],'gate':before['gate']}}
dump('verification.json',result)
print('OK',checks,orig,patched,changes[-1])
# Predeclared ranking scenarios. Gross price returns are not executable prices.
# An illustrative net comparison uses the next open to target close, excluding
# expensive lots and conservatively skipping potential limit/one-line sessions.
def conditional_return(t,j,h):
    if h==1:return 'same_session',None
    bars=x['stocks'][j]['bars']
    entry=bars[t-h+1];exit=bars[t]
    buy=cny(entry['open']);sell=cny(exit['close'])
    pc=cny(cls[t-h,j]);pc2=cny(cls[t-1,j])
    lot=200 if codes[j].startswith('68') else 100
    qty=10000000//buy//lot*lot
    if not qty:return 'lot',None
    if buy*100>=109*pc or sell*100<=91*pc2 or any(b['high']==b['low'] for b in (entry,exit)):return 'possible_limit',None
    a=buy*qty;b=sell*qty
    drag=sum(max(500,fee(v,8))+(v+50000)//100000 for v in [a,b])+fee(b,5)
    return 'quoted',10000*(b-a-drag)/a
rankrows=[]
for h in horizons:
    for k in range(4):
        gross=[];net=[];frac=Counter();top=[];bench=[];ties=0
        for t in range(len(dates)-60,len(dates)):
            y=10000*(cls[t]/cls[t-h]-1)
            f=features(t-h)[:,k]
            idx=sorted(range(n),key=lambda j:(-f[j],codes[j]))[:3]
            ties+=int(sum(f>=f[idx[-1]])>3)
            gross.append(y[idx].mean()-y.mean())
            cond=[conditional_return(t,j,h) for j in range(n)]
            frac.update(a for a,b in cond)
            if any(cond[j][1] is None for j in idx):continue
            top.append(mean(cond[j][1] for j in idx))
            bench.append(mean(b for a,b in cond if b is not None))
            net.append(top[-1]-bench[-1])
        value=lambda a:r6(mean(a)) if a else None
        rankrows.append(dict(horizon=h,factor=names[k],signals=len(gross),tiedCutoffs=ties,topMinusAllCloseBp=value(gross),netPairedSessions=len(net),sameSession=frac['same_session'],possibleLimit=frac['possible_limit'],costlyLot=frac['lot'],pricePairs=frac['quoted'],topQuotedNetBp=value(top),allQuotedNetBp=value(bench),topMinusAllQuotedNetBp=value(net)))
table('ranked.csv',rankrows)
