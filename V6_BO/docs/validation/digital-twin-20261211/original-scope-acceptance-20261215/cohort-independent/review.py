# Independent archival audit only. No server, network, live fetch or experiment.
from collections import Counter,defaultdict
from bisect import bisect_left,bisect_right
from statistics import median
from datetime import date,datetime,timedelta,timezone
from pathlib import Path
import base64,json,re,hashlib,subprocess
root=Path('/workspace/next-cohort')
P=Path('/workspace/private-prod-evidence')
head='54a7a4f61a1a27986abe88387a10251c2cfc2886'
tree='0ab62e364658b3b76c8c43bc865e8fd59a0689a2'
git=lambda *args:subprocess.check_output(['git',*args],cwd=root)
read=lambda file:git('show',head+':V6_BO/'+file)
sha=lambda b:hashlib.sha256(b).hexdigest()
base='docs/validation/digital-twin-20261211/'
d=base+'next-original-cohort-20261215/'
assert git('rev-parse',head+'^{tree}').decode().strip()==tree
res=json.loads(read(d+'missed-study.json'))
E={'head':head,'tree':tree,'files':{n:sha(read(n)) for n in [d+f for f in ['MISSED-RESEARCH.md','missed-study.cjs','missed-study.json','check-missed.py']]+['server.js','src/core/close-review-evidence.js','config/research-calendar-2026.json',base+'ACCEPTANCE_80.md']},'receipts':{}}
for text in ['09.l` 研究实际识别的机会。','09.m` 研究遗漏的机会。','09.q` 研究评分与实际表现背离。']:assert text in read(base+'ACCEPTANCE_80.md').decode()
days=['2026-'+d for d in ('11-24','11-26','12-08','12-09','12-10')]
files={'learn-missed-seals':'learn_missed_seals','auction-log':'auction_log','close-review-limit-pools':'data/close-review-limit-pools',**{'close-review-'+k:'data/close-review-reports/'+k for k in days}}
assert sorted(res['inputs'])==sorted(k+'.json' for k in files)
data={}
for f,path in files.items():
 raw=(P/(f+'.json')).read_bytes()
 obj=json.loads((P/(f+'.transport.json')).read_bytes())
 t=obj.get('structuredContent',obj)
 assert t['ok'] and not t['more'] and t['offset']==0 and t['size']==t['bytes']==len(raw)
 assert t['path']==path+'.json' and t['encoding']=='base64' and base64.b64decode(t['content'],validate=True)==raw
 assert sha(raw)==t['sha256']==res['inputs'][f+'.json'] and sha(raw) in read(d+'missed-study.cjs').decode()
 E['receipts'][t['path']]=[len(raw),sha(raw)]
 data[f]=json.loads(raw)
assert E['files']['config/research-calendar-2026.json']==res['calendar']
cal=json.loads(read('config/research-calendar-2026.json'))
sessions=sorted(x['date'] for x in cal['sessions'] if x['open'])
assert all(i in cal['supportedExchanges'] for i in ['SSE','SZSE'])
toISO=lambda x:datetime.strptime(x,'%Y%m%d').date().isoformat()
audit=data['learn-missed-seals'];rows=audit['days'];log=data['auction-log'];pools=data['close-review-limit-pools']
assert len(rows)==res['rows']==45 and audit['updatedAt']==res['updatedAt']
version=defaultdict(Counter);bodies=defaultdict(set);details=defaultdict(list)
for r in rows:
 k=toISO(r['day']);m=frozenset(r['missList'])
 assert all(re.fullmatch('[0-9]{6}',s) for s in m)
 assert len(m)==len(r['missList'])==r['missed']==r['sealed']-r['discovered']
 version[k][(r['sealed'],r['discovered'],m)]+=1
 bodies[k].add(json.dumps(r,sort_keys=True));details[k].append(r)
