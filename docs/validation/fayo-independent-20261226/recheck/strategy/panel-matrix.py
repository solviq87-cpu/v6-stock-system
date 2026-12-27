"""Late archive descriptive study. No proprietary raw byte or row-level trading file leaves FAYO_PRIVATE."""
from pathlib import Path
from collections import Counter
import numpy as np
from hashlib import sha256
from decimal import Decimal
import os,csv,json,gzip,sys
if not __debug__:raise RuntimeError('enable assertions')
O=Path(sys.argv[1]);D=Path(os.environ['FAYO_PRIVATE']);sty=Path(sys.argv[2])
sha=lambda p:sha256(p.read_bytes()).hexdigest()
z=lambda n:json.loads(gzip.decompress((D/(n+'.json.gz')).read_bytes()))
dump=lambda n,x:(O/n).write_text(json.dumps(x,ensure_ascii=False,indent=2,allow_nan=False)+'\n')
def table(n,x):
 with (O/n).open('w',newline='')as f:
  w=csv.DictWriter(f,fieldnames=list(x[0]),lineterminator='\n');w.writeheader();w.writerows(x)
X=z('extended');P=z('panel');E=z('panel-extra');br=z('exchange')['series'];rows=P['rows'];reg=E['summary']['registry']
dates=X['calendar'][-60:];codes=X['codes'];K=len(codes);J=len(dates);W=K*J
assert len(reg)==54 and W==len(rows)==len(E['statuses'])==70020
assert E['summary']['panel']==sha(D/'panel.json.gz')
assert P['summary']['plan']==sha(O/'panel-plan.json')
assert P['summary']['archive']==sha(D/'extended.json.gz')
assert [(r['day'],r['code']) for r in rows]==[(d,c)for c in codes for d in dates]
assert [r['date']for r in br]==dates
styrows=list(csv.DictReader(sty.open()))
assert [r['day']for r in styrows]==X['calendar']
idx=['399330','399010','399346','399348','399602','399604','399628','399629','399001','399106','399006']
for r in styrows:
 for s in idx:assert Decimal(r[s])*100==X['indices'][s][r['day']][6]
def spread(a,b):return np.array([X['indices'][a][d][6]-X['indices'][b][d][6] for d in dates])
size=spread('399330','399010');growth=spread('399346','399348')
broad=np.array([2*r['decliners']-r['valid'] for r in br]);dec=np.array([d.startswith('2026-12')for d in dates])
environments={'all':np.ones(J,bool),'large':size>0,'small':size<0,'sizeTie':size==0,'growth':growth>0,'value':growth<0,'growthTie':growth==0,
 'declineMajority':broad>0,'otherBreadth':broad<=0,'first30':np.arange(J)<30,'last30':np.arange(J)>=30,'beforeDec':~dec,'December':dec}
