"""Offline incremental replay. HEAD1973 MARKET TERMS COHORT [LOCAL RAW]. Use Node 22 and unshare -Urn."""
from pathlib import Path
import csv,json,os,socket,tempfile,hashlib,subprocess,re,sys,shutil
assert __debug__ and {s for _,s in socket.if_nameindex()}=={'lo'}
assert len(sys.argv) in (5,7)
base=Path(__file__).resolve().parent
repo,m,t,c,*private=[Path(x).resolve()for x in sys.argv[1:]]
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
load=lambda p:json.loads(p.read_bytes())
env={**os.environ,'GIT_OPTIONAL_LOCKS':'0','GIT_NO_LAZY_FETCH':'1','PYTHONDONTWRITEBYTECODE':'1'}
def run(*args,**kwargs):return subprocess.check_output(args,env=env,**kwargs)
head=run('git','-C',repo,'rev-parse','HEAD').decode().strip()
assert head=='19739e0ab5c7fef6c40ec41002877c2fe1c30e89'
if private:local,raw=private
prev='649386b78cd12f41f0698da6368d01a2973d6f23'
assert run('git','-C',repo,'rev-parse','HEAD^').decode().strip()==prev
delta=run('git','-C',repo,'diff','--name-only','HEAD^','HEAD','--','V6_BO').decode().splitlines()
for folder,digest in zip([m,t,c],['af9cecb6216b57ce5bb67d82f039537763fd5399bc7fb9f23b63ff86f62402bf','d0f33911dad09fbafc632247bc6f727e7ee87358888a557c996d95c8106bb560','ca6b0c1ffe8e08f80d6b6f200d9de0a0196feee0cdc1c4d31251a7afec6186ff']):
 index=folder/'sha256.csv';assert sha(index)==digest
 for row in csv.DictReader(index.open(newline='')):
  assert sha(folder/(row.get('path')or row['file']))==row['sha256'],row
def call(f,*args):
 return json.loads(run(*(['node']if f.suffix in ('.cjs','.mjs')else[sys.executable,'-B']),f,*args))
receipt=dict(candidate=head,previous=prev,node=run('node','--version').decode().strip(),
 changedModules={f:sha(repo/f)for f in delta if not f.startswith(('V6_BO/test','V6_BO/public/sw'))},
 privatelyReparsed=bool(private),matchedEarlier=[])
for folder,name,args in [(c,'lineage.cjs',[]),(c,'batch.py',[]),(t,'order.cjs',[]),(t,'ages.cjs',[]),(t,'contract.cjs',[]),
                         (t,'route.py',[m]),(t,'samples.py',[m]),(t,'legal.py',[local/'terms']if private else[])]:
 actual=call(folder/name,repo,*args);past=load((folder/name).with_suffix('.json'))
 if name=='samples.py':assert actual.pop('candidate')==head and past.pop('candidate')==prev
 assert actual==past,(name,[k for k in actual if actual[k]!=past.get(k)])
 receipt['matchedEarlier'].append(name)
