"""Separate implementation of the price rules and costed outcomes, for the fixed 24 stock audit."""
from pathlib import Path
from statistics import mean,median
from itertools import combinations,groupby
from collections import Counter,defaultdict
from datetime import datetime,timezone
from hashlib import sha256
import os,csv,gzip,json,math,sys,random
if not __debug__: raise RuntimeError('Enable assertions')
C,S,O=map(Path,sys.argv[1:4]);here=Path(__file__).resolve().parent
read=lambda p:json.loads(p.read_bytes())
def dump(p,obj):(O/p).write_text(json.dumps(obj,indent=2,ensure_ascii=False,allow_nan=False)+'\n')
def write(p,rows):
    with (O/p).open('w',encoding='utf-8-sig',newline='') as f:
        w=csv.DictWriter(f,fieldnames=list(rows[0]),lineterminator='\n')
        w.writeheader();w.writerows(rows)
def archive(p,rows):
    (O/p).write_bytes(gzip.compress(json.dumps(rows,separators=(',',':'),ensure_ascii=False,allow_nan=False).encode(),mtime=0))
D=read(S/'independent.json')
J=json.loads(gzip.decompress((Path(os.environ['FAYO_PRIVATE'])/'sina-24.json.gz').read_bytes()))
codes=read(here/'selection-codes.json')['selection']
cal=[s['date'] for s in read(C/'V6_BO/config/research-calendar-2026.json')['sessions'] if s['open'] and s['date']<='2026-12-25']
days=cal[-60:]
n=len(cal)
bars={}
assert len(D['rows'])==24*60 and len(set(codes))==24
for p in J:
    code=p['meta']['symbol']
    assert sha256(p['raw'].encode()).hexdigest()==p['meta']['rawHash']
    rr=json.loads(p['raw'])['result']['data']
    assert len(rr)==180 and len(set(r['day'] for r in rr))==180
    for b in rr:
        assert b['day'] in cal
        entry={k:float(v) for k,v in b.items() if k!='day'}
        assert entry['high']>=max(entry['open'],entry['close'])>=min(entry['open'],entry['close'])>=entry['low']>0
        assert entry['volume']>=0
        bars[code,b['day']]=entry
def agg(lst):return round(mean(lst),6) if lst else None
def boot(daily):
    if len(daily)<5:return None
    r=random.Random(168)
    draws=[]
    for repeat in range(1000):
        block=[]
        while len(block)<len(days):
            t=r.randrange(len(days)-4);block+=days[t:t+5]
        y=[daily[d] for d in block[:60] if d in daily]
        if y:draws.append(mean(y))
    draws.sort()
    return [round(draws[int(len(draws)*p)],4) for p in (.025,.975)]
def ema(x,step):
    out=[]; alpha=2/(1+step)
    for v in x:out.append(v if not out else (v*alpha+(1-alpha)*out[-1]))
    return out
