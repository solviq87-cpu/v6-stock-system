"""Exact original method identity, separate rank arithmetic, no business program execution."""
import re,hashlib,json,pathlib,subprocess,collections
P=pathlib.Path('/workspace/private-prod-evidence')
M=pathlib.Path('/workspace/next-market')
D=M/'V6_BO/docs/validation/digital-twin-20261211/next-original-market-20261215'
read=lambda f: json.loads(f.read_bytes())
sha=lambda b:hashlib.sha256(b).hexdigest()
source=subprocess.check_output(['git','show','c93c4788:V6_BO/server.js'],cwd=M)
method=re.search(rb'^function classifySectorRoles\(arr\) \{[\s\S]*?^\}',source,re.MULTILINE)[0]
report=read(D/'roles-19.json')
assert report['methodSha256']==sha(method)
w=read(P/'market-recovery-public.json')['state']['closeWatch']
assert max(x['detailKnownAt']for x in w['items'])<=report['knownAt']==w['knownAt']<report['receivedAt']
m=read(P/'original-factor/sealed.raw')['data']
now={x['c']:x['lbc']for x in m['pool']}
labels=collections.defaultdict(list)
for r in w['items']:labels[r['sector']].append(r)
assert len(labels)==report['groups']==32
all_roles=[]
for key,group in labels.items():
 assert all(r['amount']>0 and r['level']>0 for r in group)
 ordered=sorted(group,key=lambda r:(-r['level'],-r['amount']))
 leader=ordered[0];remainder=ordered[1:]
 if remainder and remainder[0]['level']>=2:deputy=remainder.pop(0)
 else:deputy=None
 mid=max(remainder,key=lambda r:r['amount'])if remainder else None
 core=leader['level']>=2 and len(group)>1
 first=min(group,key=lambda r:(-r['level'],r['firstSeal']))
 for x in group:
  role='leader'if x==leader else 'deputy'if x==deputy else 'mid'if x==mid else 'follow'
  all_roles.append(dict(key=key,role=role,promoted=now.get(x['code'])==x['level']+1,core=core,early=x==first))
def stats(rows):
 return {k:{'count':sum(r['role']==k for r in rows),'promoted':sum(r['role']==k and r['promoted']for r in rows)}
          for k in ('leader','deputy','mid','follow')}
assert stats(all_roles)==report['all']
core=[r for r in all_roles if r['core']]
assert stats(core)==report['twoOrHigherWithPeers']
actual_follow={r['key']for r in core if r['role']=='follow'}
assert stats([r for r in core if r['key'] in actual_follow])==report['withStrictFollowers']
assert len(report['byGroup'])==len(set(r['key']for r in core))==4
for g in report['byGroup']:
 rows=[r for r in core if r['key']==g['label']]
 assert stats(rows)==g['roles']
 assert [r['role']for r in rows if r['early']]==[g['firstSealLeaderRole']]
print(json.dumps({'reviewed':{f:sha((D/f).read_bytes())for f in ('roles-19.cjs','roles-19.json')},'method':sha(method),'verifiedBuckets':['all','twoOrHigherWithPeers','withStrictFollowers','byGroup'],'core':stats(core),'total':stats(all_roles)},indent=2))
