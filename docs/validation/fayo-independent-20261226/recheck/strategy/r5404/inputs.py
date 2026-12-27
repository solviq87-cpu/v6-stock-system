"""Bind the original last-day decisions to independent late daily labels. No forecast or time moved."""
from pathlib import Path
from decimal import Decimal as D
from datetime import datetime as T
import json,hashlib,subprocess,re,csv,os,sys
from collections import Counter
if not __debug__:raise RuntimeError('Assertions required')
O=Path(__file__).resolve().parent;repo,base,root,biz=map(Path,sys.argv[1:5]);pr=Path(os.environ['FAYO_PRIVATE'])/'relay'
read=lambda f:json.loads(f.read_bytes());sha=lambda b:hashlib.sha256(b).hexdigest();H=lambda f:sha(f.read_bytes());check=lambda x:sha(json.dumps(x,sort_keys=True,separators=(',',':'),ensure_ascii=False).encode())
plan=read(O/'plan.json');extra=read(O/'supplement.json');files=plan['files']|extra['files']
assert all(H(repo/'docs/validation'/f)==h for f,h in files.items())
load=lambda n:read(repo/'docs/validation'/('fayo-1149-'+n+'.json'));clock=read(root/'aa52/push-time.json')
for k,d in clock.items():
 raw=(repo/k).read_bytes()
 assert sha(raw)==d['sha256']and hashlib.sha1(b'blob '+str(len(raw)).encode()+b'\0'+raw).hexdigest()==d['blob']
def upper(name):return int(T.fromisoformat(clock['docs/validation/fayo-1149-'+name+'.json']['knownNoLaterThanUTC']).timestamp()*1000)
mark=lambda day,t:int(T.fromisoformat(day+'T'+t+'+08:00').timestamp()*1000)
out=dict(pin=plan['pin'],plan=H(O/'plan.json'),supplement=H(O/'supplement.json'),sourceBytes=files,upstreamGitReceipts=H(root/'aa52/push-time.json'),remoteUpper={k:upper(k)for k in ['daily-themes','relay-ranking','pool-review','opening180','auction199','pool-recovered']},receipts={})
n='2026-12-18';target='2026-12-21';day=load('daily-themes');pair=load('pool-review');p=pair['pair'];strategy=load('relay-ranking')['strategy'];cut=load('opening180');auction=load('auction199');outcomes=read(root/'overnight.json')
assert H(base/'venue.json')==outcomes['sources']['venue'] and H(base/'memo.json')==outcomes['sources']['notices']
assert check(read(base/'overnight.json'))==outcomes['outcomesHash']
whole=read(base/'venue.json');memo=read(base/'memo.json');dates=whole['days'][-10:]
assert dates[4:6]==[n,target]and dates[0]=='2026-12-14'and dates[-1]=='2026-12-25'
calendar=read(repo/'V6_BO/config/research-calendar-2026.json')
assert dates==[r['date'] for r in calendar['sessions'] if r['open']and dates[0]<=r['date']<=dates[-1]]
out['sourceIndex']=dict(**outcomes['sources'],overnight=outcomes['outcomesHash'],calendar=H(repo/'V6_BO/config/research-calendar-2026.json'))
assert day['snapshot']==pair['snapshot']==strategy['snapshotId']==plan['snapshot']
assert p['day']==strategy['day']==day['groups']['day']==n
assert cut['liveCutoff']['day']==target
assert p['historicalOnly'] and not p['intradayTimeVerified']and not p['fullMarketVerified'] and not p['decisionUsable']and strategy['historicalOnly'] and not strategy['decisionUsable']
assert strategy['knownAt']<=upper('relay-ranking')<mark(target,'09:15:00')
assert p['knownAt']<=upper('pool-review')<mark(target,'09:15:00')
assert day['groups']['knownAt']<=day['comparison']['knownAt']<=upper('daily-themes')<mark(target,'09:15:00')
assert cut['before']['end']<upper('opening180')<mark(target,'09:30:00')
assert max(i['auctionSignalEvidence']['recordedAt']for i in auction['rows'])<=upper('auction199')<mark(target,'15:00:00')
assert upper('pool-recovered')>mark(target,'15:00:00')
sealed=set(plan['selection']);broken=set(r['code']for r in p['items']if r['broken']);other=set(r['code']for r in auction['rows'])-sealed
assert len(sealed)==50 and len(broken)==17 and len(other)==7 and not broken&other
assert sealed==set(cut['before']['codes'])==set(x['code']for x in strategy['decisions'])==set(x['code']for x in p['items']if x['limitUp'])
symbols=sorted(sealed|broken|other)
def cents(v):
 a=D(str(v))*100;assert int(a)==a;return int(a)
