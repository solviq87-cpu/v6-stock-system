"""Re-check only the affected C38 paths and original market evidence. No network."""
import sys,json,tempfile,shutil,subprocess,socket,csv,hashlib,re,os
from pathlib import Path
assert __debug__ and {s for _,s in socket.if_nameindex()}=={'lo'},'execute via unshare -Urn'
os.environ.update(GIT_OPTIONAL_LOCKS='0')
repo,prior,market,mini=[Path(x).resolve() for x in sys.argv[1:5]]
base=market/'head522f'
def h(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def read(p):return json.loads(p.read_bytes())
def run(*args):return subprocess.check_output(args)
def pin(p):return run('git','-C',p,'rev-parse','HEAD').strip().decode()
assert pin(prior)=='522f98cebfd7adff52c422fb73255dfe01823e55'
assert pin(repo)=='649386b78cd12f41f0698da6368d01a2973d6f23'
evidence={}
for f,k in [('prior-clocks','inputs'),('intraday','inputs'),('catalog','hashes'),('focus-route','files'),('price-check','files'),('head522f/news','digests'),('head522f/quote-clock','digests'),('head522f/turnover','hashes')]:
 for path,v in read(market/(f+'.json'))[k].items():
  assert h(repo/path)==h(prior/path)==v,path
  evidence[path]=v
for f in ['focus','price-check']:
 assert run('node',market/(f+'.cjs'),repo)==(market/('focus-route' if f=='focus' else f)).with_suffix('.json').read_bytes()
gov=read(market/'gov.json')
assert h(repo/'V6_BO'/gov['source'])==gov['hash']
R=Path('docs/validation/fayo-unified-20261226')
for f in ['open.csv','ids.csv']:
 assert h(repo/R/f)==h(prior/R/f)
target=read(base/'move.json')
assert target['candidate']==pin(prior)
observed={};tracked={}
for k,v in target['hashes'].items():
 if k.startswith(('3e29ad44/','proposed/')):continue
 assert h(repo/'V6_BO'/k)==h(prior/'V6_BO'/k)==v
 tracked[k]=v
changed=run('git','-C',repo,'diff','--name-only',pin(prior),pin(repo),'--','V6_BO').decode().splitlines()
assert len(changed)==5
tests=['fayo-c38-move-coverage.test.mjs','fayo-quant-radar-clock.test.mjs']
with tempfile.TemporaryDirectory() as d:
 tmp=Path(d);(tmp/'V6_BO').mkdir()
 out=tmp/'V6_BO/server.js'
 shutil.copyfile(repo/'V6_BO/server.js',out)
 diff=base/'C38-clock.diff'
 subprocess.run(['patch','-s','--fuzz=0','--batch','--forward','-p1'],input=diff.read_bytes(),cwd=tmp,check=True)
 assert h(out)==target['hashes']['proposed/server.js']
 for name,extra,rc in [('native',[],1),('proposed',[out],0)]:
  r=subprocess.run(['node',mini/'C38-case.mjs',repo,*extra],capture_output=True)
  assert r.returncode==rc and r.stdout==(mini/(name+'.json')).read_bytes()
  if rc:assert b'A completed eligible hit disappears' in r.stderr
  obj=json.loads(r.stdout)
  observed[name]={k:obj[k] for k in ['delayMs','reported','evaluated','visible','rejectedFutureAtPlus1ms']}
  observed[name].update(exit=rc,reportSHA256=h(mini/(name+'.json')))
 result=run('node','--test','--test-name-pattern=C38',*(repo/'V6_BO/tests'/f for f in tests)).decode()
 assert '# pass 10' in result and '# fail 0' in result
 names=re.findall(r'(?m)^ok \d+ - (C38 [^\n]+)',result);assert len(names)==10
 if len(sys.argv)==9:
  old,raw,local,other=[Path(x).resolve() for x in sys.argv[5:]]
  assert pin(old)=='3e29ad446a3b3f053d8090ed46a85015617723fe'
  data=tmp/'rows.json'
  data.write_bytes(run(sys.executable,'-B',base/'move-input.py',raw,local,other))
  assert h(data)==target['normalizedInputHash']
  # move.mjs has a literal 522f label. Having checked the six real input files above,
  # keep the original comparator bytes intact and report the real caller head separately.
  assert run('node',base/'move.mjs',repo,old,data,tmp)==(base/'move.json').read_bytes()
 else:assert len(sys.argv)==5
print(json.dumps(dict(candidate=pin(repo),original=pin(prior),version=run('node','-v').decode().strip(),priorEvidenceChecked=len(evidence),openSHA256=h(repo/R/'open.csv'),changedV6=changed,unchangedC38=tracked,nativeC38Cases=names,miniSHA256=h(mini/'C38-case.mjs'),proposalSHA256=h(diff),miniResults=observed,retainedComparison=h(base/'move.json'),replayedCachedQuotes=len(sys.argv)==9,scope='Same C38 scanner and reader. mini outputs match both previous records byte for byte. Historical focus and price replays identical. No new sampling, signature, or status change.'),ensure_ascii=False,indent=2))
