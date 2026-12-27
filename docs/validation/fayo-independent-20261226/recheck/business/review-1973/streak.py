"""Read the three retained REVIEW04 pools. Verify exact limits and streaks from existing, read-only day archives."""
from pathlib import Path
from decimal import Decimal as D,ROUND_HALF_UP
import csv,hashlib,json,subprocess,os,sys,collections
import openpyxl
assert __debug__
here=Path(__file__).resolve().parent
repo,web,venue=map(lambda x:Path(x).resolve(),sys.argv[1:4])
pin='19739e0ab5c7fef6c40ec41002877c2fe1c30e89'
assert subprocess.check_output(['git','-C',repo,'rev-parse','HEAD']).decode().strip()==pin
H=lambda b:hashlib.sha256(b).hexdigest()
def j(p):return json.loads(p.read_bytes())
src={};held=[]
def read(n):
 p=repo/n;b=p.read_bytes();src[n]=H(b);return json.loads(b)
def doc(n):return read('docs/validation/fayo-'+n+'.json')
def add(p,m):
 assert m['status']==200 and m['sha256']==H(p.read_bytes())
 held.append({'file':p.name,'knownAt':m.get('knownAt')or m['receivedAt'],'sha256':m['sha256']})
def num(v):return D(str(v).replace(',',''))
def cents(v):
 x=num(v)*100;assert x==x.to_integral_value();return int(x)
a=doc('1149-closing-continuation')['supplement']['down'];b=doc('1149-down-archive')
u=doc('1149-continuation-recovered');p=doc('1151-browser/review-79330c88/relay/down')
source=web/'emlimit.json';raw=j(source)['data'];add(source,j(here.parent/'raw/limit.json')['receipt']|{'receivedAt':j(web/'emlimit.json.json')['receivedAt']})
assert a['complete']and a['count']==a['total']==12
assert b['packetHash']==u['packetHashes']['down']and u['down']==len(b['rows'])==10
assert set(p['paths'][0]['rows'])==set(p['paths'][1]['rows'])=={r['c']for r in raw['pool']}
assert raw['tc']==len(raw['pool'])==66 and raw['qdate']==20261225
groups={a['day']:[(r['code'],r['days'],cents(r['price']))for r in a['items']],
 b['day']:[(r['source']['c'],r['source']['days'],cents(r['independent']['price']))for r in b['rows']],
 p['day']:[(r['c'],r['days'],cents(D(r['p'])/1000))for r in raw['pool']]}
members={day:{c:k for c,k,_ in rows}for day,rows in groups.items()}
target=set().union(*(set(m)for m in members.values()))
calendar=read('V6_BO/config/research-calendar-2026.json')
days=[s['date']for s in calendar['sessions']if s['open']]
assert not calendar['runtimeEligible']and not calendar['verifiedExternal']
values={}
for window in ['2026-12-072026-12-11','2026-12-142026-12-18','2026-12-212026-12-25']:
 path=venue/('quotes'+window+'.xlsx');add(path,j(Path(str(path)+'.meta')))
 wb=openpyxl.load_workbook(path,read_only=True,data_only=True)
 sheet=wb.active;sheet.reset_dimensions()
 for r in sheet.values:
  if r[1]not in target:continue
  assert (r[0],r[1])not in values
  if num(r[9])<=0:continue
  values[r[0],r[1]]=(cents(r[3]),cents(r[7]),str(r[2]),'SZSE')
 wb.close()
for m in j(here.parent/'raw/comparison.json')['sources']:
 path=web/m['name'];add(path,m)
 for item in json.loads(path.read_bytes().decode('gb18030')):
  c=item['code'].removeprefix('cn_')
  if c not in target or not c.startswith('6'):continue
  assert item['status']==0
  for row in item['hq']:
   assert (row[0],c) not in values
   close=cents(row[2]);delta=cents(row[3])
   values[row[0],c]=(close-delta,close,'','Sohu')
tasks={}
for day,rows in groups.items():
 for c,k,close in rows:
  i=days.index(day);assert i>=k
  for d in days[i-k:i+1]:
   v=values.get((d,c))
   if v is None:continue
   pre,actual,name,provider=v
   if day==d:assert actual==close
   st='ST'in name
   tasks[(d,c)]=dict(code=c,preClose=pre/100,st=st,asOf=d)