def bound(c,x):
 bp=20 if c.startswith(('30','68'))else 10
 return ((100+bp)*x+50)//100,((100-bp)*x+50)//100
def bars(row):return tuple(row[k]for k in ['p','o','h','l','c'])
def loadprivate(path,label,normalize=True):
 raw=path.read_bytes();m=read(Path(str(path)+'.json'));assert m['status']==200 and m['sha256']==sha(raw)and len(raw)==m['size']
 assert T.fromisoformat(m['requestAt'])<=T.fromisoformat(m['receivedAt'])
 out['receipts'][label]={k:m[k]for k in ('requestAt','receivedAt','sha256','status','size')}
 return json.loads(raw.decode('gb18030')) if normalize else raw
q={}
for c in symbols:
 if c.startswith('6'):continue
 q[c]={}
 for d in dates:
  nm,p0,o,h,l,z,pct,vol=whole['quotes'][d][c]
  assert vol>0 and nm and not re.match(r'^(?:S)?\*?ST|退|[NC]',nm,re.I)
  assert whole['master'][c][0]<dates[0]
  flag=c in memo['events'].get(d,[])or c in memo['details'].get(d,{}).get('changed',[])
  q[c][d]=dict(p=p0,o=o,h=h,l=l,c=z,flag=flag)
def soh(r):
 d,op,cl,delta,change,lo,hi,vol=r[:8];assert D(vol)>0
 return dict(p=cents(cl)-cents(delta),o=cents(op),h=cents(hi),l=cents(lo),c=cents(cl),flag=None)
last=None
for i,stocks in enumerate(plan['shanghaiBatches']+extra['shanghaiBatches'],1):
 f=pr/f'sh{i}.raw';rows=loadprivate(f,f.name);m=out['receipts'][f.name]
 assert T.fromisoformat(m['requestAt'])>T.fromisoformat((plan if i<3 else extra)['at'])
 if last is not None:assert (T.fromisoformat(m['requestAt'])-last).total_seconds()>=20
 last=T.fromisoformat(m['receivedAt'])
 assert sorted(a['code'][3:]for a in rows)==stocks
 for r in rows:
  c=r['code'][3:];assert r['status']==0 and c not in q and r['code']=='cn_'+c
  q[c]={line[0]:soh(line)for line in r['hq']};assert len(q[c])==len(r['hq'])
  assert set(q[c])<=set(dates)
assert sorted(q)==symbols and len(symbols)==74
absent=[];flags=[];breaks=[];off=[];nz=0
for c in symbols:
 prev=None
 for d in dates:
  if d not in q[c]:absent.append([c,d]);continue
  r=q[c][d];p0,o,h,l,z=bars(r)
  assert 0<l<=min(o,z)<=max(o,z)<=h
  if prev and prev!=p0:breaks.append([c,d])
  if r['flag']:flags.append([c,d])
  up,down=bound(c,p0)
  if h>up or l<down:off.append([c,d])
  prev=z;nz+=1
assert absent==[['603360','2026-12-22']]
out['coverage']=dict(symbols=len(symbols),sessions=len(dates),received=nz,absences=absent,shanghai=[len([c for c in symbols if c.startswith('6')]),sum(len(q[c])for c in symbols if c.startswith('6'))],shenzhen=[len([c for c in symbols if c[0]!='6']),sum(len(q[c])for c in symbols if c[0]!='6')],priorBreaks=breaks,shenzhenActionMentions=flags,outsideOrdinaryBands=off)
old=0
for i in [1,2,3]:
 f=biz/f'sohu{i}.json'
 for a in loadprivate(f,'original-'+f.name):
  c=a['code'][3:]
  if c not in q:continue
  for line in a['hq']:
   assert bars(soh(line))==bars(q[c][line[0]]);old+=1
late=loadprivate(biz/'daily-603069.raw','original-603069',False)
tick=json.loads(late)['data']['sh603069']['day']; matched=0
for v in tick:
 if v[0]not in dates:continue
 assert tuple(cents(x)for x in [v[1],v[3],v[4],v[2]])==bars(q['603069'][v[0]])[1:];matched+=1
