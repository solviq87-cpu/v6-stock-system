"""Independent prefix-Fraction check of one NEW window-path observation only.
Imports never execute verification. No JS, original predicates or new labels.
"""
from pathlib import Path
from fractions import Fraction as F
import hashlib,json,sys,os
HERE=Path(__file__).resolve().parent;ROOT=HERE.parents[4]
H=[1,3,5,10,20]
GROUPS=[p+'-volume-'+v for p in ['underwater-up','underwater-flat','underwater-down','at-window-peak'] for v in ['below','equal','above']]+['insufficient-prior20-or-volume']
sha=lambda b:hashlib.sha256(b).hexdigest()
def raw(p,limit=2*1024*1024):
 p=Path(p)
 if p.is_symlink() or not p.is_file():raise ValueError('requires regular non-symlink file')
 b=p.read_bytes()
 if len(b)>limit:raise ValueError('bounded input exceeded')
 return b
def read(p,pin=None,exact=False,limit=2*1024*1024):
 b=raw(p,limit)
 if pin:assert len(b)==pin['bytes'] and sha(b)==pin['sha256']
 return json.loads(b,parse_float=F) if exact else json.loads(b)
def fraction_trace(bars):
 # Independent implementation: every row finds the LAST maximum in its own
 # prefix. No future minimum, maximum, recovery date or label can enter a row.
 rows=[]
 for i,b in enumerate(bars):
  peak_value=max(x['close'] for x in bars[:i+1]);peak=max(j for j in range(i+1) if bars[j]['close']==peak_value)
  age=i-peak;direction='unknown' if not i else 'up' if b['close']>bars[i-1]['close'] else 'down' if b['close']<bars[i-1]['close'] else 'flat'
  prior=bars[max(0,i-20):i]
  valid=i>=20 and isinstance(b['volume'],int) and not isinstance(b['volume'],bool) and b['volume']>0 and all(isinstance(x['volume'],int) and not isinstance(x['volume'],bool) and x['volume']>0 for x in prior)
  mean=F(sum(x['volume'] for x in prior),20) if valid else None
  relation='unknown' if mean is None else 'below' if b['volume']<mean else 'equal' if b['volume']==mean else 'above'
  state='underwater-'+direction if age else 'at-window-peak'
  recovered=bool(i and rows[-1]['underwater'] and not age)
  rows.append({'index':i,'date':b['date'],'prefixLength':i+1,'windowPeakIndex':peak,'windowPeakDate':bars[peak]['date'],'underwater':bool(age),'underwaterObservedBars':age,'drawdownPct':100*(1-b['close']/peak_value),'closeDirection':direction,'recoveredAtThisClose':recovered,'volumeReference':None if mean is None else {'priorCount':20,'excludesCurrent':True,'totalPriorShares':sum(x['volume'] for x in prior),'meanPriorShares':float(mean)},'volumeRelation':relation,'group':state+'-volume-'+relation if valid else 'insufficient-prior20-or-volume','scope':'window-prefix-only; not historical decision evidence'})
 episodes=[];i=0
 while i<len(rows):
  if not rows[i]['underwater']:i+=1;continue
  start=i
  while i+1<len(rows) and rows[i+1]['underwater']:i+=1
  end=i;peak=rows[start]['windowPeakIndex'];trough=min(range(start,end+1),key=lambda j:bars[j]['close']);done=end+1<len(rows)
  episodes.append({'episodeId':len(episodes)+1,'peakIndex':peak,'peakDate':bars[peak]['date'],'firstUnderwaterIndex':start,'firstUnderwaterDate':bars[start]['date'],'troughIndex':trough,'troughDate':bars[trough]['date'],'lastUnderwaterIndex':end,'lastUnderwaterDate':bars[end]['date'],'underwaterObservedBars':end-start+1,'upObservationsWhileUnderwater':sum(rows[j]['closeDirection']=='up' for j in range(start,end+1)),'completed':done,'recoveryIndex':end+1 if done else None,'recoveryDate':bars[end+1]['date'] if done else None,'maxDrawdownPct':max(rows[j]['drawdownPct'] for j in range(start,end+1)),'baselineScope':'window-only-prior-peak; earlier-history-unknown'})
  i+=1
 summary={'maxDrawdownPct':max(r['drawdownPct'] for r in rows),'maxUnderwaterObservedBars':max(r['underwaterObservedBars'] for r in rows),'ongoingUnderwaterObservedBars':rows[-1]['underwaterObservedBars'],'completedUnderwaterObservedBars':[e['underwaterObservedBars'] for e in episodes if e['completed']]}
 return rows,episodes,summary
