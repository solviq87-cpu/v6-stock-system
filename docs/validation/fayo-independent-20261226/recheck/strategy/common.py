"""Invoked by panel-matrix.py --common, for common inputs, common priced dates and benchmarks."""
assert '--common' in sys.argv and len(reg)==54
Q=z('common');U=z('warm-panel');A=matrix(Q['statuses'])
assert sha(D/'common.json.gz')==json.loads((O/'common-source.json').read_bytes())['privateDecisions']
assert len(A)==70020 and A.shape[1]==46
B=np.hstack((np.zeros((W,8),dtype='int8'),A))
elig=np.array([r['prefix']>=61 for r in U['rows']])
assert (B[~elig]==0).all()and int(elig.sum())==Q['summary']['admitted']
usable=(B[elig]!=0).all(0)
assert ((B[elig]!=0).any(0)==usable).all()
assert not any(usable[:8])
shared=elig&exact;eligibleHits=perday(elig)
def daystat(s):
 y=perday(s);return {h:div(perday(s*q),y)for h,q in nets.items()}
baseline=daystat(shared)
allhit=np.zeros(J,bool);commonHits=np.ones(J,bool);cleanBasket=np.ones(J,bool);sameDate={}
for k in np.flatnonzero(usable):
 hit=B[:,k]==1;priced=hit&shared;t=perday(priced)>0
 commonHits&=t;cleanBasket&=(perday(hit)==perday(priced))&t;allhit|=t
 sameDate[k]=daystat(priced)
assert (cleanBasket<=commonHits).all()
out=[];byDay=[]
for j,day in enumerate(dates):
 byDay.append(dict(day=day,eligibleStocks=int(eligibleHits[j]),withPrice=int(perday(shared)[j]),evaluableLeaves=int(usable.sum()),pricedLeaves=int(sum(np.isfinite(v[0][j])for v in sameDate.values())),commonDay=int(commonHits[j]),allBasketsPriced=int(cleanBasket[j])))
for k,r in enumerate(reg):
 sig=B[:,k]==1;fail=B[:,k]==-1;priced=sig&exact;common=priced&np.tile(commonHits,K)
 count=int(sig.sum());quota=perday(priced)
 losses=int((common&neg).sum());settings=r['supportStatus']
 exposure=common.reshape(K,J).sum(1)
 row=dict(declaredKey=r['declaredKey'],support=settings,sourceVersion=r.get('sourceVersion')or '',decision='common-reference'if usable[k]else 'no-historical-native-input')
 if not usable[k] and k>=8:row['decision']='unavailable-fields'
 row.update(total=W,unknown=int((B[:,k]==0).sum()),passes=count,fails=int(fail.sum()),withPrice=int(priced.sum()),commonPricedHits=int(common.sum()),unmatchedPricedHits=int(priced.sum()-common.sum()),uniqueSymbols=int((exposure>0).sum()),largestHitsSameSymbol=int(exposure.max()),commonLosses=losses,worst500=int((common&(risk<=-500)).sum()),commonOver1pct=int((common&thin).sum()))
 row.update({a:int((sig&(status==a)).sum())for a in statusKeys})
 assert row['total']==row['passes']+row['unknown']+row['fails']
 assert count==row['withPrice']+sum(row[a]for a in statusKeys)
 row.update(hitDays=int((quota>0).sum()),commonDays=int(commonHits.sum())if usable[k]else 0,allBasketsPricedDays=int(cleanBasket.sum())if usable[k]else 0)
 for h in nets:
  header='slip'+str(h)
  if usable[k]:
   ar=sameDate[k][h];ref=baseline[h];diff=np.where(commonHits,ar-ref,np.nan)
   lo,hi,rep,positive=interval(diff,None)
   stats=(mn(ar[commonHits]),mn(ref[commonHits]),mn(diff),lo,hi,rep,positive,mn(ar[cleanBasket]),mn((ar-ref)[cleanBasket]))
  else:stats=(None,)*9
  row.update({header+n:v for n,v in zip(('NetBp','ReferenceBp','DeltaBp','Lo95','Hi95','Reps','PositiveReps','StrictNetBp','StrictDeltaBp'),stats,strict=True)})
  row[header+'Position']=None
 out.append(row)
for h in nets:
 f='slip'+str(h)
 values=[r[f+'DeltaBp']for r in out if r[f+'DeltaBp']is not None]
 for r in out:
  if r[f+'DeltaBp'] is not None:r[f+'Position']=1+sum(y>r[f+'DeltaBp']for y in values)
table('common.csv',out);table('common-days.csv',byDay)
meta=dict(plan=sha(O/'common-plan.json'),source=sha(O/'common-source.json'),decisions=sha(D/'common.json.gz'),registry=54,scope='Descriptive conditional positions among fully supplied research leaves only. No other leaf is assigned an identity or rank. Day-balanced same dates and benchmark, same archived OHLC, lot, price, fee, status and slippage tests. Daily baskets contain priced hits only. Show the all-hits-priced sensitivity separately. Benchmark every price-eligible security-day with the same 61-bar prefix. Slippage is a two-sided sensitivity in bp per side. All late receipts. Positive or negative estimates are not tuning recommendations.',
 days=J,denominator=W,complete=int(elig.sum()),priceEligible=int(shared.sum()),available=int(usable.sum()),unsupported=int((~usable).sum()),pricedAnyDays=int(allhit.sum()),pricedAllDays=int(commonHits.sum()),allBasketsPricedDays=int(cleanBasket.sum()),uniqueEligibleSymbols=int((shared.reshape(K,J).sum(1)>0).sum()),eligibleNoMatchingDay=int((shared&~np.tile(commonHits,K)).sum()),csv=sha(O/'common.csv'),daysCsv=sha(O/'common-days.csv'))
dump('common.json',meta);print(meta)