def ma(x,n):return sum(x[-n:])/n
def verify_price(q,code,day):
    # Numerical guards reflect the original windows. Retain genuinely missing data.
    c=[x['close'] for x in q];v=[x['volume'] for x in q];h=[x['high'] for x in q];l=[x['low'] for x in q]
    p=c[-1];q5=c[-5:]
    assert len(q)>=27
    A,B,E=[round(ma(c,k),4) for k in [5,10,20]]
    vr=round(v[-1]/ma(v[:-1],5),4)
    osc=[a-b for a,b in zip(ema(c,12),ema(c,26))]
    hist=[round(2*(a-b),4) for a,b in zip(osc,ema(osc,9))]
    diff=[x-y for x,y in zip(c[1:],c)][-14:]
    gain=sum(max(0,j) for j in diff);loss=sum(max(0,-j) for j in diff)
    rsi=round(100*gain/(gain+loss),4) if gain+loss else 50
    r={
       'ma_trend':A>B>E and p>=E,
       'platform':p>max(h[-21:-1]) and vr>=1.5,
       'pullback':A>B>E and 1<=p/B<=1.03 and vr<=1,
       'new_high':None if len(q)<61 else p>max(h[-61:-1]) and vr>=1.2,
       'macd':hist[-2]<=0<hist[-1] and p>=E,
       'price_volume':p>c[-2] and vr>=1.5,
       'engulfing':c[-2]<c[-3] and p>h[-2] and vr>=1.2,
       'oversold':(p/max(c[-20:])-1)*100<=-15 and 20<=rsi<=40 and p>c[-2]
    }
    m5,m10,m20=[ma(c,k) for k in (5,10,20)]
    spread=(max(m5,m10,m20)-min(m5,m10,m20))/min(m5,m10,m20)*100
    glue=spread<5 and p>max(m5,m10,m20)
    xx=[i-9.5 for i in range(20)];yy=[i-m20 for i in c[-20:]]
    xy=sum(x*y for x,y in zip(xx,yy));ss=sum(x*x for x in xx)*sum(y*y for y in yy)
    ch=xy>0 and ss>0 and xy**2>=.6*ss
    g=(m5>m10>m20>ma(c,60) or glue or ch) if len(c)>=60 else None
    hit13=p>max(h[-61:-1]) and v[-1]/v[-2]>=1.8 if len(c)>=61 else None
    pct=[(a/b-1)*100 for a,b in zip(c[1:],c)]
    highVol=ma(v[:-1],5)/ma(v[:-1],20)>=1.5
    f={'2':p<40,'3':g,'4':max(pct[-40:])>=9.7 and highVol,'10':p>max(h[-21:-1]),'13':hit13}
    top=max(h[-7:-4]);trough=min(c[-4:-1]);gain=c[-5]-c[-7]
    rev=(c[-7]<c[-6]<c[-5] and (c[-5]-c[-7])/c[-7]*100>=6 and
         .2<=(c[-5]-trough)/gain<=.65 and max(h[-4:-1])<=top and
         min(l[-4:-1])>l[-7] and p>top and p>q[-1]['open'] and v[-1]/ma(v[:-1],3)>=1.2)
    box=(max(h[-16:-1])/min(l[-16:-1])-1<.08 and p>max(h[-16:-1]))
    duck=None
    if len(q)>=81:
        def mov(d,k):return ma(c[:d+1],k)
        def cross(d):return mov(d,5)>mov(d,10)
        t=len(c)-1;down=next((d for d in range(t-3,t-13,-1) if not cross(d) and cross(d-1)),None)
        duck=False
        if down is not None:
           peak=max(h[down-5:down]);depth=(peak-min(l[down:t]))/peak
           duck=(cross(t) and not cross(t-1) and all(min(mov(k,5),mov(k,10))>mov(k,60) for k in range(down-1,t+1))
                and all(not cross(k) for k in range(down,t)) and mov(t,60)>mov(t-5,60) and .02<=depth<=.15 and
                mean(v[down:t])<mean(v[down-5:down]) and v[t]/mean(v[down:t])>=1.2 and p>max(m5,m10))
    strong=None
    if day>='2026-12-14' and len(q)>=61:
       strong=(m20>=ma(c[:-1],20)*.998 and p>=m10*.995 and (max(h[-60:])-p)/max(h[-60:])<=.20 and
          (m5>m10 or m10>m20) and max(pct[-60:])>=9.5 and min(pct[-4:])<9.5)
    shapes=[rev,hit13 if len(c)>61 else None,glue if len(c)>60 else None,box,duck,strong]
    return {'six':dict(zip(D['registry']['six'],shapes,strict=True)),'fourteen':f,'research36':r}
def cents(v):return round(100*v)
def limit(c):return (9*c+5)//10,(11*c+5)//10
def label(code,i,h):
    if i+h>=n:return ('pending',None)
    q=[bars.get((code,cal[j])) for j in range(i,i+h+1)]
    if not all(b and b['volume']>0 for b in q):return ('missing',None)
    return ('observed',100*(q[-1]['close']/q[0]['close']-1))
