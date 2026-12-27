"""No parameter search. Score locked, disjoint main-board stocks with the original training-only diagnostics."""
import sys,os,json,gzip,math,csv,itertools
from collections import Counter,defaultdict
from pathlib import Path
from hashlib import sha256
from datetime import datetime as DT,timezone
from statistics import fmean
import numpy as np
from scipy.stats import rankdata
if not __debug__:raise RuntimeError('Enable assertions')
D=Path(os.environ['FAYO_PRIVATE']);O=Path(__file__).parent
legacyOrder='--native-order'in sys.argv[2:]
sha=lambda p:sha256(p.read_bytes()).hexdigest()
read=lambda p:json.loads(p.read_bytes())
packed=lambda p:json.load(gzip.open(D/(p+'.json.gz')))
assert sha(O/'transfer-plan.json')=='d5c75fdaaaeecd19f1cf2fb0c45eff88b78fc4a596244a9eae44d9c3dcc90772'
plan=read(O/'transfer-plan.json');scope=read(O/'transfer-sources.json');legacy=read(O/'marginal.json')
assert all(sha(O/k)==v for k,v in plan['hashes'].items())
assert scope['plan']==sha(O/'transfer-plan.json')and scope['priorOverlap']==scope['wbOverlap']==0
x=packed('extended');native=packed('public-factors');n=native['summary'];days=x['calendar'];codes=x['codes'];prices=x['prices'];base=days[24:]
assert sha(D/'extended.json.gz')==n['archive']==scope['digest']and scope['symbols']==codes
assert n['native']==legacy['source']['native'] and n['plan']==sha(O/'ablation-plan.json')
memo=read(Path(sys.argv[1]));assert sha(Path(sys.argv[1]))==n['memo']==legacy['source']['memo']
assert n['ids']==legacy['ids'];ids=n['ids']
assert len(base)==60 and len(codes)==len(set(codes))
Hs=(1,3,5,10,20);slips=(0,5,25,50)
fail=[];locks=[];outcomes=[];summary=[];inputCounts=Counter();outcomeCounts={h:Counter()for h in Hs}
def csvout(name,rows):
 with (O/name).open('w',newline='',encoding='utf-8-sig')as f:
  w=csv.DictWriter(f,fieldnames=rows[0],lineterminator='\n');w.writeheader();w.writerows(rows)
def failure(code,i):
 p=prices[code]
 b=p[i];q=p[i-1] if i else None
 if not b:return 'absent'
 if not b[7]or not b[8]:return 'suspended_or_no_amount'
 if any(s in b[0].upper() for s in ['ST','退']):return 'flagged'
 if not (b[3]>=max(b[2],b[5])>=min(b[2],b[5])>=b[4]>0 and b[1]>0):return 'invalid'
 if b[3]>(11*b[1]+5)//10 or b[4]<(9*b[1]+5)//10:return 'outside_ordinary_limit'
 if code in memo['events'][days[i]]:return 'ex_memo'
 if q and q[5]!=b[1]:return 'reference_break'
 return None
bad={c:[failure(c,i) for i in range(84)] for c in codes}
def reason(c,l,r):
 return next(((j,bad[c][j])for j in range(l,r+1)if bad[c][j]),(None,None))
def reject(c,i,h,j,why):
 fail.append(dict(symbol=c,signal=days[i],h=h,firstIssue=days[j]if j is not None else None,reason=why))
