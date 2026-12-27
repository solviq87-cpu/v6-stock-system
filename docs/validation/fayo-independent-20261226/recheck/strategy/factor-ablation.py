"""Reconstruct all 5 formulas, dated outcomes, daily rank IC, fixed-direction and fitted orientation factor drops. No promotion."""
from pathlib import Path
from hashlib import sha256
from collections import defaultdict,Counter
from statistics import mean
from scipy.stats import rankdata
import numpy as np,os,sys,math,csv,json,gzip
if not __debug__:raise RuntimeError('Enable assertions')
D=Path(os.environ['FAYO_PRIVATE']);O=Path(sys.argv[1]);B=Path(__file__).resolve().parent
packed=lambda n:json.loads(gzip.decompress((D/(n+'.json.gz')).read_bytes()))
read=lambda p:json.loads(p.read_bytes())
digest=lambda p:sha256(p.read_bytes()).hexdigest()
X=packed('extended');raw=packed('public-factors')
source=read(O/'marginal.json');assert source['source']==raw['summary']
assert digest(B/'ablation-plan.json')==raw['summary']['plan']
memo=read(Path(sys.argv[2]));assert digest(Path(sys.argv[2]))==raw['summary']['memo']
cal=X['calendar'];days=cal[24:];names=source['ids'];n=60
H=[1,3,5,10,20];slips=[0,5,25,50]
def summary(name,obj):
 (O/name).write_text(json.dumps(obj,indent=2,ensure_ascii=False,allow_nan=False)+'\n')
def output(p,rows):
 with p.open('w',newline='',encoding='utf-8-sig')as f:
  w=csv.DictWriter(f,fieldnames=rows[0].keys(),lineterminator='\n');w.writeheader();w.writerows(rows)
def reason(c,i):
 b=X['prices'][c][i];q=X['prices'][c][i-1] if i else None
 if not b:return 'absent'
 if not b[7]or not b[8]:return 'suspended_or_no_amount'
 if any(s in b[0].upper() for s in ['ST','退']):return 'flagged'
 if not (b[3]>=max(b[2],b[5])>=min(b[2],b[5])>=b[4]>0 and b[1]>0):return 'invalid'
 if b[3]>(11*b[1]+5)//10 or b[4]<(9*b[1]+5)//10:return 'outside_ordinary_limit'
 if c in memo['events'][cal[i]]:return 'ex_memo'
 if q and q[5]!=b[1]:return 'reference_break'
 return None
def cor(x,y):
 a=rankdata(x);b=rankdata(y)
 return float((a-a.mean())@(b-b.mean())/len(a)/a.std()/b.std())
def drop(x,j):return np.delete(x,j,axis=1)
def avg(v):return round(float(mean(v)),8)if len(v)else None
def finite(v):return math.isfinite(v)
def exact(row,j):return int(row[j])
def reconstruct(a,v):
 p=a/100
 r=np.diff(p,axis=1)/p[:,:-1]
 l=np.log(1+v[:,1:]/v[:,:-1])
 cov=(r*l).mean(axis=1)-r.mean(axis=1)*l.mean(axis=1)
 cord=cov/l.std(axis=1)/r.std(axis=1)
 vs=(v[:,-1]-v[:,0])/abs(np.diff(v,axis=1)).sum(axis=1)
 q=abs(r)*v[:,1:]
 w=q.std(axis=1,ddof=1)/q.mean(axis=1)
 sm=(p[:,-1]-p[:,0])/abs(np.diff(p,axis=1)).sum(axis=1)
 return r,np.array([cord,vs,w,sm]).T
