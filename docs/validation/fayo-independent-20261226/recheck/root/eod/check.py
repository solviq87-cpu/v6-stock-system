"""Verify the SYS46 evidence and independently reprice the four reference windows.
python3 -B check.py CANDIDATE EVIDENCE RESULT_DIRECTORY
RESULT_DIRECTORY contains the three series, cards.json and checks from combined.sh.
Only prints aggregate numbers. Does not create any trading or registration record.
"""
import json,hashlib,sys,subprocess,re,collections
from pathlib import Path
from decimal import Decimal as D
from fractions import Fraction as Q
C,E,P=map(Path,sys.argv[1:])
assert __debug__ and subprocess.check_output(['git','-C',C,'rev-parse','HEAD'],text=True).strip()=='3e29ad446a3b3f053d8090ed46a85015617723fe'
S=E/'strategy'
def get(f):return json.loads(f.read_bytes())
def digest(f):return hashlib.sha256(f.read_bytes()).hexdigest()
def refuse(v):
 assert v['researchOnly'] is True
 for k in ('verifiedLive','prospectiveCertified','canTrade','canNotify','autoPromotion','eligibleForPromotion','productionWeightsChanged'):assert v[k] is False
allDays=[]
info={}
for year in (2026,2027):
 f=C/('V6_BO/config/research-calendar-%d.json'%year)
 cal=get(f)
 dates=[a['date'] for a in cal['sessions'] if a['open']]
 assert len(dates)==len(set(dates))
 allDays+=dates
 info[year]=dict(file=digest(f),firstObservedAt=cal['firstObservedAt'],days=len(dates))
assert sorted(set(allDays))==allDays
def offset(day,n):return allDays[allDays.index(day)+n]
assert offset('2026-12-31',1)=='2027-01-04' and offset('2027-04-30',1)=='2027-05-06'
r=get(P/'cards.json')
assert r['synthetic'] and r['liveForwardDaysAdded']==0
t=r['reader']['forward60']
assert [r['reader'][k] for k in ('editor','viewer','viewerData','readOnly')]==[200,403,False,True]
assert (t['elapsed'],t['recorded'],t['missing'])==(60,4,56)
refuse(t)
assert {(row['width'],row['card']) for row in r['cards']}=={(w,k) for w in (390,1280) for k in ('C21','C32')}
for row in r['cards']:
 text=' '.join(row['lines'])
 assert '缺 56 天' in text and '可核价格 6 条' in text and '禁止自动晋级' in text
base=get(S/'capture-before.json');a=get(P/'capture.json')
assert get(S/'capture-after.json')==a
assert base['counts']['baddirectFrozen']==26 and base['counts']['badagentFrozen']==23
for stage in (base,a):
 c=stage['counts'];assert [c[k] for k in ('bad','ok','okdirectFrozen','okagentFrozen')]==[27,6,6,6]
assert a['counts']['baddirectFrozen']==a['counts']['badagentFrozen']==0
assert len(a['reads'])==8 and all(x['untouched'] for x in a['reads'])
for x in a['reads']:
 valid=x['title'] in ('unchanged','restored-exact-original')
 assert (x['direct']['status']=='recorded')==valid and ((x['readback'] or {}).get('status')=='recorded')==valid
series={}
for mode,ks in (('full',list(range(61))),('sparse',[0,60]),('mixed',[0,1,5,20,59,60])):
 v=get(P/(mode+'.json'));last=v['last'];refuse(last)
 assert v['mode']==mode and v['node']=='v22.23.4' and v['synthetic'] and not v['scheduleChanged'] and v['realForwardAdded']==0
 assert v['head']==r['revision'] and len(v['source'])==4
 assert all(a['source'][path]==value for path,value in v['source'].items())
 assert [p['k'] for p in v['rows']]==ks and len({p['archive'] for p in v['rows']})==len(ks)
 assert v['subprocessReads']==[i for i in ks if i in [0,1,5,20,59,60]]
 for i,row in enumerate(v['rows']):
  k=ks[i]
  assert (row['day'],row['recorded'],row['missing'])==(offset('2026-11-16',k),i,k-i)
  assert row['readVerified'] and row['previewReadOnly'] and row['duplicate']=='unchanged'
  for h in (1,5,20,60):
   expected={'observed':6} if k>=h else {'calendar-incomplete':6}
   if k==h==60 and mode=='mixed':expected={'observed':4,'exactZero':1,'missing-or-suspended':1,'corporate-action-unresolved':1}
   assert row['tally'][str(h)]==expected
 assert [last['recorded'],last['missing']]==[len(ks)-1,61-len(ks)]
 series[mode]=dict(realForwardAdded=0,applications=len(ks),restarts=len(v['subprocessReads']),end=v['rows'][-1])
