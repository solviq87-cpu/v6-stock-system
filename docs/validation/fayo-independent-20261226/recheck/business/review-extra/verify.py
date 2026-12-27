"""Join the received Sohu data only to the archived REVIEW04 checks formerly lacking a Shanghai daily close."""
import hashlib,json,subprocess,sys,os
from pathlib import Path
from datetime import datetime
from decimal import Decimal as D,ROUND_HALF_UP
assert __debug__
here=Path(__file__).resolve().parent
repo,web=map(lambda x:Path(x).resolve(),sys.argv[1:3])
pin='54040488e65584a4ce80c9a1e77ad3088028864d'
def git(*args):return subprocess.check_output(['git','-C',repo,*args],env=dict(PATH=os.environ['PATH'],GIT_OPTIONAL_LOCKS='0',GIT_NO_LAZY_FETCH='1'))
assert git('rev-parse','HEAD').decode().strip()==pin
j=lambda p:json.loads(p.read_bytes())
H=lambda b:hashlib.sha256(b).hexdigest()
hashobj=lambda o:H(json.dumps(o,separators=(',',':')).encode())
folder=here.parent/'review-1973';streak=j(folder/'streak.json');prior=j(folder/'adjacent.json')
assert not git('diff','--name-only',streak['sha'],pin,'--',*streak['sources'])
for src,h in streak['sources'].items():assert H((repo/src).read_bytes())==h
def doc(n):return j(repo/'docs/validation'/('fayo-'+n+'.json'))
names=['600567','600606','603009','603580','605255']
path=web/'review-sh5.raw';meta=j(web/'review-sh5.raw.json')
assert H(path.read_bytes())==meta['sha256']and meta['status']==200
request_clock=datetime.fromisoformat(meta['requestAt']);last=datetime.fromisoformat('2026-12-27T06:00:51.551864+00:00')
assert (request_clock-last).total_seconds()>=20 and datetime.fromisoformat(meta['receivedAt'])>=request_clock
days=[r['date']for r in j(repo/'V6_BO/config/research-calendar-2026.json')['sessions']if r['open']]
span=[d for d in days if '2026-12-14'<=d<='2026-12-25']
assert len(span)==10
seen={};predecessor=0;prices={};inputs=[]
def cents(v):
 q=D(str(v))*100;assert q==q.to_integral_value();return int(q)
for item in json.loads(path.read_bytes().decode('gb18030')):
 s=item['code'].removeprefix('cn_')
 assert item['status']==0 and s in names and s not in seen
 assert [row[0]for row in item['hq']]==list(reversed(span))
 seen[s]=item['hq']
 prev=None
 for r in reversed(item['hq']):
  day=r[0];op,cl,move,lo,hi=[cents(r[k])for k in [1,2,3,5,6]]
  assert 0<lo<=min(op,cl)<=max(op,cl)<=hi and D(r[7])>0
  ref=cl-move;assert ref>0
  pct=(D(move)*100/ref).quantize(D('.01'),rounding=ROUND_HALF_UP)
  assert pct==D(r[4].removesuffix('%'))
  if prev is not None:assert ref==prev;predecessor+=1
  prev=cl;prices[day,s]=(ref,cl,pct)
  inputs.append(dict(code=s,asOf=day,st=False,preClose=ref/100))
assert sorted(seen)==names and predecessor==45 and len(inputs)==50
same={}
for r in j(here.parent/'raw/comparison.json')['sources']:
 p=web/r['name'];assert H(p.read_bytes())==r['sha256']
 for old in json.loads(p.read_bytes().decode('gb18030')):
  name=old['code'].removeprefix('cn_')
  if name not in names:continue
  assert old['hq']==seen[name][:5]and name not in same
  same[name]=len(old['hq'])
