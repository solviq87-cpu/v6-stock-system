"""Apply proposed diffs to disposable copies only. --tests needs a separate offline network namespace and node 22."""
import socket,hashlib,json,re,sys,tempfile,subprocess,shutil
from pathlib import Path
FIX=Path(__file__).resolve().parent
HEAD='3e29ad446a3b3f053d8090ed46a85015617723fe'
ORDER=['302132','13a-queue','13a-consumer','302132-consumers','MD21-opening','FN111-close-direction']
TESTS="""tests/c19-stock-news.test.mjs
tests/fayo-d-security-lifecycle-evidence.test.js
tests/hithink-history-close-fallback.test.js
test/muse-semantics-mod050810.test.mjs
test/muse-pipeline.test.mjs
test/muse-ledger26-handoff-08.test.mjs
test/muse-p1a-p1b-ledger26-supply.test.mjs
test/muse-p1b-threshold-contract.test.mjs
test/muse-p1b-recon-health-recalc.test.mjs
test/muse-p1b-recon-health-denominator.test.mjs
test/muse-p1b-recon-health-readback.test.mjs
tests/intraday-session-feed.test.js
tests/nova-auction-review-summary.test.mjs
tests/fayo-close-direction.test.js""".split()
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest() if p.is_file() else None
def check(repo,tests=False):
 repo=Path(repo).resolve()
 if (repo/'.git').exists():
  assert subprocess.check_output(['git','-C',repo,'rev-parse','HEAD'],text=True).strip()==HEAD
 if tests:
  assert {n for i,n in socket.if_nameindex()}=={'lo'},'Use an isolated, offline network namespace'
 records=[];affected=set();base={}
 with tempfile.TemporaryDirectory(prefix='market-only-') as tmp:
  tmp=Path(tmp)
  if tests:
   shutil.copytree(repo/'V6_BO',tmp/'V6_BO',ignore=shutil.ignore_patterns('node_modules','.git'))
   fixtures={}
   for item in ('scan-reasons','auction199','followup201'):
    aux='docs/validation/fayo-1149-'+item+'.json';(tmp/aux).parent.mkdir(parents=True,exist_ok=True)
    shutil.copyfile(repo/aux,tmp/aux);fixtures[aux]=sha(repo/aux)
  for name in ORDER:
   diff=FIX/(name+'.diff')
   txt=diff.read_text()
   files=re.findall(r'^[+]{3} b/(V6_BO/\S+)$',txt,flags=re.M)
   old=re.findall(r'^--- (\S+)$',txt,flags=re.M)
   assert len(files)==len(old)>0 and all('..' not in Path(f).parts and k in ['/dev/null','a/'+f] for k,f in zip(old,files))
   for f in files:
    if f not in affected:
     base[f]=sha(repo/f)
     if not tests and base[f]:
      (tmp/f).parent.mkdir(exist_ok=True,parents=True)
      shutil.copyfile(repo/f,tmp/f)
     assert sha(tmp/f)==base[f]
     affected.add(f)
   proc=subprocess.run(['patch','--batch','--forward','--fuzz=0','-p1'],input=diff.read_bytes(),cwd=tmp,stdout=subprocess.PIPE,stderr=subprocess.STDOUT)
   assert proc.returncode==0,proc.stdout.decode()
   assert not any('fuzz' in r for r in proc.stdout.decode().splitlines())
   records.append(dict(name=diff.name,sha256=sha(diff),touched=files,offsets=[r for r in proc.stdout.decode().splitlines() if 'offset' in r]))
  after={f:sha(tmp/f) for f in sorted(affected)}
  assert all(after[f] and after[f]!=base[f] for f in affected)
  status=dict(candidate=HEAD,appliesInOrder=records,files=len(after),before=base,after=after)
  if tests:
   version=subprocess.check_output(['node','-v'],text=True).strip()
   proc=subprocess.run(['node','--test','--test-reporter=tap',*TESTS],cwd=tmp/'V6_BO',stdout=subprocess.PIPE,stderr=subprocess.STDOUT)
   tap=proc.stdout.decode()
   checks={k:int(n) for k,n in re.findall(r'^# (tests|pass|fail|cancelled|skipped|todo) (\d+)$',tap,re.M)}
   if proc.returncode or not checks or checks['tests']!=checks['pass']:
    sys.stderr.write(tap)
    raise AssertionError('targeted joint checks')
   assert after=={f:sha(tmp/f) for f in sorted(affected)}
   status['targeted']=dict(node=version,fixtures=fixtures,files=TESTS,result=checks,names=re.findall(r'^ok \d+ - (.*)$',tap,re.M),scope='Combined temporary copy, selected interactions only. Not repository validation. No frozen manifest changed.')
  assert base=={f:sha(repo/f) for f in base}
  return status
if __name__=='__main__':print(json.dumps(check(sys.argv[1],'--tests' in sys.argv[2:]),ensure_ascii=False,indent=2))