# Independent exact calculation. The same end of the period is used for every target panel.
history=get(P/'forward.json')
baseline=get(S/'forward.json')
for x in [history,baseline]:del x['executedAt']
assert history==baseline
native=history['mechanics']
assert native['restart']['revision']==native['idempotent']==61 and native['guards']['lateEligibility']==[0]*4
assert native['arithmetic']==24*sum(61-h for h in [1,5,20,60]) and native['pending']==24*sum([1,5,20,60])
assert native['summary']['canTrade'] is native['summary']['canNotify'] is False
for item in native['appendedCalendarReadOnly']:
 assert item['status']=='pending' and item['priceReturnPct'] is None
 assert item['targetDate']==offset('2026-12-25',item['tradingDays'])
f=C/'docs/validation/fayo-wb122-real-market-input-20261225.json'
assert digest(f)==get(S/'plan.json')['wb122']
hist=json.loads(f.read_bytes(),parse_float=D)
days=hist['tradeDates'];assert len(days)==len(set(days))==389
assert days[-120:]==[day for day in allDays if day<=days[-1]][-120:]
data={}
for item in hist['stocks']:
 code=item['symbol'];d={}
 for b in item['bars']:
  assert b['date'] not in d and b['priceBasis']=='unadjusted' and b['closed'] and b['close']>0
  cents=b['close']*100;assert int(cents)==cents
  d[b['date']]=int(cents)
 data[code]=d
assert len(data)==len(hist['stocks'])==24
actions=get(S/'action-source.json')['events']
def asPct(q):return round(float(q*100),6)
def measures(v):
 xs=sorted(v);n=len(v)
 assert n and len(xs)==n
 return dict(n=n,up=sum(y>0 for y in v),flat=v.count(0),down=sum(y<0 for y in v),meanPct=asPct(sum(xs)/n),medianPct=asPct((xs[(n-1)//2]+xs[n//2])/2),minPct=asPct(xs[0]),maxPct=asPct(xs[-1]))
panels={}
for h in (1,5,20,60):
 allv=[];cross=[];remain=[];log=collections.Counter()
 for code,table in data.items():
  events=[a['day'] for a in actions if a['symbol']==code]
  for i in range(len(days)-60,len(days)):
   start,end=days[i-h],days[i]
   v=Q(table[end]-table[start],table[start])
   allv.append(v)
   touched=[d for d in events if start<d<=end]
   if touched:
    cross.append(v);log.update([code+'@'+d for d in touched])
   else:remain.append(v)
 whole=measures(allv)
 want=native['maturity'][str(h)]
 assert (whole['n'],whole['up'],whole['flat'],whole['meanPct'])==(want['observed'],want['positive'],want['flat'],want['meanPct'])
 assert (days[-60-h],days[-1-h],days[-60],days[-1])==(want['fromSignal'],want['toSignal'],want['fromTarget'],want['toTarget'])
 assert len(remain)+len(cross)==1440
 panels[h]=dict(all=whole,knownAction=measures(cross) if cross else None,otherActionStatusUnknown=measures(remain),actionExposure=log)
t=(P/'replay.tap').read_text()
assert re.findall('^ok [0-9]+ - (.*)$',t,re.M)==get(S/'capture-tests.json')['cases']
assert t.count('\nnot ok ')==0 and '# pass 75\n# fail 0\n# cancelled 0\n# skipped 0\n' in t
print(json.dumps(dict(scope='Engineering fixtures plus independent historical price arithmetic only. The same code and target can enter several windows. Never sum counts as distinct signals. Absence in this partial event archive cannot establish comparability.',input=digest(f),actionSource=digest(S/'action-source.json'),dates=info,series=series,historical=panels,allChangesUnadjusted=True,replayTests=75,liveForwardAdded=0),ensure_ascii=False,indent=1))