assert same=={'600567':5,'605255':5}
calc="""const {exactLimitPrices}=require('./src/core/a-share-price-limit');const a=JSON.parse(require('node:fs').readFileSync(0));console.log(JSON.stringify(a.map(t=>exactLimitPrices(t).limitDownCents)))"""
values=json.loads(subprocess.check_output(['node','--require',here.parent/'head-522f/offline.cjs','-e',calc],cwd=repo/'V6_BO',env=dict(PATH=os.environ['PATH']),input=json.dumps(inputs).encode()))
limits={}
for task,expected in zip(inputs,values,strict=True):
 loc=(task['asOf'],task['code']);ref,cl,pct=prices[loc]
 control=int((D(ref)*D('.9')).quantize(D(1),rounding=ROUND_HALF_UP))
 assert control==expected and loc not in limits
 limits[loc]=cl==expected
a=doc('1149-closing-continuation')['supplement']['down'];b=doc('1149-down-archive')
pool=web/'emlimit.json';assert H(pool.read_bytes())==prior['poolHash']
late=j(pool)['data'];assert late['tc']==len(late['pool'])==66
groups={
 a['day']:{r['code']:(r['days'],cents(r['price']),D(str(r['pct'])))for r in a['items']},
 b['day']:{r['source']['c']:(r['source']['days'],cents(r['independent']['price']),D(str(r['independent']['pct'])))for r in b['rows']},
 '2026-12-25':{r['c']:(r['days'],cents(D(r['p'])/1000),D(str(r['zdp'])))for r in late['pool']}}
checked=[];added=set();joined=[]
for g in streak['groups']:
 day=g['day'];r=g['counts'];q=groups[day]
 assert len(q)==r['rows']
 known=r['terminalTickMatched'];matched=r['consecutiveDayTicksMatched'];direct=r['streakIncludingPredecessor'];suspended=0
 for problem in g['partialOrConflict']:
  code=problem['code'];k,close,pct=q[code]
  if code not in names:
   t=prior['afterHalt']
   assert code==t['code']=='002689'and day==t['reopened']and t['noVolume']and t['lastActiveLimit']is False
   assert problem['confirmedLimitDays']==k and problem['missing']==[t['suspension']]
   suspended+=1;continue
  start=days.index(day);run=days[start-k+1:start+1];left=days[start-k]
  assert all(limits[d,code]for d in run) and not limits[left,code]
  assert prices[day,code][1]==close and abs(prices[day,code][2]-pct)<=D('.011')
  known+=int(day in problem['missing']);matched+=k-problem['confirmedLimitDays'];direct+=1
  added.update((d,code)for d in problem['missing'])
  checked.append(dict(day=day,symbol=code,priorSession=left,claim=k,predecessorNonLimit=True,entireStreakAgrees=True,closingAgreement=True))
 assert known==direct+suspended==r['rows']and matched==r['consecutiveClaimed']
 joined.append(dict(day=day,rows=known,matchedStreakTicks=matched,precedingSessionNonLimit=direct,precedingSessionSuspended=suspended))
assert len(added)==10
out=dict(sha=pin,sources=streak['sources'],priorControlInputs={k:H((folder/k).read_bytes())for k in ['streak.json','adjacent.json']},
 scope='One Sohu daily history request using the same approved query limits for the Shanghai examples. The reference is the previous traded price implied by the change. No exchange certification, inference of a price-move cause, intraday timing or strategy change.',
 receipt={k:meta[k]for k in ['name','requestAt','receivedAt','status','size','sha256']},previousChainReceipt=last.isoformat(),delaySeconds=(request_clock-last).total_seconds(),
 rawBars=len(inputs),tickCalculationsAgree=len(limits),directPreviousPriceAgreements=predecessor,earlierRawOverlap=same,
 originalPartialCases=checked,additionalDistinctDateCodes=len(added),identityDigest=hashobj(sorted(added)),
 joined=joined,rows=sum(r['rows']for r in joined),claimedStreakTicks=sum(r['matchedStreakTicks']for r in joined),causesVerified=0)
print(json.dumps(out,indent=2))
