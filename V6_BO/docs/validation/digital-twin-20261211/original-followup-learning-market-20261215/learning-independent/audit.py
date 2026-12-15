"""Aggregate delta checks on allowlisted projections only. No research runner imports."""
import base64,datetime as dt,json,re,subprocess as sp
from statistics import median
from hashlib import sha256
from collections import Counter,defaultdict
from pathlib import Path
P=Path('/workspace/private-prod-evidence');e=Path('/workspace/recovery-evidence/original-cohort-relay')
root=Path('/workspace/next-cohort')
H='14e9af14b2ae62d3430983409a8a5ccf8fe5aed3'
tree='2faad74d220ced773381df6193391dbbc56548f7'
chain=['5f6262d0','91caa5f0','f144f0e2','f9200e64','33752792','14e9af14']
git=lambda *args:sp.check_output(['git',*args],cwd=root)
get=lambda file,h=H:git('show',h+':V6_BO/'+file)
digest=lambda b:sha256(b).hexdigest()
read=lambda path:json.loads(path.read_bytes())
assert git('rev-parse',H+'^{tree}').decode().strip()==tree
assert [s[:8] for s in git('rev-list','--reverse','9be31f7c..'+H).decode().splitlines()]==chain
d='docs/validation/digital-twin-20261211/'
L=d+'next-original-learning-20261215/';R=d+'next-original-relay-20261215/'
for k in ['09.n','41.a','41.b','41.e','41.f','41.g','42.a']:
 sentence=lambda h:next(i.split('。')[0] for i in get(d+'ACCEPTANCE_80.md',h).decode().splitlines() if i.startswith('- `'+k+'`'))
 assert sentence('3aa83231')==sentence(H)
manifest={L+'PLAN.md':'5f6262d0',L+'CLOCK.md':'91caa5f0',L+'result.json':'f144f0e2',R+'PLAN.md':'f9200e64',R+'result.json':'33752792'}
for n,r in manifest.items():assert get(n,r)==get(n)
summary={'head':H,'tree':tree,'earliest':'3aa83231','gitSha256':{n:digest(get(n)) for n in [*manifest,'server.js','src/core/probability-contract.js','src/core/learning-outcome-integrity.js',R+'receipt.json']},'privateSha256':{},'legacyLogSha256':{}}
LR=json.loads(get(L+'result.json'));ZR=json.loads(get(R+'result.json'));receipt=json.loads(get(R+'receipt.json'))
probe=read(Path('probe.json'))
assert probe['head']==H
cal=get('config/research-calendar-2026.json')
assert digest(cal)==LR['calendar']==ZR['calendar']
opens=[x['date'].replace('-','') for x in json.loads(cal)['sessions'] if x['open']]
nextdate=dict(zip(opens,opens[1:]));zone=dt.timezone(dt.timedelta(hours=8))
cut=dt.datetime.fromisoformat(LR['asOf']);assert LR['asOf']==ZR['asOf']=='2026-12-15T16:45:00+08:00'
def projection(f):
 raw=(P/(f+'.json')).read_bytes();summary['privateSha256'][f]=digest(raw);return json.loads(raw)