assert len(res['days'])==len(version)==15 and set(version)=={x['day'] for x in res['days']}
for x in res['days']:
 k=x['day'];v=version[k]
 assert x['rows']==sum(v.values()) and x['distinctBodies']==len(bodies[k])
 assert x['open']==(k in sessions)==(date.fromisoformat(k).weekday()<5)
 assert len(set.intersection(*(set(i[2]) for i in v)))==x['sharedMisses']
 assert Counter((a,b,len(m),n) for (a,b,m),n in v.items())==Counter((i['sealed'],i['discovered'],i['missed'],i['copies']) for i in x['versions'])
assert sorted(set(s for s in sessions if '2026-12-01'<=s<='2026-12-12')-version.keys())==res['missingDays']
one=lambda k:next(iter(version[k]))[2]
assert len(one('2026-11-29') & one('2026-12-02'))==res['weekendOverlap']==410
E['versions']={'all':sum(map(len,version.values())),'weekend':sum(len(details[k]) for k in version if k not in sessions),'missing':res['missingDays'],'overlap':res['weekendOverlap']}
S={};B={};names={};D={x['day']:x for x in res['dates']};assert list(D)==days
assert pools['rejected']==[]
def parse(p,k,seal):
 assert p['source']=='eastmoney' and p['complete'] is True and p['tradeDate']==k and k in sessions
 out={r['symbol']:r for r in p['records']}
 assert len(out)==p['totalCount']==len(p['records'])
 for s,r in out.items():
  assert re.fullmatch('[0-9]{6}',s)
  if seal:assert type(r['consecutiveLimits'])==int and r['consecutiveLimits']>0
 return out
for k in days:
 r=data['close-review-'+k];x=D[k]
 assert r['day']==k
 stamp=datetime.fromtimestamp(r['receivedAt']/1000,timezone.utc)
 assert stamp==datetime.fromisoformat(x['reportReceivedAt'].replace('Z','+00:00'))
 assert stamp.astimezone(timezone(timedelta(hours=8))).date()==date.fromisoformat(k)+timedelta(days=1)
 for typ in ('sealed','broken'):
  p=r[typ]
  assert p['dateMatched'] and not p['partial'] and not p['invalidCount'] and p['status']=='observed-unverified'
  assert p['fetchedCount']==x['closePools'][typ]==p['totalCount']
  assert p['sourceTimestamp'] is x['sourceTimestamp'] is None
  (S if typ=='sealed' else B)[k]=parse(p,k,typ=='sealed')
 assert not (S[k].keys() & B[k].keys())
 pair=r.get('poolPair',{})
 assert pair.get('basis')==x['closePools']['pairReceipt'] and (not pair or pair['compatible'])
 names[k]={s:a['name'] for s,a in {**S[k],**B[k]}.items()}
heights=lambda a:{s:(r['name'],r['consecutiveLimits']) for s,r in a.items()}
for p in pools['pools']:
 k=p['tradeDate'];raw=parse(p,k,True)
 assert heights(S.setdefault(k,raw))==heights(raw)
assert sorted((len(m),len(set(S['2026-12-11']) & m)) for _,_,m in version['2026-12-11'])==sorted((x['reported'],x['alsoSealed']) for x in res['dec11Versions'])
A=defaultdict(dict);T=defaultdict(dict)
for r in log:
 k=toISO(r['date']);s=r['code']
 assert k in sessions and re.fullmatch('[036][0-9]{5}',s) and s not in A[k] and s not in T[k]
 assert 'auctionSignalEvidence' not in r
 if k in names and s in names[k]:assert r['name']==names[k][s]
 if 'tier' in r:
  assert r['tier']=='sub' and r['score'] is None
  T[k][s]=r
 else:
  assert type(r['score'])==int
  A[k][s]=r['score']
assert sorted(A)==sorted(T)==sorted(x['day'] for x in res['auctionDays'])
for x in res['auctionDays']:
 k=x['day']
 assert x==dict(day=k,rows=len(A[k])+len(T[k]),strong=len(A[k]),sub=len(T[k]),signalClocks=0)