def stats(values):
 v=sorted(values);n=len(v)
 return {'n':n,'up':sum(x>0 for x in v),'down':sum(x<0 for x in v),'flat':sum(x==0 for x in v),'meanPct':sum(v,F(0))/n if n else None,'medianPct':(v[n//2] if n%2 else (v[n//2-1]+v[n//2])/2) if n else None,'minPct':v[0] if n else None,'maxPct':v[-1] if n else None}
def main():
 if os.environ.get('DTL14_UNDERWATER_AUTHORIZED')!='reviewed-once' or len(sys.argv)!=5:raise ValueError('exact approved mapping, frozen actual-result identity, output, plan SHA required')
 mf,actual_manifest,out,plan_sha=sys.argv[1:];out=Path(out);pb=raw(HERE/'plan.json');assert sha(pb)==plan_sha;plan=json.loads(pb)
 mapping=read(mf,plan['privateInputMapping']);frozen=read(actual_manifest);assert frozen['planSha256']==plan_sha and frozen['methodId']==plan['methodId']
 assert frozen['runId']==plan['primaryRunId'];assert frozen['result']['basename']=='result.json';assert frozen['actualPrimaryExit']==0
 actual=read(out/'result.json',frozen['result'],limit=8*1024*1024);assert actual['sourceCommit']==frozen['sourceCommit'];assert actual['planSha256']==plan_sha
 before={str(HERE/'plan.json'):sha(pb),str(Path(mf)):sha(raw(mf)),str(Path(actual_manifest)):sha(raw(actual_manifest)),str(out/'result.json'):sha(raw(out/'result.json',8*1024*1024))}
 for p in plan['sources']+plan['tools']:
  b=raw(ROOT/p['path']);assert len(b)==p['bytes'] and sha(b)==p['sha256'];before[str(ROOT/p['path'])]=p['sha256']
 diffs=[];count=0
 def compare(expected,got,at):
  nonlocal count
  if isinstance(expected,dict):
   if not isinstance(got,dict) or set(expected)!=set(got):
    count+=1;diffs.append({'at':at,'expectedKeys':list(expected),'actualKeys':list(got) if isinstance(got,dict) else got});return
   for k,v in expected.items():compare(v,got[k],at+'/'+k)
  elif isinstance(expected,list):
   if not isinstance(got,list) or len(expected)!=len(got):
    count+=1;diffs.append({'at':at,'expectedLength':len(expected),'actualLength':len(got) if isinstance(got,list) else None});return
   for i,v in enumerate(expected):compare(v,got[i],at+'/'+str(i))
  else:
   count+=1
   if isinstance(expected,F):ok=isinstance(got,(int,float)) and not isinstance(got,bool) and abs(F(str(got))-expected)<=F('1e-9')
   elif isinstance(expected,float):ok=isinstance(got,(int,float)) and not isinstance(got,bool) and expected==got
   else:ok=type(got) is type(expected) and expected==got
   if not ok:diffs.append({'at':at,'expected':str(expected) if isinstance(expected,F) else expected,'actual':got})
 compare(plan['resultFlags'],actual['flags'],'flags');compare(plan['scientificLimits'],actual['limitations'],'limitations')
 compare(GROUPS,actual['groups'],'groups');compare(H,actual['horizons'],'horizons')
 compare(plan['symbols'],[c['symbol'] for c in actual['cases']],'symbols')
 for pin in plan['inputs']:
  c=next(x for x in mapping['cases'] if x['symbol']==pin['symbol']);inp=read(c['inputPath'],pin['input'],True);lab=read(c['labelPath'],pin['labels'],True);bars=inp['stock']['bars'];labels=lab['rows'];got=next(x for x in actual['cases'] if x['symbol']==pin['symbol']);sym=pin['symbol']
  before[c['inputPath']]=pin['input']['sha256'];before[c['labelPath']]=pin['labels']['sha256']
  assert inp['stock']['symbol']==lab['plan']['symbol']==sym;assert inp['retrievedAt']==pin['firstKnownAt'] and inp['rawHash']==pin['rawSha256'];assert lab['plan']['sourceCommit']==plan['labelProducerCommit'];assert lab['plan']['inputReceiptSha256']==pin['input']['sha256'];assert lab['plan']['providerRawSha256']==pin['rawSha256'];assert len(bars)==len(labels)==500
  states={}
  for i,(b,l) in enumerate(zip(bars,labels)):
   assert b['date']==l['date'] and b['knownAt']==l['sourceFirstKnownAt']==pin['firstKnownAt'] and (not i or b['date']>bars[i-1]['date'])
   assert all(b[k]>0 for k in ['open','high','low','close']) and b['high']>=max(b['open'],b['close']) and b['low']<=min(b['open'],b['close'])
   assert [x['horizon'] for x in l['labels']]==H
   for x in l['labels']:
    states[x['state']]=states.get(x['state'],0)+1
    if x['state']=='available-provided-observation':assert x['priceChangePct'] is not None and x['targetDate']==bars[i+x['horizon']]['date']
    else:assert x['state']=='beyond-provided-window' and x['priceChangePct'] is None and x['targetDate'] is None and i+x['horizon']>=500
  assert states=={'available-provided-observation':2461,'beyond-provided-window':39}
  rows,episodes,summary=fraction_trace(bars)
  recent=[r for r in rows if r['date']>=plan['recentFrom']]
  recent_expected={'requestedFrom':plan['recentFrom'],'actualFrom':recent[0]['date'] if recent else None,'actualThrough':recent[-1]['date'] if recent else None,'providedRows':len(recent),'groupCounts':{g:sum(r['group']==g for r in recent) for g in GROUPS},'terminalState':recent[-1] if recent else None,'scope':'same frozen classifications, not a separate scan or market health sample'}
  compare(recent_expected,got['recentSlice'],sym+'/recentSlice')
  compare(rows,got['rows'],sym+'/rows');compare(episodes,got['episodes'],sym+'/episodes');compare(summary,got['pathSummary'],sym+'/pathSummary')
  for k,v in summary.items():compare(v,got['originalWholeWindowCheck']['pathRisk'][k],sym+'/originalWholeWindow/'+k)
  for h in H:
   groups=next(x for x in got['horizons'] if x['horizon']==h)['byGroup'];compare(GROUPS,list(groups),sym+'/'+str(h)+'/groupIds')
   for group in GROUPS:
    ls=[next(x for x in labels[i]['labels'] if x['horizon']==h) for i,row in enumerate(rows) if row['group']==group];lc={}
    for x in ls:lc[x['state']]=lc.get(x['state'],0)+1
    expected={'formationRows':len(ls),'labelStates':lc,**stats([x['priceChangePct'] for x in ls if x['state']=='available-provided-observation'])}
    compare(expected,groups[group],sym+'/'+str(h)+'/'+group)
  compare({'uniqueSlots':2500,'states':states,'priceLabelsRecomputed':0,'sourceCommit':plan['labelProducerCommit']},got['labelReuse'],sym+'/labelReuse')
 changes=[p for p,h in before.items() if sha(raw(p,8*1024*1024))!=h]
 result={'schemaVersion':1,'methodId':plan['methodId'],'operation':'independent-prefix-Fraction-and-saved-label-grouping','status':'verified' if not(diffs or changes) else 'differences-or-changes-preserved','planSha256':plan_sha,'sourceCommit':frozen['sourceCommit'],'actualResultSha256':frozen['result']['sha256'],'comparisonCount':count,'differences':diffs,'sourceChanges':changes,'numericAbsoluteTolerance':'1e-9 for derived price percentages and saved-label statistics only','stateCountDateAndGroupTolerance':'none','volumeMeanCheck':'exact Python float of Fraction(sum,20); relation itself exact Fraction','old600000Calls':0,'originalPredicatesCalled':0,'priceLabelsRecomputed':0,'newMarketRequests':0,'canTrade':False,'canNotify':False,'canTrain':False,'pointInTimeCertified':False,'sourceAuthenticated':False,'outOfSample':False,'condition14aAccepted':False,'condition14bAccepted':False}
 with (out/'independent.json').open('x',encoding='utf-8') as f:json.dump(result,f,ensure_ascii=False,indent=2,allow_nan=False);f.write('\n')
 print(json.dumps({'status':result['status'],'comparisonCount':count,'differences':len(diffs),'sourceChanges':changes}));return 1 if diffs or changes else 0
if __name__=='__main__':sys.exit(main())