def costs(q):
 a=q[0][2];s=q[-1][5];size=10_000_000//(100*a)*100
 if a>=(11*q[0][1]+5)//10:return 'opening_limit_up',None
 if s<=(9*q[-1][1]+5)//10:return 'closing_limit_down',None
 if not size:return 'lot_unaffordable',None
 if min(q[0][7],q[-1][7])<100:return 'no_lot_volume',None
 bought=size*a;sold=size*s
 charge=lambda v:max(500,(v*8+5000)//10000)+(v+50000)//100000
 fee=charge(bought)+charge(sold)+(sold*5+5000)//10000
 return 'conditional',np.array([1e4*(sold-bought-fee-sum((v*rate+5000)//10000 for v in [bought,sold]))/bought for rate in slips])
def top(s):
 q=sorted(s,reverse=True)[2];solid=s>q;tie=s==q
 w=solid.astype(float)+tie*(3-int(sum(solid)))/sum(tie);assert abs(sum(w)-3)<1e-12
 return w
def corr(a,b):
 x=rankdata(a);y=rankdata(b)
 return float(np.corrcoef(x,y)[0,1])if len(x)>1 and x.std()>0 and y.std()>0 else None
def finiteMean(v):return round(fmean(v),9)if len(v)else None
def reconstruct(p):
 c,v,a=[np.array([int(r[j])for r in p],dtype=float)for j in (5,7,8)]
 r=np.diff(c)/c[:-1];l=np.log((v[:-1]+v[1:])/v[:-1]);w=abs(r)*v[1:]
 return np.array([np.corrcoef(r,l)[0,1],(v[-1]-v[0])/abs(np.diff(v)).sum(),w.std(ddof=1)/w.mean(),(abs(r)/a[1:]).mean(),(c[-1]-c[0])/abs(np.diff(c)).sum()])
features=defaultdict(dict)
for c,t,*v in native['rows']:
 assert c not in features[t];features[t][c]=v
errs=np.zeros(5);icells=0;data=defaultdict(dict);freeze=sha256()
for i in range(24,84):
 d=days[i];selected=[]
 for c in codes:
  j,why=reason(c,i-20,i)
  if why:reject(c,i,'feature',j,why);inputCounts[why]+=1;continue
  selected.append(c);raw=reconstruct(prices[c][i-20:i+1]);obs=np.array(features[i][c]);delta=abs(raw-obs)
  assert np.isfinite(obs).all()and np.allclose(obs,raw,rtol=1e-10,atol=1e-12) and delta[3]<=1e-10*abs(raw[3])
  errs=np.maximum(errs,delta);icells+=5
 assert selected==list(features[i]) and len(selected)>=3
 ranks=rankdata(np.array([features[i][c]for c in selected]),axis=0)/len(selected)
 for h in Hs:
  fit=legacy['fits'][str(h)];assert fit['trainCutoffIndex']==30 and fit['purgedFromIndex']==30-h
  transfer=np.array([fit['weights'][k]*fit['orientation'][k]for k in ids])
  # Lock membership first. No future prices, no dropping on the basis of a future availability flag.
  pool={}
  for model,beta in [('unsigned',np.ones(5)),('transfer',transfer)]:
   if model=='transfer'and i<54:continue
   matrix=ranks*beta
   for col,omit in enumerate(['none',*ids]):
    subset=matrix if col==0 else np.delete(matrix,col-1,axis=1)
    if model=='unsigned'and not legacyOrder:
     # Hold mean ranks as twice-integers. A sum of rational ranks must not break ties by binary floating noise.
     score=np.rint(2*len(selected)*subset).astype('int64').sum(axis=1)
    else:score=subset.mean(axis=1)
    w=top(score);match=np.flatnonzero(w>0)
    rec=dict(day=d,h=h,arm=model,omit=omit,eligible=len(selected),members='|'.join(selected[k]for k in match),weights='|'.join(format(w[k],'.12g')for k in match))
    locks.append(rec);freeze.update(json.dumps(rec,separators=(',',':')).encode())
    pool[model,omit]=(score,w,match)
  labels=np.full(len(selected),np.nan);net=np.full((len(selected),4),np.nan);status=[]
  for k,c in enumerate(selected):
   j,issue=(None,'unmatured') if i+h>=84 else reason(c,i+1,i+h)
   if issue:reject(c,i,h,j,issue)
   else:
    p=prices[c];labels[k]=1e4*(p[i+h][5]/p[i][5]-1)
    if h==1:issue='price_only'
    else:
     issue,cost=costs(p[i+1:i+h+1])
     if cost is None:reject(c,i,h,i+1 if issue!='closing_limit_down' else i+h,issue)
     else:net[k]=cost
   status.append(issue);outcomeCounts[h][issue]+=1
  known=np.isfinite(labels);fillable=np.isfinite(net[:,0])
  for (model,omit),(score,w,match) in pool.items():
   ic=corr(score[known],labels[known]) if known.any()else None
   gross=float((w[match]@labels[match])/3)if known[match].all()else None
   after=(w[match]@net[match])/3 if fillable[match].all()else None
   blockers=[selected[k]+'='+status[k]for k in match if status[k]not in ['conditional','price_only']]
   data[h,model,omit][i-24]=dict(ic=ic,gross=gross,net=after,blocked='|'.join(blockers),known=int(known.sum()),filled=int(fillable.sum()))
assert icells==5*len(native['rows'])
assert all(sum(v.values())==len(native['rows'])for v in outcomeCounts.values())and sum(inputCounts.values())+len(native['rows'])==len(codes)*60
primary={}
for h in Hs:
 for arm in ['unsigned','transfer']:
  for omit in ids:
   main=data[h,arm,'none'];minus=data[h,arm,omit]
   for j,f in main.items():
    z=minus[j]
    row=dict(h=h,arm=arm,omit=omit,day=base[j],label=base[j+h] if j+h<60 else None,nLabels=f['known'],nConditional=f['filled'],mainFail=f['blocked'],minusFail=z['blocked'],baseIC=f['ic'],minusIC=z['ic'],baseGrossBp=f['gross'],minusGrossBp=z['gross'])
    for k,s in enumerate(slips):
     row['baseNet'+str(s)]=f['net'][k]if f['net']is not None else None
     row['minusNet'+str(s)]=z['net'][k]if z['net']is not None else None
    outcomes.append(row)
   windows=[('postFit',30),('originalTail',45)]
   if arm=='unsigned':windows.append(('all',0))
   for scopeId,left in windows:
    for sample,stride in [('daily',1),('strict',h+1)]:
     idx=list(range(left,60-h,stride))
     common=lambda field:[j for j in idx if main[j][field]is not None and minus[j][field]is not None]
     good=common('gross');filled=common('net');rank=common('ic')
     r=dict(h=h,arm=arm,omit=omit,scope=scopeId,sample=sample,signalDays=len(idx),icDays=len(rank),mainIC=finiteMean([main[j]['ic']for j in rank]),minusIC=finiteMean([minus[j]['ic']for j in rank]),deltaIC=finiteMean([main[j]['ic']-minus[j]['ic']for j in rank]),grossDays=len(good),mainGrossBp=finiteMean([main[j]['gross']for j in good]),minusGrossBp=finiteMean([minus[j]['gross']for j in good]),deltaGrossBp=finiteMean([main[j]['gross']-minus[j]['gross'] for j in good]),netDays=None if h==1 else len(filled),missingNetDays=None if h==1 else len(idx)-len(filled))
     for k,s in enumerate(slips):
      x=[main[j]['net'][k]for j in filled];z=[minus[j]['net'][k]for j in filled];delta=[a-b for a,b in zip(x,z)]
      r['mainNet'+str(s)]=finiteMean(x);r['minusNet'+str(s)]=finiteMean(z);r['deltaNet'+str(s)]=finiteMean(delta)
      if h==5 and arm=='transfer'and scopeId=='postFit'and sample=='strict'and s==5:
       exact=None
       if delta:
        states=2**len(delta);observed=abs(sum(delta))
        hits=sum(abs(sum(m*v for m,v in zip(signs,delta)))>=observed-1e-8 for signs in itertools.product([-1,1],repeat=len(delta)))
        exact=float(hits/states)
       primary[omit]=dict(paired=[base[j]for j in filled],missed=[base[j]for j in idx if j not in filled],deltaBp=[round(float(x),9)for x in delta],meanDelta=finiteMean(delta),signFlipP=exact,bonferroniFive=min(1,5*exact)if exact is not None else None)
     summary.append(r)
assert len(primary)==5 and len(summary)==250
if legacyOrder:
 csvout('transfer-native-summary.csv',summary);csvout('transfer-native-selections.csv',locks);sys.exit(0)
csvout('transfer-summary.csv',summary);csvout('transfer-failures.csv',fail);csvout('transfer-selections.csv',locks);csvout('transfer-daily.csv',outcomes)
report=dict(pin='649386b78cd12f41f0698da6368d01a2973d6f23',plan=scope['plan'],completionUTC=DT.now(timezone.utc).isoformat(),sourceSummary=n,calendar=[base[0],base[-1]],firstPostFit=base[30],firstTail=base[45],known=[len(features[t])for t in range(24,84)],observationCount=len(native['rows']),featureCount=icells,maximumDifference=dict(zip(ids,errs)),inputFailures=inputCounts,outcomeCounts=outcomeCounts,selectionSha256=freeze.hexdigest(),selectionCount=len(locks),failureCount=len(fail),pairedRows=len(outcomes),primary=primary,trainingRepeated=False,weightsChanged=False,realForwardDaysAdded=0,productionTrialsAdded=0)
(O/'transfer.json').write_text(json.dumps(report,indent=2,ensure_ascii=False,allow_nan=False)+'\n')
print('selected',len(locks),'failures',len(fail),'status',dict(inputCounts))
for r in summary:
 if r['arm']=='transfer' and r['h']==5 and r['sample']=='daily':print(r['scope'],r['omit'],r['signalDays'],r['netDays'],r['deltaNet5'],r['deltaIC'])
print(primary)