def stamp(t):return dt.datetime.fromtimestamp(t/1000,zone)
def identity(r):return tuple(r[k] for k in ('type','date','code','ts'))
proofs=set()
for name,res,pins in [('legacy-auction-learning-research-projection',LR,'files'),('legacy-zt-learning-private-research-projection',ZR,'hashes')]:
 p=projection(name);rows=p['rows'];ip=projection(name+'-identity')
 assert p['sourceFileSha256']==ip['sourceFileSha256']==res['sourceFileSha256']==LR['sourceFileSha256']
 assert ip['parentProjectionSha256']==summary['privateSha256'][name]
 assert p['sourceBytes']==524640 and p['originalDenominator']==res['originalDenominator']==584
 assert len(rows)+sum(p['rejected'].values())==584 and p['rejected']==res['rejected']
 assert len(rows)==len(ip['rows'])==len({(r['date'],r['code']) for r in rows})
 if res==LR:
  a=rows;calpres=projection('legacy-auction-cal-presence')
  assert calpres['sourceFileSha256']==p['sourceFileSha256'] and calpres['parentProjectionSha256']==ip['parentProjectionSha256']
  assert len(calpres['rows'])==len(a)==LR['withCal']==28
  for i,r in enumerate(calpres['rows']):assert r['index']==i and identity(r)==identity(a[i]) and r['originalHasCal']
 else:z=rows
 for k,h in res[pins].items():assert summary['privateSha256'][k[:-5]]==h
 for i,(r,proof) in enumerate(zip(rows,ip['rows'])):
  assert identity(r)==identity(proof) and i==proof['index']
  assert re.fullmatch(r'[0-9a-f]{64}',proof['originalSignalIdHash']) and proof['originalSignalIdHash'] not in proofs
  proofs.add(proof['originalSignalIdHash'])
  assert re.fullmatch(r'[036][0-9]{5}',r['code']) and re.fullmatch(r'[0-9a-f]{64}',r['originalStrategyVersionHash'])
  assert r['probKind']=='prob' and r['price']>0 and not r['void'] and not r.get('hist') and r['evidenceArchiveStatus']=='archived'
  t=stamp(r['ts']);day=r['date'];assert day==t.strftime('%Y%m%d') and t<=cut
  m=t.hour*60+t.minute
  if res==LR:assert r['type']=='auczt' and 587<=m<=589
  else:assert r['type'] in ('yier','lianban') and m>=930 and (r['type']=='yier' or r['level']==2)
  target=nextdate[day];deadline=dt.datetime.strptime(target+'1510','%Y%m%d%H%M').replace(tzinfo=zone)
  y=r.get('resolved');n=r.get('nd');ok=r['originalIntegrity']
  assert ok['validSameDay']==bool(y and y['date'].replace('-','')==day)
  if y and not ok['validSameDay']:assert y['date'].replace('-','')==target
  if not ok['validNext']:
   assert not n and ((res==LR and deadline<cut) or (res==ZR and target=='20261216' and deadline>cut))
  else:
   assert n['date'].replace('-','')==target==n['integrity']['targetDate'].replace('-','')
   assert n['integrity']['version']=='calendar-final-ohlcv-v1' and deadline<cut
   assert n['closeGain']==n['nextPct'] and type(n['oneLine'])==type(n['limitUp'])==bool and n['hit']==(n['maxGain']>=3)
 assert probe['report'][name]['counts']==res['status']
assert len(proofs)==106
summary['uniqueSignalHashes']=len(proofs)
dist=lambda xs:[min(xs),median(xs),max(xs)] if xs else None
def first(rs):
 seen=set();out=[]
 for r in sorted(rs,key=lambda x:x['ts']):
  key=(r['type'],r['code'])
  if key not in seen:out.append(r)
  seen.add(key)
 return out
def gains(rs):return [r['nd']['closeGain'] for r in rs if r['originalIntegrity']['validNext']]
def signs(rs):
 g=gains(rs);return [sum(i>0 for i in g),sum(i<0 for i in g),g.count(0),len(rs)-len(g)]
post=lambda r:r['resolved']['limitUp'] and r['resolved']['maxGain']<=.5
live=[r for r in a if not post(r)];a1=[r for r in first(a) if not post(r)]
assert LR['inAuction']==0 and LR['afterAuctionBeforeClose']==len(a)
summary['auction']={}
for day,s in [('all',live),('first',a1)]+[(d,[r for r in live if r['date']==d]) for d in sorted(set(r['date'] for r in a))]:
 good=[r for r in s if r['resolved']['limitUp']];bad=[r for r in s if not r['resolved']['limitUp']]
 u=dist([r['score'] for r in good]);v=dist([r['prob'] for r in good])
 overlap=sum(u[0]<=r['score']<=u[-1] and v[0]<=r['prob']<=v[-1] for r in bad)
 if day in ['all','first']:output=LR['beforeClose' if day=='all' else 'firstOnly']
 else:
  record=next(row for row in LR['dates'] if row['date'].replace('-','')==day)
  assert all(r['originalStrategyVersionHash']==record['versionDigest'] for r in s)
  output=record['eligible']
 for group,k in [(good,'sealed'),(bad,'notSealed')]:
  b=output[k];assert len(group)==b['rows'] and len(set(r['code'] for r in group))==b['symbols']
  assert [b['next'][j] for j in ('up','down','flat','missing')]==signs(group)
  for col,key in [('score','score'),('prob','modelEstimate')]:
   assert [b[key][m] for m in ('min','median','max')]==dist([r[col] for r in group])
 summary['auction'][day]=dict(success=len(good),failure=len(bad),lossOnFailure=sum(r['resolved']['nextPct']<0 for r in bad),nextSigns=signs(s),successScore=u,successEstimate=v,failedInBoth=overlap)
assert signs(live)==[16,2,0,3] and len(set(r['code'] for r in live))==19
from decimal import Decimal
assert dist([Decimal(str(v)) for v in gains(live) if v>0])==[Decimal(i) for i in ("1.54","4.80","10.05")]
assert sorted(v for v in gains(live) if v<0)==[-10.01,-2.69]
assert sum(r['nd']['hit'] for r in live if r.get('nd') and r['nd']['closeGain']<0)==1
def label(r):
 if not r['originalIntegrity']['validSameDay']:return 'wrongDate' if r.get('resolved') else 'missing'
 return 'sealed' if r['resolved']['limitUp'] else 'notSealed'