def net(code,i,h=5):
    if i+h>=n:return 'pending',{}
    q=[bars.get((code,cal[j])) for j in range(i,i+h+1)]
    if not all(b and b['volume']>0 for b in q):return 'missing',{}
    for a,b in zip(q,q[1:]):
        lo,hi=limit(cents(a['close']))
        if cents(b['high'])>hi or cents(b['low'])<lo:return 'outside_limit',{}
    buy=cents(q[1]['open']);sell=cents(q[-1]['close'])
    if buy>=limit(cents(q[0]['close']))[1] or sell<=limit(cents(q[-2]['close']))[0] or min(q[1]['volume'],q[-1]['volume'])<100:return 'execution_uncertain',{}
    qty=100*(10000000//(100*buy))
    if qty==0:return 'lot_constraint',{}
    bid=qty*buy;ask=qty*sell
    com=lambda a:max(500,(a*8+5000)//10000)+(a+50000)//100000
    cost=com(bid)+com(ask)+(ask*5+5000)//10000
    return 'price_only',dict(entry=cal[i+1],exit=cal[i+h],buyCents=buy,sellCents=sell,qty=qty,feeCents=cost,
        netBp=10000*(ask-bid-cost)/bid,grossBp=10000*(sell/buy-1),minBp=10000*(min(b['low'] for b in q[1:])*100/buy-1))
def average(rows,k='netBp'):
    return agg([row[k] for row in rows])
def daily(rows,k='netBp'):
    z=defaultdict(list)
    for r in rows:z[r['day']].append(r[k])
    return {day:mean(values) for day,values in z.items()}
def compare(a,b,k='netBp'):
    x,y=daily(a,k),daily(b,k)
    paired={d:x[d]-y[d] for d in x.keys()&y.keys()}
    return {'sessionsA':len(x),'sessionsB':len(y),'nA':len(a),'nB':len(b),'meanA':agg(x.values()),'meanB':agg(y.values()),'pairs':len(paired),'delta':agg(paired.values()),'block95':boot(paired)}
errors=[];bycheck=Counter();signals=[];horizons=[1,3,5,10,20];eligible=[]
for r in D['rows']:
    code=r['code'];day=r['day'];i=cal.index(day);l=r['prefix']
    q=[bars[code,d] for d in cal[i-l+1:i+1]]
    assert all(b['volume']>0 for b in q)
    prop=verify_price(q,code,day)
    for group,conditions in prop.items():
        for key,val in conditions.items():
            state='?' if val is None else 'p' if val else 'f'
            observed=r[group][list(D['registry'][group]).index(key)]
            bycheck[group]+=1
            if state!=observed:errors.append([code,day,group,key,state,observed])
    r['status'],details=net(code,i)
    for h in horizons:
        st,pct=label(code,i,h)
        r['T'+str(h)]=round(pct,6) if pct is not None else st
    r.update({k:round(details[k],6) if k in details else None for k in ['buyCents','sellCents','qty','feeCents','netBp','grossBp','minBp']})
    if details:eligible.append(r)
    signals.append(r)
# All observations, including failures, retained in deterministic order.
write('securities.csv',signals)
summaries=[]
for group,mapping in D['registry'].items():
    for i,(key,definition) in enumerate(mapping.items()):
        counter=Counter(r[group][i] for r in signals)
        sel=[r for r in signals if r[group][i]=='p']
        valid=[r for r in sel if r['status']=='price_only']
        comp=compare(valid,[r for r in eligible if r[group][i] in 'pf'])
        hstats={}
        for h in horizons:
            outcomes=[r['T'+str(h)] for r in sel]
            observe=[p for p in outcomes if type(p)==float]
            hstats.update({'T'+str(h)+'positive':sum(p>0 for p in observe),'T'+str(h)+'observed':len(observe),'T'+str(h)+'missing':outcomes.count('missing'),'T'+str(h)+'pending':outcomes.count('pending')})
        summaries.append({'group':group,'id':key,**definition,'hit':counter['p'],'miss':counter['f'],'unknown':counter['?'],'disabled':counter['d'],
          'h5PriceOnly':len(valid),'netPositive':sum(r['netBp']>0 for r in valid),'pairedDays':comp['pairs'],'netBpDaily':comp['meanA'],'differenceBpDaily':comp['delta'],'block95Bp':comp['block95'],**hstats})
write('rule-counts.csv',summaries)
common=[r for r in eligible if r['six'].count('?')==0]
one=[r for r in common if r['six'].count('p')==1];multi=[r for r in common if r['six'].count('p')>=2]
# Only use the same available subset of independently defined families for the research36 control.
groups=defaultdict(set)
for i,s in enumerate(read(C/'V6_BO/strategies/research36.json')['strategies']):groups[s['family']].add(i)
usable={i for i in range(36) if all(r['research36'][i]!='?' for r in signals)}
def nfamily(r):return sum(any(r['research36'][i]=='p' for i in indexes&usable) for indexes in groups.values())
many=[r for r in eligible if nfamily(r)>1];single=[r for r in eligible if nfamily(r)==1]
a01=[];a01rejected=Counter()
for code in codes:
    last=-100
    for day in days:
        i=cal.index(day);seq=[bars.get((code,d)) for d in cal[i-20:i+1]]
        if not all(x and x['volume']>0 for x in seq):a01rejected['invalid']+=1;continue
        if seq[-1]['close']<=max(x['high'] for x in seq[:-1]):continue
        if i-last<=5:a01rejected['cooldown']+=1;continue
        last=i; st,m=net(code,i)
        if not m:a01rejected[st]+=1;continue
        ratio=seq[-1]['volume']/mean(x['volume'] for x in seq[:-1])
        a01.append(dict(code=code,day=day,ratio=ratio,primary=ratio>1.2,**m))
primary=[e for e in a01 if e['primary']]
a01test=compare(primary,a01,'grossBp')
a01test['costBp']={str(c):round(a01test['meanA']-c,4) if a01test['meanA'] is not None else None for c in [20,50,100]}
a01test['excluded']=dict(a01rejected)
a01test['matchedControlSessions']=sum(any(e['day']==day and e['primary'] for e in a01) and any(e['day']==day and not e['primary'] for e in a01) for day in days)
a01test['conditionalNetBp']=compare(primary,a01)
a01test['primaryVsNonPrimaryNetBp']=compare(primary,[e for e in a01 if not e['primary']])
a01test['underpowered']=len(primary)<100 or a01test['sessionsA']<40
write('a01.csv',a01)
# Keep low-open ex post. No inferred bid or approval at pre-close.
gap=[]
for r in signals:
   code=r['code'];day=r['day'];i=cal.index(day)
   if i==n-1:continue
   l=bars.get((code,day));b=bars.get((code,cal[i+1]))
   if not l or not b or b['volume']<=0 or l['volume']<=0:continue
   gap.append({'symbol':code,'signalDay':day,'openingDay':cal[i+1],'previous':l['close'],'open':b['open'],'close':b['close'],'openPct':100*(b['open']/l['close']-1),'closeFromOpen':100*(b['close']/b['open']-1),'hitCount6':r['six'].count('p'),'ruleFamilies':nfamily(r)})
def summarize_gap(gaps):
    low=[r for r in gaps if r['openPct']<=-3]
    high=[r for r in gaps if r['openPct']>=3]
    return dict(pairs=len(gaps),lowAtLeast3=len(low),lowAtLeast5=sum(r['openPct']<=-5 for r in gaps),lowLiftClose=sum(r['closeFromOpen']>0 for r in low),highAtLeast3=len(high),highFallClose=sum(r['closeFromOpen']<0 for r in high))
write('open-tail.csv',[r for r in gap if abs(r['openPct'])>=3])
res={'dataPoints':len(signals),'stocks':len(codes),'savedAtRangeUTC':[datetime.fromtimestamp(t/1000,tz=timezone.utc).isoformat() for t in [min(p['meta']['retrievedAt'] for p in J),max(p['meta']['retrievedAt'] for p in J)]],
   'nodeChecks':D['checks'],'independentChecks':dict(bycheck),'mismatches':errors,
   'counts':{g:dict(Counter(''.join(r[g] for r in signals))) for g in D['registry']},
   'h5':dict(Counter(r['status'] for r in signals)),'sixCompleteEligible':len(common),'sixMultipleVsSingle':compare(multi,one),
   'research36CompleteSubset':[s['id'] for i,s in enumerate(read(C/'V6_BO/strategies/research36.json')['strategies']) if i in usable],
   'research36FamiliesManyVsSingle':compare(many,single),'a01':a01test,'opening':summarize_gap(gap),'afterSix':summarize_gap([r for r in gap if r['hitCount6']]),'lastDayHashes':[{k:a[k] for k in ('day','inputHash','configHash','catalogVersion')} for a in D['details']]}
dump('effects.json',res)
print({k:v for k,v in res.items() if k not in ['details','mismatches']})
print('price disagreements',len(errors),errors[:10])
