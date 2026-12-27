"""Offline 12/2 cohort verification. Usage: check.py CHECKOUT MARKET TERMS [LOCAL_EXCHANGE_BYTES]."""
from pathlib import Path
import json,sys,csv,hashlib,os,socket,shutil,subprocess,tempfile,collections
assert __debug__ and {s for _,s in socket.if_nameindex()}=={'lo'}
assert len(sys.argv) in [4,5]
repo,market,terms=map(lambda x:Path(x).resolve(),sys.argv[1:4])
base=Path(__file__).resolve().parent
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
get=lambda p:json.loads(p.read_bytes())
env={**os.environ,'PYTHONDONTWRITEBYTECODE':'1','GIT_OPTIONAL_LOCKS':'0','GIT_NO_LAZY_FETCH':'1'}
def run(*args,**kwargs):return subprocess.check_output(args,env=env,**kwargs)
def rows(p,sep=','):
 with p.open(encoding='utf-8-sig',newline='') as f:return list(csv.DictReader(f,delimiter=sep))
def subset(p,keys):return {k:p[k] for k in keys}
head=run('git','-C',repo,'rev-parse','HEAD').strip().decode()
assert head=='649386b78cd12f41f0698da6368d01a2973d6f23'
files=rows(base/'sha256.csv')
assert {f['file'] for f in files}=={p.name for p in base.iterdir() if p.is_file() and p.name!='sha256.csv'}
for r in files:assert sha(base/r['file'])==r['sha256']
assert sha(market/'sha256.csv')=='af9cecb6216b57ce5bb67d82f039537763fd5399bc7fb9f23b63ff86f62402bf'
assert sha(terms/'sha256.csv')=='d0f33911dad09fbafc632247bc6f727e7ee87358888a557c996d95c8106bb560'
for p in (terms,market):
 for r in rows(p/'sha256.csv'):
  if p==market:r['file']=r['path']
  if r['file'] in ['rows.csv','renames.csv','sources.csv','halts.csv','daily.csv','exchange.py','fixes/302132.diff']:
   assert sha(p/r['file'])==r['sha256']
batch=run(sys.executable,'-B',base/'batch.py',repo)
assert batch==(base/'batch.json').read_bytes()
lineage=run('node',base/'lineage.cjs',repo)
assert lineage==(base/'lineage.json').read_bytes()
native=json.loads(lineage)
with tempfile.TemporaryDirectory() as d:
 tmp=Path(d);v=tmp/'V6_BO';v.mkdir()
 for folder in ['src','scripts','config']:
  shutil.copytree(repo/'V6_BO'/folder,v/folder)
 shutil.copy2(repo/'V6_BO/server.js',v)
 patch=market/'fixes/302132.diff'
 run('patch','--fuzz=0','--batch','--forward','-p1','-i',patch,cwd=tmp)
 updated=json.loads(run('node',base/'lineage.cjs',repo,tmp))
 affected={k for k in updated['hashes'] if native['hashes'][k]!=updated['hashes'][k]}
 assert affected=={'V6_BO/src/core/a-share-price-limit.js'}
 assert subset(native,[k for k in native if k not in ['identities','hashes']])==subset(updated,[k for k in updated if k not in ['identities','hashes']])
 for n in ['base','withEight']:
  assert native['identities'][n]['unresolvedInSupplied']==['302132']
  assert not updated['identities'][n]['unresolvedInSupplied']
  assert native['identities'][n]['identified']+1==updated['identities'][n]['identified']
 run(sys.executable,'-B',base/'decisions.py',terms,tmp)
 for name in ['changes.csv','rows.csv']:assert (tmp/name).read_bytes()==(base/name).read_bytes()
daily={r['day']:r for r in rows(market/'daily.csv')}
sources={r['file']:r for r in rows(market/'sources.csv')}
halts=rows(market/'halts.csv')
renames=rows(market/'renames.csv')
study=get(base/'study.json')
for k,r in study['receipts'].items():
 s=sources[k];assert s['receivedUTC']==r['receivedUTC'] and s['bodySHA256']==r['sha256'] and s['bytesVerified']=='True'
assert sorted(d for d in daily if d>='2026-12-02')==[r['date'] for r in study['daily']]
for r in study['daily']:
 d=r['date'];m=daily[d]
 assert int(m['a'])==r['current'] and r['riskNames']==int(m['st']) and r['zero']==int(m['noTrade']) and r['codesSHA256']==m['codeSha256']
 assert r['zero']==sum(h['firstInWindow']<=d<=h['lastInWindow']for h in halts)
assert native['priorSZ']['codesSHA256']==daily['2026-12-03']['codeSha256']
assert {r['symbol'] for r in halts if r['firstInWindow']<='2026-12-03'<=r['lastInWindow']}==set(native['priorSZ']['haltOverlapRetained'])
z=study['summary']
assert { (r['day'],r['symbol'])for r in renames if r['stChanged']=='True'and r['day']>'2026-12-02'}=={(r['day'],r['code'])for r in z['riskChanges']}
assert sum(r['day']>'2026-12-02'for r in renames)==z['allNameChanges']
assert len(study['daily'])==z['days']==18
for key,count in z['activeAndOmitted'].items():assert sum(r[key] for r in study['daily'])==count
post=z['subsequentFrozenStudy']
assert len(post['bySession'])==17
for r,s in zip(study['daily'][1:],post['bySession']):
 assert r['date']==s['day'] and r['frozenInactive']==s['alreadyDelisted'] and r['frozenMissing']==s['absentFromFreeze']
 assert r['current']==s['observed']+s['absentFromFreeze'] and post['cohortSize']==s['observed']+s['alreadyDelisted']
for k,n in post['outcomes'].items():assert n==sum(r[k]for r in post['bySession'])
if len(sys.argv)==5:
 assert run(sys.executable,'-B',base/'study.py',repo,market,sys.argv[4])==(base/'study.json').read_bytes()
print(json.dumps(dict(candidate=head,files=len(files),checkedOriginalDocuments=len(set(native['hashes'])|set(json.loads(batch)['hashes'])),
 priorSZSE=native['priorSZ']['passedMembership'],nextSessions=post['sessions'],vintageMemberDays=post['outcomes']['observed'],
 missingInOriginal=native['identities']['withEight']['unresolvedInSupplied'],missingAfterIsolatedProposedPatch=updated['identities']['withEight']['unresolvedInSupplied'],
 sourceReceipts=len(study['receipts']),locallyReparsedPrivateBytes=len(sys.argv)==5,networkRequests=0,recommendations=18,retained=32,officialSignatures=0)))