assert matched==10
out['overlap']=dict(sohuSelectedAndPreviousBatches=old,independentTencentPriceRows=matched,perRowOhlcFields=4)
src=loadprivate(pr/'603360-directory.raw','issuerDirectory',False)
ann=[r for r in json.loads(src)['announcements']if r.get('announcementId')=='1225737099'];assert len(ann)==1
notice=ann[0];assert notice['secCode']=='603360'and notice['adjunctUrl']=='finalpage/2026-12-22/1225737099.PDF'
pdf=pr/'603360-1225737099.pdf';assert loadprivate(pdf,'issuerNotice',False).startswith(b'%PDF-')
text=subprocess.run(['pdftotext','-layout',str(pdf),'-'],check=True,capture_output=True).stdout.decode();compact=re.sub(r'\s+','',text)
for key in ['公告编号：2026-109','603360百傲化学A股停牌2026/12/22全天2026/12/222026/12/23','实施后A股简称为ST百傲','股票价格的日涨跌幅限制为10%']:
 assert key in compact,key
assert q['603360']['2026-12-23']['p']==q['603360'][target]['c']
r=q['603360']['2026-12-23'];assert r['l']==r['h']==bound('603360',r['p'])[1]
out['notice']=dict(code='603360',id='1225737099',publicationDay='2026-12-22',number='2026-109',dayOfHalt='2026-12-22',resumedAs='ST百傲',resumedOn='2026-12-23',dailyBandPct=10,observedAtLimitAllDay=True,knownAtUTC=out['receipts']['issuerNotice']['receivedAt'],heldAsPredictor=False)
verified=[];mismatch=[];itemBy={r['code']:r for r in p['items']}
for c in sorted(sealed|broken):
 a=itemBy[c];r=q[c][n];up,lo=bound(c,r['p'])
 if r['c']!=cents(a['price']):mismatch.append([c,'close'])
 if r['h']!=up:mismatch.append([c,'high'])
 if (r['c']==up)!=a['limitUp']:mismatch.append([c,'sealed'])
 if c in sealed:
  h=0
  for day0 in dates[:5][::-1]:
   b=q[c][day0]
   if b['c']!=bound(c,b['p'])[0]:break
   h+=1
  if h!=a['limitUpDays']:mismatch.append([c,'height',h,a['limitUpDays']])
 if not any(m[0]==c for m in mismatch):verified.append(c)
out['priorPool']=dict(full=len(sealed|broken),reproduced=len(verified),mismatch=mismatch)
for r in cut['before']['results']:
 c=r['code'];j=q[c][target]
 for key,expected in [('price',j['o']),('open',j['o']),('preClose',j['p'])]:
  assert cents(r[key])==expected,(c,key)
out['priorPool'].update(auctionRows=50,openingPriceChecks=150)
held=read(base/'overnight.json')
cohort={e['symbol']:e for e in held if e['day']==n}
out['mainOverlap']={}
for pool,subset in [('sealed',sealed),('broken',broken)]:
 one={k for k in subset if k.startswith('00')};two={k for k,v in cohort.items()if v['group']==pool}
 out['mainOverlap'][pool]=dict(original=len(one),szse=len(two),originalOnly=sorted(one-two),venueOnly=sorted(two-one))
 for c in one&two:
  r=q[c][target];assert cohort[c]['status']=='observed'
  assert cohort[c]['gap3']==int(100*r['o']<=97*r['p']) and cohort[c]['gap5']==int(100*r['o']<=95*r['p'])
out['scope']=['14 Shanghai original sealed names via 2 public 7-name batches. Separate 7 auction names and 8 unsealed Shanghai names in two further calls. Four batches only, each spanning ten scheduled days. No other network use by this script.','Shenzhen uses SZSE daily reports and venue prices in cents, checked against the independent memo index. Shanghai uses late unadjusted prices, reported reference inferred from daily close minus reported absolute change, checked against adjacent closes and original timestamped receipts. No comprehensive Shanghai no-corporate-action assertion.','Price windows and exclusions describe this original historical ranking only. A provider seal amount or time is not independent queue evidence. Only aggregate or derived results leave the private directory.']
(pr/'bars.json').write_text(json.dumps(q,sort_keys=True,separators=(',',':')));out['privateBars']=H(pr/'bars.json')
(O/'inputs.json').write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n')
print(out['coverage'],out['overlap'],out['priorPool'],out['mainOverlap'])
