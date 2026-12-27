"""Original archived arms and actual later observations. Read the same closed membership before any outcome."""
from pathlib import Path
from decimal import Decimal as D,ROUND_HALF_UP,ROUND_CEILING,ROUND_FLOOR
from collections import Counter,defaultdict
import hashlib,csv,json,re,os,sys,statistics as st
if not __debug__:raise RuntimeError('Assertions required')
O=Path(__file__).resolve().parent;R=Path(sys.argv[1]);P=Path(os.environ['FAYO_PRIVATE'])/'relay'
get=lambda p:json.loads(p.read_bytes());sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();S=get(O/'inputs.json');plan=get(O/'plan.json')
def read(n):
 f='fayo-1149-'+n+'.json';p=R/'docs/validation'/f;assert sha(p)==S['sourceBytes'][f];return get(p)
pool=read('pool-review')['pair'];ranking=read('relay-ranking')['strategy'];groups=read('daily-themes');receipt=read('relay-receipts')
sealed=plan['selection'];broke=sorted(r['code']for r in pool['items']if r['broken']);day=plan['selectionDay'];nextday='2026-12-21'
selected={x['code']:x for x in ranking['decisions']};prior={x['code']:x for x in pool['items']}
assert len(prior)==67 and len(selected)==50 and sorted(selected)==sealed
count=Counter(x['level']for x in selected.values());assert count=={x['level']:x['count']for x in receipt['sealedByLevel']}=={1:40,2:8,3:2}
def lane(r):return 'first' if r['level']==1 else 'relay'
for arm in ['first','relay']:
 members=[r for r in selected.values()if lane(r)==arm];assigned=sorted([r for r in members if r['status']=='ranked'],key=lambda r:r['rank'])
 assert [r['rank']for r in assigned]==list(range(1,len(assigned)+1))
 assert [r['score']for r in assigned]==sorted([r['score']for r in assigned],reverse=True)
 assert min(r['score']for r in assigned)>=ranking['floor']
for c,r in selected.items():
 source=prior[c];assert r['breakCount']==source['breakCount'] and r['firstSeal']==source['firstSealTime'].replace(':','')and r['sealAmount']==source['sealedFundsCny']
 assert r['history']['receivedAt']<=ranking['knownAt'] and r['history']['bars']>=25 and r['level']==source['limitUpDays']
 assert r['status']in['ranked','excluded'] and r['reason']
 if r['status']=='excluded' and r.get('score')!=None:assert r['score']<ranking['floor']
def why(x):
 if x['status']=='ranked':return 'ranked'
 if x['reason']=='未达原排序门槛':return 'score'
 if '非主流'in x['reason']:return 'weak-mainline'
 return 'other'
byTheme={t['name']:t['codes']for t in groups['groups']['themes']};comp={t['name']:t for t in groups['comparison']['rows']}
assert set(byTheme)==set(comp) and len(byTheme)==148
codeThemes=defaultdict(set);continued=defaultdict(set);newly=defaultdict(set);multi=defaultdict(set)
for name,codes in byTheme.items():
 m=comp[name];assert len(codes)==len(set(codes))==m['today']
 for c in codes:
  codeThemes[c].add(name)
  if len(codes)>1:multi[c].add(name)
  if m['prior']==0:newly[c].add(name)
 assert set(m['continued'])<=set(codes) and len(m['continued'])<=m['prior']
 for c in m['continued']:continued[c].add(name)
assert sorted(codeThemes)==sealed
roles={m['code']:m['roles']for m in groups['groups']['leaders']};assert sorted(roles)==sealed
for k in sealed:
 m=next(t for t in groups['groups']['leaders']if t['code']==k);assert m['score']==selected[k]['level']
 for role in roles[k]:
  this=byTheme[role['theme']];top=max(selected[c]['level']for c in this)
  tops=[c for c in this if selected[c]['level']==top];first=min(selected[c]['firstSeal']for c in tops)
  assert top>=2 and [c for c in tops if selected[c]['firstSeal']==first]==[role['leader']]
  assert (k==role['leader'])==(role['role']=='已核龙头')
  assert k in this
def frozen(c):
 r=selected[c]
 return dict(code=c,lane=lane(r),level=r['level'],status=r['status'],rank=r.get('rank'),score=r.get('score'),rejectionBasis=why(r),firstSealAtAuction=r['firstSeal']=='092500',reopened=r['breakCount']>0,sealPositive=r['sealAmount']>0,themes=len(codeThemes[c]),sameNameContinued=len(continued[c]),themesNewlyPresent=len(newly[c]),themesWithMultipleStocks=len(multi[c]),leaderRoles=sum(v['role']=='已核龙头'for v in roles[c]),helperRoles=sum(v['role']=='助攻'for v in roles[c]))