votes=call(t/'votes.cjs',repo,repo);part=call(t/'partition.cjs',repo,repo)
assert votes==load(t/'votes.json')['proposal']
assert part['cases']==load(t/'partition.json')['cases']
receipt['votes']=dict(actualAgreementsByCase={k:v['crossSourceAgreements']for k,v in votes['rows'].items()},actualPublications=votes['publications'],matchedPartitions=len(part['cases']))
unit=call(base/'units.cjs',repo,m,*private[:1]);assert unit.pop('offlineBytesReparsed')==bool(private)
saved=load(base/'units.json');assert saved.pop('offlineBytesReparsed') and saved==unit
receipt['units']=dict(matched=[k for k,v in unit['sums'].items()if v['matchedNative']],clockExcluded=[k for k,v in unit['sums'].items()if not v['matchedNative']])
receipt['originalRoster']=call(base/'membership.cjs',repo)
assert call(m/'board.cjs',repo)==load(m/'board-before.json')
suite=['tests/source-coverage-audit.test.js','tests/market-governance-projection.test.js']
qa=['tests/intraday-session-feed.test.js','tests/nova-auction-review-summary.test.mjs']
execution=['test/'+n+'.test.mjs'for n in ['muse-ledger26-handoff-08','muse-p1a-p1b-ledger26-supply','muse-p1b-recon-health-denominator','muse-p1b-recon-health-recalc','muse-p1b-recon-health-readback','muse-p1b-threshold-contract','muse-semantics-mod050810']]
def tests(root,files,failed=0):
 p=subprocess.run(['node','--test','--test-concurrency=1',*files],capture_output=True,text=True,cwd=root/'V6_BO',env=env)
 names=re.findall(r'(?m)^not ok \d+ - (.+)$',p.stdout)
 if len(names)!=failed:print('\n'.join(line[:180] for line in p.stdout.splitlines()if any(k in line for k in ['Error','error:','not ok','Cannot find','Expected','actual','expected'])),file=sys.stderr)
 assert len(names)==failed and int(re.search(r'(?m)^# fail (\d+)$',p.stdout).group(1))==failed and p.returncode==int(failed>0),(names,p.stderr[:300],p.stdout[-520:])
 return dict(passed=int(re.search(r'(?m)^# pass (\d+)$',p.stdout).group(1)),failed=names)
with tempfile.TemporaryDirectory()as d:
 tmp=Path(d);v=tmp/'V6_BO';v.mkdir()
 shutil.copytree(repo/'V6_BO',v,dirs_exist_ok=True,ignore=shutil.ignore_patterns('node_modules','.git'))
 for n in ('scan-reasons','auction199','followup201'):
  f=Path('docs/validation/fayo-1149-'+n+'.json');(tmp/f).parent.mkdir(parents=True,exist_ok=True);shutil.copy2(repo/f,tmp/f)
 def apply(p):run('patch','--batch','--forward','--fuzz=0','-s','-p1','-i',p,cwd=tmp)
 receipt['tested']={f:sha(v/f) for f in suite+qa+execution}
 receipt['originalTests']=tests(tmp,suite+qa+execution)
 apply(base/'302132-roster.test.diff')
 receipt['newCaseAgainstOriginal']=tests(tmp,suite,1)
 assert receipt['newCaseAgainstOriginal']['failed'][0].startswith('MD02/MD08 retained 302132')
 apply(m/'fixes/302132.diff')
 assert call(m/'board.cjs',tmp,'patched')==load(m/'board-after.json')
 receipt['fixedRoster']=call(base/'membership.cjs',repo,tmp)
 def extra(stage):
  if not private:return
  a=call(m/'board-extra.mjs',tmp,local,raw,'proposed'if stage=='after'else'previous')
  b=load(m/('board-extra-'+stage+'.json'))
  for x in [a,b]:assert len(x['check']['repairReader'].pop('archiveHash'))==64
  assert a==b,stage
 extra('before')
 apply(m/'fixes/302132-consumers.diff')
 extra('after')
 receipt['updatedTests']=tests(tmp,suite+['test/muse-semantics-mod050810.test.mjs','tests/c19-stock-news.test.mjs','tests/fayo-d-security-lifecycle-evidence.test.js','tests/hithink-history-close-fallback.test.js'])
q=load(m/'queue-after.json')
if private:
 x=call(m/'queue.mjs',repo,local,'proposed')
 assert x.pop('sourceSha')!=q['sourceSha']
 assert x=={k:v for k,v in q.items()if k!='sourceSha'}
receipt['queueAfterCorrection']=q['days']
receipt['scope']='Original candidate, followed by an isolated regression and the existing 302132 source diffs. No live network or supplier calls. Optional private mode reparses local opening detail, historical close cohorts, legal notices and 302132 archive. Public mode uses their prior historical summaries. A new temporary observation hash is not asserted identical to the old run.'
print(json.dumps(receipt,ensure_ascii=False,indent=2))