def compare(rows,o):
 valid=[r['nd'] for r in rows if r['originalIntegrity']['validNext']]
 assert [len(rows),len(set(r['code'] for r in rows)),len(valid)]==[o[i] for i in ('registered','symbols','nextValid')]
 assert signs(rows)==[o['nextUp'],o['nextDown'],o['nextFlat'],o['notDue']] and dist(gains(rows))==o['changeRange']
 for j,k in [('hit','highHit'),('limitUp','nextSealed'),('oneLine','oneLine')]:assert sum(v[j] for v in valid)==o[k]
 return [len(rows),len(valid),o['nextSealed'],len(valid)-o['nextSealed'],*signs(rows)]
summary['relay']={'all':compare(z,ZR['all']),'base':{},'types':{}}
for name,b in ZR['byBase'].items():summary['relay']['base'][name]=compare([r for r in z if label(r)==name],b)
assert receipt['relay']==probe['report']['legacy-zt-learning-private-research-projection']['relay']
assert receipt['unchangedStatus']==ZR['status'] and receipt['changedOriginals']==0
assert receipt['failedNextSealRetained']==len([r for r in z if label(r)=='notSealed' and r['originalIntegrity']['validNext'] and not r['nd']['limitUp']])==6
for typ,b in ZR['byType'].items():
 rs=[r for r in z if r['type']==typ];seq=defaultdict(list)
 for r in sorted(rs,key=lambda i:i['ts']):seq[r['code']].append(r)
 for group in seq.values():
  assert len(group)==len(set(r['originalStrategyVersionHash'] for r in group))
  assert all(nextdate[x['date']]<=y['date'] for x,y in zip(group,group[1:]))
 assert len(rs)-len(seq)==b['repeats']['later'] and b['repeats']['sameVersion']==0
 for k,t in b['sealedFeatures'].items():
  u=[r for r in rs if label(r)=='sealed' and r['originalIntegrity']['validNext'] and r['nd']['limitUp']==(k=='nextSealed')]
  assert len(u)==t['rows'] and dist([r['prob'] for r in u])==t['model'] and dist([r['sealRatio'] for r in u])==t['sealRatio']
 summary['relay']['types'][typ]={'all':compare(rs,b['all']),'first':compare(first(rs),b['first']),'repeats':len(rs)-len(seq)}
for f in ['dabanke-2026-12-02','dabanke-2026-12-04','dabanke-20261207','close-review-2026-12-10']:
 raw=(P/(f+'.json')).read_bytes()
 t=read(next(P.glob(f+'?transport.json')));t=t.get('structuredContent',t)
 assert t['ok'] and not t['more'] and t['offset']==0 and t['size']==len(raw)==t['bytes']
 assert base64.b64decode(t['content'])==raw and t['sha256']==digest(raw) and digest(raw).encode() in get(R+'cross-check.py')
 x=json.loads(raw);d=x['day'].replace('-','');matched=[r for r in z if r['date']==d]
 if f.startswith('dabanke'):
  v={m['code']:m['status'] for k in x['index']['tiers'] for m in k['members']}
  if d=='20261204':prior={r['code']:r for r in matched}
  if d=='20261207':
   assert len(matched)==5 and all(r['price']==prior[r['code']]['price'] and r['type']==prior[r['code']]['type'] for r in matched)
   assert all((v[r['code']]=='封住')==prior[r['code']]['nd']['limitUp'] for r in matched)
  negative=[v.get(r['code']) for r in matched if label(r)=='notSealed']
  assert Counter(negative)==Counter({'20261202':[None]*3,'20261204':[],'20261207':['炸板','未晋级']}[d])
 else:
  dispute=[r['code'] for r in matched if label(r)=='notSealed']
  assert len(dispute)==1 and dispute[0] in {i['symbol'] for i in x['broken']['records']}-{i['symbol'] for i in x['sealed']['records']}
for n in ('yier','research_yier','learn_wire'):
 f='original-cohort-_test_'+n;b=(e/(f+'.txt')).read_bytes()
 assert b==(e/(f+'-before.txt')).read_bytes()
 summary['legacyLogSha256'][n]=digest(b)
for file,num in [('original-cohort-base-before',(0,3)),('original-cohort-relay-before',(1,5)),('early-clock-before',(0,2)),('original-cohort-relay-after',(69,0)),('clock-after',(32,0))]:
 b=(e/(file+'.tap')).read_text();assert all(('ℹ '+key+' '+str(n)+'\n') in b for key,n in zip(['pass','fail'],num))
assert '42 通过 / 0 失败' in (e/'original-cohort-_test_strategy_cards.txt').read_text()
print(json.dumps(summary,ensure_ascii=False,indent=2))
