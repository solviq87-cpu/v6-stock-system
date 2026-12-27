"""Invoked by panel-matrix.py --drift. Do not re-estimate 54 rules after choosing a profitable horizon."""
assert '--drift' in sys.argv and len(declared)==54
def availableWeights(mask):
 u=perday(mask)
 return div(perday(mask*nets[0]),u)
def demean(a):
 x=a.copy();x[np.isfinite(x)]-=x[np.isfinite(x)].mean();return x
def blocksV(L,R):
 n=len(R);blocks=(n+4)//5
 x=(L.integers(0,n-4,(1000,blocks,1))+np.arange(5)).reshape(1000,-1)[:,:n]
 return x
def resample(a,r):
 data=a[r];return div(np.nansum(data,axis=1),np.isfinite(data).sum(1))
def summarize(q):
 return dict(pairs=int(np.isfinite(q).sum()),meanBp=mn(q),negativeDays=int((q<0).sum()))
def infer(a,b,r1,r2):
 z=dict(changeBp=None,lo95=None,hi95=None,nonempty=0,centeredP=None)
 if not np.isfinite(a).any()or not np.isfinite(b).any():return z
 z['changeBp']=round(float(np.nanmean(b)-np.nanmean(a)),6)
 if min(np.isfinite(a).sum(),np.isfinite(b).sum())<2:return z
 v=resample(b,r2)-resample(a,r1);v=v[np.isfinite(v)]
 z['nonempty']=len(v)
 if len(v)<800:return z
 z['lo95'],z['hi95']=[float(n)for n in np.percentile(v,[2.5,97.5]).round(6)]
 # Center the bootstrap distribution at its own mean for an exploratory two-sided tail.
 z['centeredP']=float(((np.abs(v-v.mean())>=abs(z['changeBp'])).sum()+1)/(len(v)+1))
 return z
def matched(y,n,controls):
 count=np.zeros(J);v=np.zeros(J)
 for g in controls:
  m=y&g;h=n&g
  wt=perday(m)*(perday(h)>0)
  v+=wt*np.nan_to_num(availableWeights(m)-availableWeights(h));count+=wt
 return div(v,count),count
turns=[turn==k for k in [1,2,3]]
# Same-style sensitivity uses only dates with both definitive signs on the same two observed indexes.
style=[(s,g,m)for s in [-1,1]for g in [-1,1]for m in [-1,1]]
regimes=np.arange(J)
def align(a,b,d,e):
 left=[];right=[]
 for s,g,m in style:
  group=(np.sign(size)==s)&(np.sign(growth)==g)&(np.sign(broad)==m)
  x=a[group[d]];y=b[group[e]]
  if np.isfinite(x).any()and np.isfinite(y).any():left.append(np.nanmean(x));right.append(np.nanmean(y))
 return None if not left else round(float(np.mean(right)-np.mean(left)),6),len(left)
rowsD=[];seed=np.random.default_rng(168)
for split in [30,int(np.flatnonzero(dec)[0])]:
 d1=np.arange(split-5);d2=np.arange(split,J-5)
 r1=blocksV(seed,d1);r2=blocksV(seed,d2)
 assert d1[-1]+5<split and d2[0]==split and d2[-1]+5<J
 for key,v,reason,version in declared:
  if not np.any(v):continue
  p=(v==1)&exact;n=(v==-1)&exact
  prices=availableWeights(p);base=availableWeights(n)
  arm=prices-base;adj,weight=matched(p,n,turns);comp,count=align(adj[d1],adj[d2],d1,d2)
  left=arm[d1];right=arm[d2]
  row=dict(key=key,start=dates[split],priorLastSignal=dates[d1[-1]],priorLastTarget=dates[d1[-1]+5],laterLastSignal=dates[d2[-1]],laterLastTarget=dates[d2[-1]+5],
   priorPurgedSignals=int(perday(v==1)[split-5:split].sum()),laterUnmatured=int(perday(v==1)[-5:].sum()))
  for pre,mask in [('prior',d1),('later',d2)]:
   row.update({pre+k:w for k,w in dict(Signals=int(perday(v==1)[mask].sum()),HitsWithPrice=int(perday(p)[mask].sum()),Losses=int(perday(p&neg)[mask].sum()),ControlsWithPrice=int(perday(n)[mask].sum()),SameDayNetBp=mn(prices[mask]),ControlNetBp=mn(base[mask]),CommonDates=int(np.isfinite(arm[mask]).sum()),DeltaBp=mn(arm[mask]),TurnoverAdjustedBp=mn(adj[mask]),MatchedHits=int(weight[mask].sum())).items()})
  row.update(infer(left,right,r1,r2));row.update(turnoverAdjustedChangeBp=infer(adj[d1],adj[d2],r1,r2)['changeBp'],turnoverStyleChangeBp=comp,styleCells=count,holmP=None)
  rowsD.append(row)
assert len(rowsD)==22
calc=sorted((r for r in rowsD if r['centeredP'] is not None),key=lambda r:r['centeredP'])
last=0
for i,v in enumerate(calc):
 last=max(last,min(1,float(v['centeredP']*(len(rowsD)-i))))
 v['holmP']=round(last,6);v['centeredP']=round(v['centeredP'],6)
table('drift.csv',rowsD)
detail=dict(plan=sha(O/'warm-plan.json'),matrix=sha(O/'panel-matrix.csv'),rows=len(rowsD),eligibleIntervals=len(calc),lowerUnadjusted=sum(r['changeBp']<0 for r in calc),confidenceBelowZero=sum(r['hi95']<0 for r in calc),minHolm=min((r['holmP']for r in calc),default=None),directionPreserved=sum(r['changeBp']<0 and r['turnoverAdjustedChangeBp']<0 and r['turnoverStyleChangeBp'] is not None and r['turnoverStyleChangeBp']<0 for r in calc),
 methodology='First/last 30 and pre-December/December. Delete five observations just before each boundary and final five immature observations. The paired series is daily net of hit minus daily net of checked non-hit. The change is later minus prior. Liquidity-matched differences weight each turnover band by its matched hits. Same-style sensitivity then equal-weights shared sign cells (100 vs 700, 300 growth vs value, broad majority declining), with ties excluded. No original regime claims.',
 uncertainty='1000 moving-block resamples of 5 consecutive signal days within each period, seed 168. Keep gaps. Interval only with two or more paired dates on each side and 800 or more nonempty replicates. Centered empirical two-sided tails with one pseudo-observation, Holm across 22 including unassessed. Descriptive sensitivity after seeing the unpurged matrix. Few effective time blocks and many correlated strategies do not support tuning or promotion.')
dump('drift.json',detail);print(detail)