fixed=[frozen(c) for c in sealed]
fp=hashlib.sha256(json.dumps(fixed,sort_keys=True,separators=(',',':')).encode()).hexdigest()
out=dict(pin=S['pin'],inputs=sha(O/'inputs.json'),original=plan['snapshot'],membership=fp,selectionDay=day,firstOutcome=nextday,declaredAt=ranking['knownAt'],noLiveDecision=True,originalFloor=ranking['floor'],byReason=dict(Counter(r['rejectionBasis']for r in fixed)),levels=count,rawRanked=len([r for r in fixed if r['status']=='ranked']))
out['themes']=dict(names=len(byTheme),membershipLinks=sum(map(len,byTheme.values())),multipleMemberNames=sum(len(v)>1 for v in byTheme.values()),stocksWithMultipleTags=sum(len(v)>1 for v in codeThemes.values()),uniqueCodes=len(codeThemes),newNames=sum(m['prior']==0 for m in comp.values()),namesWithPrior=sum(m['prior']>0 for m in comp.values()),priorLinksOnlyForListedNames=sum(m['prior']for m in comp.values()),priorOnlyUnknown=True,previousPoolSize=groups['comparison']['prior'],continuedLinks=sum(len(m['continued'])for m in comp.values()),continuedStocks=sum(r['sameNameContinued']>0 for r in fixed),roles=sum(len(v)for v in roles.values()),sectorCountReportedSeparately=len(set(r['sector']for r in selected.values())))
assert sha(P/'bars.json')==S['privateBars'];raw=get(P/'bars.json')
actual=read('pool-recovered');nextLevels={c:t['boards']for t in actual['tiers'] for c in t['codes']};nextBreaks={r['code']for r in actual['brokenRows']};assert len(nextLevels)==actual['sealed']==86 and len(nextBreaks)==actual['broken']==31
assert set(nextLevels).isdisjoint(nextBreaks)
def band(c,ref):
 f=20 if c.startswith(('30','68'))else 10
 return (ref*(100+f)+50)//100,(ref*(100-f)+50)//100
def bp(a,b):return round((a-b)*10000/b,6)
def calculate(c):
 close=raw[c][day]['c'];r=raw[c][nextday];p,o,h,l,z=[r[k]for k in 'pohlc'];assert p==close
 u,d=band(c,p);up=z==u;touch=h==u
 later=raw[c]['2026-12-23'];last=raw[c]['2026-12-25']
 codeStatus='separate-halt-ST'if c=='603360'else 'no-recorded-change'
 refStatus='sealed'if c in nextLevels else 'broken'if c in nextBreaks else 'neither'
 priceStatus='sealed'if up else 'broken'if touch else 'neither'
 match=(refStatus==priceStatus)and (c not in nextLevels or (selected.get(c,{}).get('level',0)+1==nextLevels[c]))
 return dict(exchangeGroup='SH-STAR'if c.startswith('68')else'SZ-GEM'if c.startswith('30')else'SH-main'if c.startswith('6')else'SZ-main',openingBp=bp(o,p),gap3=int(100*o<=97*p),gap5=int(100*o<=95*p),gap3Exact=int(100*o==97*p),gap5Exact=int(100*o==95*p),openingAtUpper=int(o==u),adverseBp=bp(l,o),recoveredClose=int(z>=p),openPlus3=int(100*o>=103*p),plus3CloseBelowOpen=int(100*o>=103*p and z<o),closeBelowOpen=int(z<o),t1Bp=bp(z,p),t3Bp=bp(later['c'],p),t5Bp=bp(last['c'],p),nextPriceStatus=priceStatus,nextArchiveStatus=refStatus,nextLevel=nextLevels.get(c),nextMatch=match,eligibilityCaveat=codeStatus)