symbolOrder=X['codes']
errors={c:[reason(c,i)for i in range(len(cal))]for c in symbolOrder}
panel=defaultdict(dict)
for c,t,*f in raw['rows']:panel[t][c]=f
total=0;byH={h:Counter()for h in H};states=Counter();ablate=defaultdict(dict);maxAbs=np.zeros(5);maxRelAm=0.;allout=[];originalCounts={}
ic={(int(row['h']),row['id'],row['day']):row for row in csv.DictReader((O/'marginal-daily.csv').open())}
checks=0;missing=0
def costs(b,q):
 a=q[0][2];s=q[-1][5];size=10_000_000//(100*a)*100
 if a>=(11*q[0][1]+5)//10:return 'opening_limit_up',None
 if s<=(9*q[-1][1]+5)//10:return 'closing_limit_down',None
 if not size:return 'lot_unaffordable',None
 if min(q[0][7],q[-1][7])<100:return 'no_lot_volume',None
 grossBought=size*a;grossSold=size*s
 charge=lambda v:max(500,(v*8+5000)//10000)+(v+50000)//100000
 fee=charge(grossBought)+charge(grossSold)+(grossSold*5+5000)//10000
 return 'conditional',np.array([1e4*(grossSold-grossBought-fee-sum((v*rate+5000)//10000 for v in [grossBought,grossSold]))/grossBought for rate in slips])
def top(weights):
 t=np.partition(weights,-3)[-3];a=weights>t;b=weights==t
 return a+(3-int(a.sum()))/b.sum()*b
for j,d in enumerate(days):
 t=j+24;codes=[c for c in symbolOrder if not any(errors[c][t-20:t+1])];assert codes==list(panel[t])
 snapshots=[X['prices'][c][t-20:t+1]for c in codes]
 cols=lambda k:np.array([[int(r[k])for r in q]for q in snapshots])
 price,v,amt=map(cols,(5,7,8));r,f=reconstruct(price,v)
 am=(abs(r)/amt[:,1:]).mean(axis=1)
 calculated=np.column_stack([f[:,:3],am,f[:,3]])
 native=np.array(list(panel[t].values()))
 assert np.isfinite(native).all()
 delta=abs(calculated-native);maxAbs=np.maximum(maxAbs,delta.max(axis=0));maxRelAm=max(maxRelAm,float((delta[:,3]/am).max()))
 assert np.allclose(calculated,native,rtol=1e-10,atol=1e-12) and maxRelAm<1e-10
 total+=len(codes)
 ranks=rankdata(native,axis=0)/len(codes)
 for h in H:
  labels=np.full(len(codes),np.nan);net=np.full((len(codes),len(slips)),np.nan)
  for k,c in enumerate(codes):
   status='unmatured' if t+h>=len(cal)else next((x for x in errors[c][t+1:t+h+1] if x),'ok')
   byH[h][status]+=1
   if status=='ok':
    b=X['prices'][c];labels[k]=b[t+h][5]/b[t][5]-1
    if h==5:
     status,vals=costs(b[t],b[t+1:t+h+1])
     if vals is not None:net[k]=vals
   if h==5:states[status]+=1
  known=np.isfinite(labels)
  for k,id in enumerate(names):
   a=ic[h,id,d];assert int(a['n'])==int(known.sum())
   if known.any():
    actual=cor(native[known,k],labels[known]);assert abs(actual-float(a['rankIC']))<1e-12
    assert days[j+h]==a['target'] and a['status']=='evaluated';checks+=1
   else:
    assert a['status']=='missing-mature-label'and not a['rankIC'];missing+=1
  if not known.any():continue
  fit=source['fits'][str(h)]
  model=np.array([fit['weights'][id]*fit['orientation'][id]for id in names])
  for method,beta in [('unsigned',np.ones(5)),('fitted',model)]:
   scores=ranks*beta
   for idx,omit in enumerate(['none']+names):
    score=(scores if idx==0 else drop(scores,idx-1)).mean(axis=1)
    w=top(score);assert abs(w.sum()-3)<1e-10
    match=w>0;eligible=np.isfinite(net[:,0]);topClear=bool(known[match].all())
    ic0=cor(score[known],labels[known]);gross=1e4*(w[match]@labels[match])/3 if topClear else None
    pairCost=bool(eligible[match].all())
    allout.append(dict(index=j,day=d,h=h,method=method,omitted=omit,top=';'.join(str(codes[k])for k in np.where(match)[0]),shares=';'.join(str(w[k])for k in np.where(match)[0]),fullLabels=topClear,netLabels=pairCost,grossBp=gross,rankIC=ic0))
    y=dict(ic=ic0,gross=gross,universeBp=labels[known].mean()*10000,checked=int(known.sum()),topTied=int(match.sum())>3,
      cost=(w[match]@net[match])/3 if pairCost else None,meanNet=net[eligible].mean(axis=0)if eligible.any()else None)
    ablate[h,method,omit][j]=y
assert source['counts']=={str(k):dict(v)for k,v in byH.items()}
fitCheck={}
for h in H:
 f=source['fits'][str(h)]
 g=np.array([mean(float(ic[h,k,d]['rankIC'])for d in days[:30-h])for k in names]);a=np.maximum(1e-6,abs(g));coef=a/a.mean()
 assert all((1 if g[j]>=0 else -1)==f['orientation'][k]and abs(coef[j]-f['weights'][k])<1e-11 for j,k in enumerate(names))
 fitCheck[h]=dict(purgeSessions=h,trainingSignals=30-h,lastSignal=days[30-h-1],lastLabel=days[29],firstValidation=days[30],verified=True)
output(D/'ablation-top.csv',allout)
result=[]
for h in H:
 for method in ['unsigned','fitted']:
  scopes=[('training',0,30),('validation',30,45),('holdout',45,60)]
  if method=='unsigned':scopes.append(('all',0,60))
  for phase,a,b in scopes:
   indices=list(range(a,b-h))
   for omit in ['none']+names:
    y=ablate[h,method,'none'];x=ablate[h,method,omit]
    pairs=[j for j in indices if x[j]['gross']is not None and y[j]['gross']is not None]
    matched=[j for j in pairs if x[j]['cost']is not None and y[j]['cost']is not None]
    diff=[y[j]['ic']-x[j]['ic']for j in indices]
    row=dict(h=h,method=method,phase=phase,omitted=omit,sessions=len(indices),strictlyNonOverlapping=len(indices[::h+1]),meanIC=avg([x[j]['ic']for j in indices]),
     deltaICwithFactor=avg(diff),positiveICdelta=sum(s>1e-8 for s in diff),pairedGrossDays=len(pairs),excludedTopDay=len(indices)-len(pairs),
     topGrossBp=avg([x[j]['gross']for j in pairs]),dailyUniverseBp=avg([x[j]['universeBp']for j in pairs]),
     deltaTopGrossBp=avg([y[j]['gross']-x[j]['gross']for j in pairs]),tieDays=sum(x[j]['topTied']for j in indices),
     netDays=len(matched) if h==5 else None)
    for m,fee in enumerate(slips):
     row['netBp'+str(fee)]=avg([x[j]['cost'][m]for j in matched])
     row['universeBp'+str(fee)]=avg([x[j]['meanNet'][m]for j in matched])
     row['deltaNetBp'+str(fee)]=avg([y[j]['cost'][m]-x[j]['cost'][m]for j in matched])
    result.append(row)
output(O/'ablation.csv',result)
summary('ablation.json',dict(rawFeatures=total*5,reportRows=total,allTrueValuesMatched=True,absoluteDifference=dict(zip(names,maxAbs)),maxAmihudRelativeDifference=maxRelAm,
 dailyIcsRecalculated=checks,dailyIcsMissing=missing,datedIcsRecorded=len(ic),fittedFromTrainingOnly=fitCheck,pathReasonsH5=states,
 allScoreGroupDays=len(allout),rows=len(result),clock=source['source']['vintage'],firstDay=days[0],lastDay=days[-1],
 bounds='Raw price changes only. Conditional no-action adjustments use a local identity map on dual-screened windows. Unknown price paths remain missing. Scores fixed before availability checks. Top 3 weights sum to three, ties share slots. Any unobservable weighted member invalidates the day. All pairs compared on common days. Phase boundaries purge labels. Fitted model training performance is descriptive. Gross labels are not returns to a trader. Costs only on T+1 open to T+5 close price availability, no capacity claim. No algorithm promotion.'))
print(total,maxAbs,checks,missing,states)
for t in result:
 if t['h']==5 and t['method']=='fitted' and t['phase']=='holdout':print(t['omitted'],t['sessions'],t['netDays'],t['deltaICwithFactor'],t['netBp0'],t['deltaNetBp0'])