E['auction']=[len(log),sum(map(len,A.values())),sum(map(len,T.values()))]
E['november']={};E['december']={};rec=Counter()
for k in days:
 x=D[k]
 assert len(version[k])==1
 total,found,m=next(iter(version[k]))
 assert x['reported']==dict(sealed=total,discovered=found,missed=len(m))
 assert all([i for i in r['diff'] if i['cond'] in ['gap','turnover','capYi']]==x['medianComparisons'] for r in details[k])
 def classify(codes):
  counts=Counter('sealed' if i in S[k] else 'broken' if i in B[k] else 'unmatched' for i in codes)
  return dict(total=len(codes),**{n:counts[n] for n in ['sealed','broken','unmatched']})
 assert classify(m)==x['matchedMisses']
 elig={s:S[k][s] for s in m if s in S[k]}
 clock=[datetime.strptime(i['firstSealTime'],'%H%M%S').time() for i in elig.values()]
 cutoff=datetime.strptime('093600','%H%M%S').time()
 assert cutoff not in clock and sum(t<cutoff for t in clock)==x['firstSealBefore093600'] and not x['firstSealTimeUnknown']
 assert sum(r['consecutiveLimits']>=2 for r in elig.values())==x['multipleBoards']
 if k in A:
  z=x['auction'];assert z['strong']==classify(A[k]) and z['sub']==classify(T[k])
  assert len(set(A[k]) & m)==z['strongInMissList']==0 and len(set(T[k]) & m)==z['subInMissList']==1
  good=sorted(A[k][s] for s in S[k] if s in A[k]);bad=sorted(A[k][s] for s in B[k] if s in A[k])
  assert median(good)==z['scoreMedianSealed'] and median(bad)==z['scoreMedianBroken']
  # Rank search on actual archive scores, ties use upper and lower insertion points.
  higher=sum(bisect_left(bad,b) for b in good);lower=sum(len(bad)-bisect_right(bad,b) for b in good)
  equal=len(good)*len(bad)-higher-lower
  hist=[dict(score=i,sealed=good.count(i),broken=bad.count(i)) for i in sorted(set(good+bad),reverse=True)]
  assert z['matchedScoreComparison']==dict(byScore=hist,higherSealed=higher,higherBroken=lower,tied=equal,independentPairs=None)
  E['november'][k]={'strong':classify(A[k]),'sub':classify(T[k]),'sealedHigher':higher,'brokenHigher':lower,'equal':equal,'medians':[median(good),median(bad)]}
 else:
  assert all(s[0] in '036' for s in m)
  rec.update(m)
  target=min(u for u in sessions if u>k)
  joined=[(r,S[target][s]) for s,r in elig.items() if s in S[target]]
  assert all(a['name']==b['name'] for a,b in joined)
  q=dict(day=target,eligible=len(elig),alsoSealed=len(joined),promoted=sum(b['consecutiveLimits']-a['consecutiveLimits']==1 for a,b in joined))
  assert q==x['nextSession']
  E['december'][k]={'missed':classify(m),'nextSession':q,'before0936':sum(t<cutoff for t in clock)}
assert sum(len(A[k]) for k in E['november'])==res['matchedDaysStrongRows']==93
assert len(set.union(*(set(A[k]) for k in E['november'])))==res['matchedDaysStrongSymbols']==88
E['recurrence']=dict(securityDays=sum(rec.values()),symbols=len(rec),countsByAppearances=[Counter(rec.values())[i] for i in range(1,max(rec.values())+1)])
assert E['recurrence']==res['decemberRecurrence']
assert all(res[key] is False for key in ['decisionTimeVerified','fullMarketCertified','statisticalAdvantageVerified']) and res['netReturn'] is None
print(json.dumps(E,ensure_ascii=False,indent=2))