rows=[dict(r,**calculate(r['code']))for r in fixed]
others=[dict(code=c,status='broken-unranked',**calculate(c))for c in broke]
assert fp==hashlib.sha256(json.dumps([frozen(c)for c in sealed],sort_keys=True,separators=(',',':')).encode()).hexdigest()
out['poolMismatches']=[dict(code=r['code'],price=r['nextPriceStatus'],pool=r['nextArchiveStatus'],level=r['nextLevel'])for r in rows+others if not r['nextMatch']]
def mean(v):return round(st.fmean(v),6)if v else None
def desc(rs):
 hits=lambda k:sum(r[k]for r in rs)
 return dict(n=len(rs),gap3=hits('gap3'),gap5=hits('gap5'),openPlus3=hits('openPlus3'),openPlus3CloseBelow=hits('plus3CloseBelowOpen'),openingAtUpper=hits('openingAtUpper'),gap3Recovered=sum(r['recoveredClose']and r['gap3']for r in rs),recoveredAtClose=hits('recoveredClose'),sealed=sum(r['nextPriceStatus']=='sealed'for r in rs),broken=sum(r['nextPriceStatus']=='broken'for r in rs),neither=sum(r['nextPriceStatus']=='neither'for r in rs),sameAsNextPool=sum(r['nextMatch']for r in rs),meanOpeningBp=mean([r['openingBp']for r in rs]),meanLowFromOpenBp=mean([r['adverseBp']for r in rs]),targets={h:dict(observed=len(rs),up=sum(r[f't{h}Bp']>0 for r in rs),flat=sum(r[f't{h}Bp']==0 for r in rs),down=sum(r[f't{h}Bp']<0 for r in rs),meanBp=mean([r[f't{h}Bp']for r in rs]))for h in [1,3,5]},notYetObservable={h:len(rs)for h in [10,20,60]})
def subset(**kw):return [r for r in rows if all(r[k]==v for k,v in kw.items())]
bins={'all':rows,'ranked':subset(status='ranked'),'excluded':subset(status='excluded'),'brokenOutsideOriginalRanking':others}
for k in ['first','relay']:
 for v in ['ranked','excluded']:bins[k+'-'+v]=subset(status=v,lane=k)
for k in ['weak-mainline','score','other']:bins['excluded-'+k]=subset(rejectionBasis=k)
for k in ['firstSealAtAuction','reopened','sameNameContinued','themesWithMultipleStocks','leaderRoles','helperRoles','themesNewlyPresent']:
 for flag in [True,False]:bins[k+'-'+str(int(flag))]=[r for r in rows if bool(r[k])==flag]
for k in ['SZ-main','SH-main','SZ-GEM','SH-STAR']:bins[k]=subset(exchangeGroup=k)
for k in ['ranked','excluded','all']:
 bins[k+'-main']=[r for r in bins[k]if r['exchangeGroup'].endswith('-main')]
for k in [1,2,3]:bins['level'+str(k)]=subset(level=k)
bins['POOL05']=bins['level1'];bins['POOL06']=bins['level2'];bins['POOL07']=bins['level2']+bins['level3']
for k in ['POOL05','POOL06','POOL07']:
 assert len(bins[k])==receipt['roles']['edit']['pools'][k]['rows']
out['groups']={k:desc(v)for k,v in bins.items()}
out['linkWeightedCrossCheck']=desc([r for r in rows for _ in range(r['themes'])])
out['scope']=['Only 50 sealed names are original strategy decisions. Broken-only list is separate. POOL07 includes POOL06. Same-name continuation needs a familiar security, not merely a previously listed theme. Name strength is the number of associated codes. Multiple theme links for one security are not independent observations.','Raw price changes use the 12/18 close through the 12/21 opening/close, 12/23 and 12/25 closes. No substitution of trading sessions for a suspended security. Do not remove the later ST decision retroactively. One cross-section, no independent effectiveness conclusion.','A price touching a limit does not prove execution. Candidate risk, trade authorization and formal weights unchanged.']
def save(file,items):
 with (O/file).open('w')as f:
  fields=list(dict.fromkeys(k for r in items for k in r))
  w=csv.DictWriter(f,fieldnames=fields,lineterminator='\n');w.writeheader();w.writerows(items)
 return sha(O/file)
out['details']=save('cohort.csv',rows+others)
perTheme=[]
for j,t in enumerate(groups['groups']['themes']):
 rs=[r for r in rows if r['code'] in t['codes']];key=t['name'];base=comp[key]
 assert len(rs)==t['strength']==base['today']
 perTheme.append(dict(index=j,reportedToday=len(rs),priorForThisName=base['prior'],continued=len(base['continued']),ranked=sum(r['status']=='ranked'for r in rs),gap3=sum(r['gap3']for r in rs),gap5=sum(r['gap5']for r in rs),closedUpLimit=sum(r['nextPriceStatus']=='sealed'for r in rs)))
out['themeRows']=save('theme-rows.csv',perTheme)
(O/'cohort.json').write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n')
print(out['byReason'],out['themes'],out['poolMismatches'])
for key in ['all','ranked','excluded','excluded-score','brokenOutsideOriginalRanking','POOL05','POOL06','POOL07']:
 r=out['groups'][key];print(key,[r[k]for k in ['n','gap3','gap5','openPlus3','openPlus3CloseBelow','openingAtUpper','sealed','broken','neither']], [r['targets'][n]['meanBp']for n in [1,3,5]])