for a,b,t in [('large','small','sizeTie'),('growth','value','growthTie')]:assert (environments[a]|environments[b]|environments[t]).all()
def aint(n):return np.zeros(W,dtype=n)
def outmask():return np.zeros(W,dtype=bool)
status=aint('U26');turn=aint('uint8');exact=outmask()
gross=aint(float);fee=aint(float);risk=aint(float);nets={h:aint(float)for h in (0,5,25,50)};thin=outmask();neg=outmask();gap3=outmask();gap5=outmask()
def commission(v):return max(500,(8*v+5000)//10000)+(v+50000)//100000
for k,r in enumerate(rows):
 d=k%J;i=d+24;a=X['prices'][r['code']]
 if not r['prefix']:status[k]='bad_signal_day';continue
 if r['prefix']>=21:
  s=sum(b[8]for b in a[i-20:i]);turn[k]=1 if s<20*10**8 else 2 if s<100*10**8 else 3
 if i+5>=84:status[k]='unmatured';continue
 q=rows[k+5]
 if q['prefix']!=r['prefix']+5:
  status[k]=next(t['fail']for t in rows[k+1:k+6]if t['fail']);continue
 opening=a[i+1][2];closing=a[i+5][5];v=min(a[i+1][7],a[i+5][7])
 gap=opening-a[i][5];gap3[k]=100*gap<=-3*a[i][5];gap5[k]=100*gap<=-5*a[i][5]
 if opening>=(11*a[i+1][1]+5)//10:status[k]='opening_limit_up';continue
 if closing<=(9*a[i+5][1]+5)//10:status[k]='closing_limit_down';continue
 qty=100*(10**7//(opening*100))
 if not qty:status[k]='lot_unaffordable';continue
 if v<100:status[k]='no_lot_volume';continue
 c=qty*opening;f=qty*closing;cost=commission(c)+commission(f)+(f*5+5000)//10000
 gross[k]=1e4*(f-c)/c;fee[k]=1e4*cost/c;risk[k]=1e4*(min(b[4]for b in a[i+1:i+6])/opening-1)
 for h in nets:nets[h][k]=1e4*(f-c-cost-sum((v*h+5000)//10000 for v in (c,f)))/c
 thin[k]=100*qty>v;neg[k]=nets[0][k]<0;status[k]='observed';exact[k]=True
assert np.all(status!='') and (np.abs(gross-fee-nets[0])<1e-8).all()
statusKeys=['unmatured','opening_limit_up','closing_limit_down','suspended_or_no_amount','flagged','ex_memo','reference_break','absent','invalid','outside_ordinary_limit','lot_unaffordable','no_lot_volume','bad_signal_day']
assert set(status)<=set(statusKeys+['observed'])
# Compare disjoint groups on a shared signal date. No trade is inferred.
def matrix(strings):
 values=np.frombuffer(''.join(strings).encode('ascii'),dtype='S1').reshape(W,-1)
 assert np.isin(values,[b'p',b'f',b'?']).all()
 return np.choose(np.where(values==b'p',1,np.where(values==b'f',2,0)),[0,1,-1]).astype('int8')
m={t:matrix(r[t]for r in rows)for t in ['six','fourteen','research36','scan']};m['playbook']=matrix(E['statuses'])
m['native-leaf']=np.zeros((W,8),dtype='int8')
# The source registry does not turn the proxy of a partial check into a leaf verdict.
declared=[]
for level in ('native-leaf','research36','playbook'):
 lk=[r for r in reg if r['tier']==level]
 for k,r in enumerate(lk):
  a=m[level][:,k];reason=''
  if not np.any(a):
   reason=('late-not-certified-or-no-side-receipt'if level=='native-leaf'else 'missing-required-input')
  declared.append((r['declaredKey'],a,reason,r['supportStatus']))
assert [k for k,*_ in declared]==[r['declaredKey']for r in reg]
technical=[]
for key in ('six','fourteen','scan'):
 for j,ref in enumerate(P['summary']['mapped'][key]):
  a=m[key][:,j]
  technical.append((key+'/'+ref['ref'],a,'missing-required-input'if not np.any(a)else '','as-shipped'))
r36=m['research36'];registry36=[r for r in reg if r['tier']=='research36']
families=np.array([r['family']for r in registry36]);keys=[r['sourceId']for r in registry36]
familyHits=sum((r36[:,families==f]==1).any(axis=1).astype(int)for f in sorted(set(families)))
assert list(familyHits)==[r['families']or 0 for r in rows]
def multi(active,scope):
 keep=(active!=0).all(axis=1);hits=(active==1).sum(axis=1)
 return np.where(keep&(hits>0),np.where(hits>1,1,-1),0).astype('int8')
for keep in [[i for i,k in enumerate(keys)if k in ('ma_trend','platform','pullback','macd','price_volume','engulfing','oversold')],
 [i for i,k in enumerate(keys)if k in ('ma_trend','platform','pullback','macd','price_volume','engulfing','oversold','new_high')]]:
 v=r36[:,keep];f=families[keep];grp=np.stack([np.where((v[:,f==k]==0).any(axis=1),0,np.where((v[:,f==k]==1).any(axis=1),1,-1))for k in sorted(set(f))],axis=1)
 technical.append(('sameCoverage/'+str(len(keep))+'-rules-multiple-families-vs-single',multi(grp,'fixed'),'exclude-no-hit-or-incomplete','as-shipped'))
technical.append(('sameCoverage/six-multiple-vs-single',multi(m['six'],'fixed'),'exclude-no-hit-or-incomplete','as-shipped'))
for i,j in ((0,1),(1,2),(0,2)):
 pair=m['six'][:,[i,j]]
 for which in (0,1):
  a=np.where((pair!=0).all(1)&(pair[:,which]==1),pair[:,1-which],0).astype('int8')
  technical.append(('sixPair/'+str(i+1)+'+'+str(j+1)+'-vs-'+str([i,j][which]+1),a,'exclude-outside-comparison','as-shipped'))
if '--warm' in sys.argv:
 warm=z('warm-panel')
 assert all(a['code']==b['code']and a['day']==b['day']and a['fail']==b['fail'] for a,b in zip(warm['rows'],rows,strict=True))
 assert all(a['prefix']==min(b['prefix'],80)or b['prefix']>=j%60+24 for j,(a,b) in enumerate(zip(warm['rows'],rows,strict=True)))
 extra=[]
 for arm in ('as-shipped','isolated-patch'):
  supplied=[(r if arm=='as-shipped' else r['after'])for r in warm['rows']]
  for key in ('six','fourteen'):
   val=matrix(r[key]for r in supplied)
   for j,ref in enumerate(P['summary']['mapped'][key]):
    a=val[:,j]
    extra.append((key+'/'+ref['ref'],a,'missing-required-input'if not np.any(a)else '',arm))
   if key=='six':
    extra.append(('sameCoverage/six-multiple-vs-single',multi(val,'fixed'),'exclude-no-hit-or-incomplete',arm))
    for i,j in ((0,1),(1,2),(0,2)):
     pair=val[:,[i,j]]
     for which in (0,1):
      a=np.where((pair!=0).all(1)&(pair[:,which]==1),pair[:,1-which],0).astype('int8')
      extra.append(('sixPair/'+str(i+1)+'+'+str(j+1)+'-vs-'+str([i,j][which]+1),a,'exclude-outside-comparison',arm))
# Compare the eight original-window edits and 156 scanner edits without claiming their revised strategy was formally installed.
for n,key in [('panel-trend','six'),('panel-trend','fourteen'),('panel-fixed','scan')]:
 b=z(n);v=matrix((r[key] for r in b['rows']) if 'rows' in b else b['scan'])
 for j,ref in enumerate(P['summary']['mapped'][key]):
  if (v[:,j]!=m[key][:,j]).any():technical.append((key+'/'+ref['ref'],v[:,j],'','isolated-patch'))
rng=np.random.default_rng(168);starts=rng.integers(0,56,size=(1000,12))
blocks=(starts[:,:,None]+np.arange(5)).reshape(1000,60)
def div(a,b):return np.divide(a,b,out=np.full(a.shape,np.nan),where=b!=0)
def mn(v):
 w=v[np.isfinite(v)];return round(float(w.mean()),6)if len(w)else None
def interval(v,test):
 if np.isfinite(v).sum()<2:return [None,None,0,0]
 y=v[blocks];n=np.isfinite(y).sum(1);means=div(np.nansum(y,axis=1),n);means=means[np.isfinite(means)]
 if len(means)<800:return [None,None,len(means),None]
 return [*list(map(float,np.percentile(means,[2.5,97.5]).round(6))),len(means),int((means>0).sum())]
def perday(a):return a.reshape(K,J).sum(0)
def profile(key,s,reason,version):
 passAll=s==1;failAll=s==-1
 yes=passAll&exact;no=failAll&exact
 tots=perday(passAll);totf=perday(failAll);ny=perday(yes);nn=perday(no)
 observed=div(perday(yes*nets[0]),ny)
 d={f'net{i}Bp':div(perday(yes*v),ny)for i,v in nets.items()};d.update(grossBp=div(perday(yes*gross),ny),feesBp=div(perday(yes*fee),ny))
 contrast=observed-div(perday(no*nets[0]),nn)
 matched=np.zeros(J);weight=np.zeros(J)
 for group in (1,2,3):
  u=yes&(turn==group);v=no&(turn==group);left=perday(u);right=perday(v)
  diff=div(perday(u*nets[0]),left)-div(perday(v*nets[0]),right)
  wt=left*(right>0);matched+=np.nan_to_num(diff)*wt;weight+=wt
 liquidity=div(matched,weight)
 counts={k:perday(v&yes)for k,v in [('minLotShareOver1pct',thin),('netNegative',neg),('netAtOrBelowMinus500Bp',nets[0]<=-500),('pathLowAtOrBelowMinus500Bp',risk<=-500),('entryGapMinus3',gap3),('entryGapMinus5',gap5)]}
 counts.update({k:perday(passAll&(status==k))for k in statusKeys})
 assert np.all(tots==ny+sum(counts[k]for k in statusKeys))
 rs=[]
 for env,g in environments.items():
  passes=int(tots[g].sum());failures=int(totf[g].sum());cells=int(K*g.sum())
  expected=passes+failures
  n=int(ny[g].sum());controls=int(nn[g].sum())
  pairs=g&np.isfinite(contrast);lo,hi,reps,pos=interval(np.where(g,contrast,np.nan),env)
  q=dict(declaredKey=key,environment=env,support=version,reason=reason or ('no-days' if not cells else 'no-eligible-windows' if not expected else 'no-hit' if not passes else 'no-price-pair' if not n else ''),
      days=int(g.sum()),symbolDays=cells,passRows=passes,failRows=failures,unknownOrOutside=cells-expected,hitsWithPrice=n,controlsWithPrice=controls,
      daysWithPricedHits=int((ny[g]>0).sum()),pricedSymbols=int(yes.reshape(K,J)[:,g].any(1).sum()),pairedDays=int(pairs.sum()),matchedHits=int(weight[g].sum()),matchedDays=int(np.isfinite(liquidity[g]).sum()))
  q.update({k:int(v[g].sum())for k,v in counts.items()});q.update({k:mn(v[g])for k,v in d.items()})
  q.update(dailyDeltaBp=mn(contrast[g]),lower95Bp=lo,upper95Bp=hi,replicates=reps,positiveReplicates=pos,turnoverMatchedDeltaBp=mn(liquidity[g]))
  rs.append(q)
 return rs
if '--warm' in sys.argv:
 data=[a for q in extra for a in profile(*q)]
 table('warm-technical.csv',data);print(len(data));sys.exit(0)
if '--common' in sys.argv:
 import runpy
 runpy.run_path(str(Path(__file__).with_name('common.py')),init_globals=globals().copy());sys.exit(0)
if '--drift' in sys.argv:
 import runpy
 runpy.run_path(str(Path(__file__).with_name('panel-drift.py')),init_globals=globals().copy());sys.exit(0)
main=[a for q in declared for a in profile(*q)]
tech=[a for q in technical for a in profile(*q)]
table('panel-matrix.csv',main);table('panel-technical.csv',tech)
assert len(main)==len(environments)*54
counts=Counter(status)
s=dict(archive={n:sha(D/(n+'.json.gz'))for n in ['panel','panel-extra','extended','exchange','panel-trend','panel-fixed']},plan=P['summary']['plan'],styleFile=sha(sty),indexChecks=len(idx)*len(styrows),
  denominator=W,labels=counts,environmentDays={k:int(v.sum())for k,v in environments.items()},matchedFamilies=Counter(map(str,familyHits)),registryLeaves=len(reg),registryCells=len(main),
  registrySupplied=sum(bool(r['hitsWithPrice'])for r in main),allPeriodWithPrice=sum(r['environment']=='all'and bool(r['hitsWithPrice'])for r in main),
  technicalRows=len(tech),scope='Late SZSE 1815 stocks. Conditional arithmetic event returns, signal-day equal weighting, complete-source controls, no portfolio or queue simulation. Paired uncertainty uses a five-day moving block bootstrap over all 60 trading dates, never over compressed nonempty dates. No variable selection or multiple-comparison significance. No early signal or approval.',
  eligibility='Original rule check status on continuous clean prefixes. For the two fixed common-coverage family tests only, pass means at least two families, fail exactly one, outside includes no hits and incomplete inputs. None of the descriptive matrix cells certifies a native full strategy.',
  versionScope='Original 54 declared keys. Native leaves lack qualifying timestamps or required side inputs. One late, auditable evaluation of each eligible research and playbook leaf. Supplied if at least one dated priced hit was observed, zero-hit controls remain explicit.',
  dimensionScope='Large/small and growth/value use signs of the observed same-day index pair difference. No terminal constituents assigned historically. Ties explicit. Families are source-defined, not statistically independent.',
  bootstrap=dict(seed=168,repetitions=1000,startsSHA256=sha256(starts.astype('<i4').tobytes()).hexdigest(),note='Daily deltas for paired dates only. Do not report a percentile interval if <2 paired dates or <800 nonempty block samples. This reporting rule is a constraint on the statistical display, not an acceptance condition.'),
  csv={k:sha(O/k)for k in ['panel-matrix.csv','panel-technical.csv']})
dump('panel-matrix.json',s)
print(s)
