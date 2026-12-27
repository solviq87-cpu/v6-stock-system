"""Offline independent replication of the frozen four-column study. No strategy claims."""
import json,itertools,math,hashlib,statistics as st
from pathlib import Path
if not __debug__:raise RuntimeError('Assertions required')
O=Path(__file__).parent;P=O/'alignment.json';src=json.loads(P.read_bytes());n=src['native'];u=src['intervals'];cols=n['columns']
assert len(cols)==4 and len(u)==36 and all(u[i]['to']==u[i+1]['from']for i in range(len(u)-1))
assert sum(r['used']for r in u)==32 and all(r['used']==(i<32) for i,r in enumerate(u))
def approx(a,b,t=1e-10):
 assert abs(a-b)<t,(a,b)
def sr(x):return st.mean(x)/st.stdev(x)
def study(items,blocks,compare=False):
 x=[r['values']for r in items];s=len(x)//blocks;assert s*blocks==len(x)and s>=4 and blocks%2==0
 z=list(zip(*x));sharpes=list(map(sr,z))
 if compare:
  for a,b in zip(sharpes,n['sharpes']):approx(a,b)
 best=[0]*4;failure=[0]*4;losses=[]
 for k,selected in enumerate(itertools.combinations(range(blocks),blocks//2)):
  a=[r for j,r in enumerate(x)if j//s in selected]
  b=[r for j,r in enumerate(x)if j//s not in selected]
  g,h=map(lambda rows:list(map(sr,zip(*rows))),[a,b]);choices=[j for j,w in enumerate(g)if abs(w-max(g))<=1e-12]
  rejects=0
  for i,j in enumerate(choices):
   # One-based average ranks, equal treatment of all tied winners.
   lo=sum(y<h[j]-1e-12 for y in h);hi=len(h)-sum(y>h[j]+1e-12 for y in h)
   rank=(lo+1+hi)/2/(len(h)+1);logit=math.log(rank/(1-rank));best[j]+=1/len(choices)
   failure[j]+=int(logit<=0)/len(choices);rejects+=int(logit<=0)
   if compare:
    r=n['pbo']['splits'][k];assert list(selected)==r['trainingBlocks'] and j==r['winners'][i]['candidate']
    approx(rank,r['winners'][i]['relativeRank']);approx(logit,r['winners'][i]['logit'])
  losses.append(rejects/len(choices))
  if compare:approx(losses[-1],r['failureFraction'])
 p=st.mean(losses)
 if compare:approx(p,n['pbo']['probability'])
 norm=st.NormalDist()
 gamma=0.5772156649015329;k=len(sharpes)
 expected=st.stdev(sharpes)*((1-gamma)*norm.inv_cdf(1-1/k)+gamma*norm.inv_cdf(1-1/(math.e*k)))
 v=z[0];mu=st.mean(v);std=st.pstdev(v);skew=st.mean(((x-mu)/std)**3 for x in v);kurt=st.mean(((x-mu)/std)**4 for x in v)
 d=1-sharpes[0]*skew+sharpes[0]**2*(kurt-1)/4;stat=(sharpes[0]-expected)*math.sqrt((len(v)-1)/d);dsr=norm.cdf(stat)
 if compare:
  approx(dsr,n['dsr']['probability'],1e-6);approx(stat,n['dsr']['z'],1e-6);approx(expected,n['dsr']['expectedMaximumSharpe'],1e-6)
 ci=n['bootstrap'];seed=ci['seed'];res=[]
 for _ in range(ci['replications']):
  js=[]
  while len(js)<len(v):
   seed=(1664525*seed+1013904223)%(2**32)
   offset=seed*len(v)//(2**32);js.extend((offset+i)%len(v)for i in range(ci['blockLength']))
  res.append(st.mean(v[j]for j in js[:len(v)]))
 q=st.quantiles(res,n=40,method='inclusive');interval=[q[0],q[-1]]
 if compare:
  approx(mu,ci['estimate'])
  for a,b in zip(interval,ci['interval']):approx(a,b)
 return dict(first=items[0]['from'],last=items[-1]['to'],observations=len(v),columns=len(z),blocks=blocks,blockLength=s,partitions=len(losses),inSampleWins=best,failed=sum(losses),failuresByWinner=failure,pbo=p,sharpes=sharpes,expectedBestSharpe=expected,dsr=dsr,dsrZ=stat,meanStrategy=mu,bootstrap95=interval,lag1=[st.correlation(a[1:],a[:-1])for a in z],interColumnCorrelation=[dict(i=i,j=j,r=st.correlation(z[i],z[j]))for i,j in itertools.combinations(range(4),2)])
out=dict(pin=src['pin'],inputSha256=hashlib.sha256(P.read_bytes()).hexdigest(),columns=cols,
 interpretation='Research-only conditional trial space. Neither independent observations nor all attempted historical variants proven. No optimization or selection over windows.',
 candidate=study(u[:32],8,True),rollingFixedThirtyTwo=[study(u[i:i+32],8)for i in range(1,5)],blockSensitivity=[study(u[:32],4),study(u,4),study(u,6)])
(O/'statistics.json').write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n')
print([(s['first'],s['last'],s['blocks'],s['failed'],s['pbo'],s['dsr']) for s in [out['candidate'],*out['rollingFixedThirtyTwo'],*out['blockSensitivity']]])