module='V6_BO/src/core/a-share-price-limit.js';src[module]=H((repo/module).read_bytes())
code="""const {exactLimitPrices}=require('./src/core/a-share-price-limit');let a=JSON.parse(require('node:fs').readFileSync(0));console.log(JSON.stringify(a.map(t=>{let v=exactLimitPrices(t);if(v.status!=='ok')throw Error('limit');return v.limitDownCents})))"""
computed=json.loads(subprocess.check_output(['node','--require',here.parent/'head-522f/offline.cjs','-e',code],cwd=repo/'V6_BO',input=json.dumps(list(tasks.values())).encode(),env=dict(PATH=os.environ['PATH'])))
limits=dict(zip(tasks,computed))
assert len(tasks)==len(limits)==len(computed)
for (day,c),px in limits.items():
 prior,actual,_,venueName=values[day,c]
 bps=2000 if c.startswith(('30','688'))else 1000
 theoretic=int((D(prior)*(10000-bps)/10000).quantize(D(1),rounding=ROUND_HALF_UP))
 assert px==max(1,min(prior-1,theoretic))
out={'sha':pin,'scope':'Three supplier dates, no new acquisition. Exact per-share tick under the current research rule, assuming ordinary limit eligibility. SZSE bars carry venue reference prices. Shanghai references are derived from Sohu close minus absolute change, not certified venue values. No causal attribution, live trigger, execution or inferred membership on a missing day.','sources':src,'localReceipts':held,'codes':len(target),'uniqueDayChecks':len(computed),'groups':[]}
for day,rows in groups.items():
 summary=collections.Counter();exceptions=[];inputs=[]
 for c,k,close in rows:
  i=days.index(day);expected=days[i-k+1:i+1];left=days[i-k]
  flags=[]
  for d in [left]+expected:
   if (d,c)not in limits:flags.append(None);continue
   pre,actual,name,source=values[d,c];flag=actual==limits[d,c]
   inputs.append([d,c,pre,actual,limits[d,c],source]);flags.append(flag)
  confirmed=flags[1:].count(True);opposite=flags[1:].count(False)
  summary['rows']+=1;summary['consecutiveClaimed']+=k;summary['consecutiveDayTicksMatched']+=confirmed
  summary['terminalTickMatched']+=int(flags[-1]is True);summary['terminalUnobserved']+=int(flags[-1]is None)
  summary['consecutiveGreaterThanOne']+=int(k>1)
  covered=confirmed==k;full=covered and flags[0]is False
  summary['streakPricesComplete']+=int(covered)
  summary['streakIncludingPredecessor']+=int(full)
  summary['mismatches']+=int(bool(opposite)or flags[0]is True)
  if not full:
   exceptions.append({'code':c,'sourceClaim':k,'confirmedLimitDays':confirmed,'missing':[d for d,f in zip([left]+expected,flags)if f is None],
    'oppositeInside':opposite,'predecessorWasLimit':flags[0],
    'predecessorNotListedInOtherCompletePool':left in members and c not in members[left]})
 summary['dailyTraceSHA256']=H(json.dumps(sorted(inputs),separators=(',',':')).encode())
 out['groups'].append({'day':day,'counts':dict(summary),'partialOrConflict':exceptions})
pairs=[]
for sourceDay,rows in groups.items():
 for nextDay,m in members.items():
  if nextDay<=sourceDay:continue
  n=days.index(nextDay)-days.index(sourceDay)
  overlap=[(code,k,m[code])for code,k,_ in rows if code in m]
  pairs.append({'from':sourceDay,'to':nextDay,'tradingSteps':n,'sameSymbols':len(overlap),'unchangedRunContinues':sum(k+n==l for c,k,l in overlap),
   'newSeparateRun':sum(l<=n for c,k,l in overlap),'durationConflict':sum(l!=k+n and l>n for c,k,l in overlap)})
out['overlap']=pairs
print(json.dumps(out,ensure_ascii=False,indent=2))
