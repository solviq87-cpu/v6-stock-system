#!/usr/bin/env python3
"""Only new reviewed durability/reserve/cohort boundaries; no old12/hook6/528d business replay."""
from pathlib import Path
import argparse,datetime,gzip,hashlib,json,os,re,resource,signal,subprocess,sys,time
os.umask(0o077)
HERE=Path(__file__).resolve().parent;ROOT=HERE.parents[4]
BASE='69959f3050b244d5384d799477726bed8b37cca8'
NODE=Path('/workspace/private-dtl/node22-cache/_npx/e5e7bdc4f892e393/node_modules/node/bin/node')
WRAPPER=ROOT/'V6_BO/tests/helpers/deny-network-connect.py'
PLAN=HERE/'boundary-plan.json'
ROOT_MODULES=['research-workspace-store','account-process-lock','bounded-evidence-json','native-strategy-experiment','factor-shadow-evolution','forward-signal-observer','factor-size-style-evidence','advanced-portfolio-evidence']
def sha(b):return hashlib.sha256(b).hexdigest()
def git(*args):return subprocess.check_output(['git','--no-optional-locks','-C',str(ROOT),*args])
def write(p,x):
 with p.open('x') as f:json.dump(x,f,ensure_ascii=False,indent=2);f.write('\n')
def ident(p):
 assert p.is_file() and not p.is_symlink();b=p.read_bytes();return {'path':str(p.relative_to(ROOT)),'bytes':len(b),'sha256':sha(b)}
def closure():
 monitor=ROOT/'V6_BO/docs/validation/digital-twin-20261211/archive-monitor.cjs'
 section=monitor.read_text().split('const monitorFiles=()=>[',1)[1].split('.map(n=>',1)[0]
 literals=re.findall(r"'([^']+)'",section)
 extra=[monitor]
 for name in literals:
  extra.append(monitor.parent/name if name in ['daily-archive-study.cjs','cap-size-consumer-20261212/consumer.cjs'] else (ROOT/'V6_BO/src/core'/name).resolve())
 todo=extra+[ROOT/'V6_BO/src/core'/str(n+'.js') for n in ROOT_MODULES]+[ROOT/'V6_BO/src/strategy/model-evidence-clock.js',ROOT/'V6_BO/scripts/factor-eod-capture.js',WRAPPER];seen=set()
 while todo:
  p=todo.pop().resolve()
  if p in seen:continue
  assert p.is_relative_to(ROOT) and p.is_file();seen.add(p);assert len(seen)<=1024
  if p.suffix not in ('.js','.cjs'):continue
  for n in re.findall(r"require\(['\"]([^'\"]+)['\"]\)",p.read_text()):
   if not n.startswith('.'):continue
   q=(p.parent/n).resolve();options=[q,Path(str(q)+'.js'),Path(str(q)+'.json'),Path(str(q)+'.cjs'),q/'index.js']
   found=next((x for x in options if x.is_file()),None);assert found is not None,(p,n);todo.append(found)
 rows=[]
 for p in sorted(seen):
  r=ident(p);base_sha=sha(git('show',BASE+':'+r['path']));r['baseGitSha256']=base_sha
  if r['path'] in ['V6_BO/docs/validation/digital-twin-20261211/archive-monitor.cjs','V6_BO/docs/validation/digital-twin-20261211/cap-size-consumer-20261212/consumer.cjs']:r['candidateHelper']=True
  else:assert base_sha==r['sha256']
  r['gitBlob']=git('rev-parse',BASE+':'+r['path']).decode().strip();rows.append(r)
 return rows
def prepare():
 assert git('rev-parse','HEAD').decode().strip()==BASE
 p={'schemaVersion':1,'sourceBase':BASE,'originalId':'40.a','taskCount':80,'conditionCount':452,
 'classification':'synthetic-new-consumer-boundary-controls-only','old528dLabelExperimentExecuted':False,'old12WiringControlsRerun':False,
 'plannedControls':12,'plannedOriginalCapacityCalls':0,'qualifiedRealPositivePath':'not-executed-no-qualified-cap-plus-liquidity-cohort-supplied',
 'controls':['needs-data fsync failure/reuse rejects until confirmed','completed reuse common original confirm helper','future cohort','cohort/episode original frozen mismatch','cohort price feed mismatch','receipt capture mismatch','small output three-event budget','1999 count reserve refuses','128MiB reserve refuses','2MiB result bound refuses','registered result/failure reserve','nonfinite payload refuses'],
 'sourceScope':'literal public require closure plus explicit dynamic core roots; original sourceObservation additionally executes its own public-corpus hash in the adapter. Not whole repository runtime certification.',
 'sources':closure(),'tools':[ident(HERE/n) for n in ['consumer.cjs','boundary-controls.cjs','check_boundary.py']],
 'resources':{'wholeSeconds':30,'cpuSeconds':5,'nodeOldSpaceMiB':256,'coreBytes':0,'singleCpu':True,'nice':10},
 'kernelNetwork':'original deny-network-connect wrapper and actual ENETUNREACH negative before exec; no external calls',
 'execution':'one O_EXCL new wiring control group only, no automatic retries; raw stdout/stderr/results/journal kept private; original source/tool/plan before-after changes force effective nonzero',
 'syntheticPolicy':'Original negative flags stay; no synthetic size stripped/relabelled as legitimate input. Original capture may accept constructed protocol feed naming imported; outside source declaration remains artificial and capacity is not called.',
 'production':False,'formalCodeChanged':False,'marketCalls':0,'trainingCalls':0,'newFees':0}
 write(PLAN,p);print(json.dumps({'prepared':True,'planSha256':sha(PLAN.read_bytes()),'sourceFiles':len(p['sources']),'businessControlsExecuted':0}))
def checked():
 p=json.loads(PLAN.read_text())
 for x in p['sources']+p['tools']:assert ident(ROOT/x['path'])=={k:x[k] for k in ['path','bytes','sha256']},x['path']
 for x in p['sources']:assert sha(git('show',BASE+':'+x['path']))==x['baseGitSha256']
 return p
def limits():
 resource.setrlimit(resource.RLIMIT_CPU,(5,5));resource.setrlimit(resource.RLIMIT_CORE,(0,0));os.sched_setaffinity(0,{min(os.sched_getaffinity(0))});os.nice(10)
def run(run_id):
 assert re.fullmatch('[a-z0-9-]{1,40}',run_id);p=checked();private=Path('/workspace/private-dtl')/('cap-size-boundary-'+run_id+'-20261212');private.mkdir(mode=0o700);(private/'tmp').mkdir(mode=0o700)
 (private/'plan.json').write_bytes(PLAN.read_bytes())
 guard=p['sources']+p['tools']+[ident(PLAN)];before=[ident(ROOT/x['path']) for x in guard]
 env={'PATH':str(NODE.parent)+':/usr/bin:/bin','TMPDIR':str(private/'tmp'),'LANG':'C.UTF-8','TZ':'UTC','DTL40_BOUNDARY_CONTROL':'bounded-once'}
 cmd=[sys.executable,str(WRAPPER),str(NODE),'--max-old-space-size=256',str(HERE/'boundary-controls.cjs'),str(private)]
 start=datetime.datetime.now(datetime.timezone.utc).isoformat();t=time.monotonic();timeout=False
 with (private/'stdout.raw').open('xb') as out,(private/'stderr.raw').open('xb') as err:
  proc=subprocess.Popen(cmd,cwd=ROOT,env=env,stdout=out,stderr=err,start_new_session=True,preexec_fn=limits)
  while True:
   pid,status,usage=os.wait4(proc.pid,os.WNOHANG)
   if pid:proc.returncode=os.waitstatus_to_exitcode(status);break
   if time.monotonic()-t>=30:
    timeout=True;os.killpg(proc.pid,signal.SIGKILL);_,status,usage=os.wait4(proc.pid,0);proc.returncode=os.waitstatus_to_exitcode(status);break
   time.sleep(.01)
 elapsed=time.monotonic()-t;after=[]
 for x in guard:
  try:after.append(ident(ROOT/x['path']))
  except (OSError,AssertionError) as e:after.append({'path':x['path'],'readIdentityFailed':type(e).__name__})
 unchanged=before==after;effective=proc.returncode if proc.returncode else (0 if unchanged and not timeout else 1)
 members=[]
 for f in sorted(private.rglob('*')):
  if f.is_symlink():members.append({'path':str(f.relative_to(private)),'symlink':True});continue
  if f.is_file() and not f.name.endswith('.guard'):
   b=f.read_bytes();members.append({'path':str(f.relative_to(private)),'bytes':len(b),'sha256':sha(b)})
 r={'schemaVersion':1,'runId':run_id,'classification':p['classification'],'sourceBase':BASE,'actualGit':git('rev-parse','HEAD').decode().strip(),
  'startedAt':start,'businessExit':proc.returncode,'effectiveExit':effective,'timedOut':timeout,'wholeSeconds':elapsed,'sourceUnchanged':unchanged,
  'sourceBefore':before,'sourceAfter':after,'postExitRusage':{'maxRssKiB':usage.ru_maxrss,'userSeconds':usage.ru_utime,'systemSeconds':usage.ru_stime},
  'rusageScope':'wait4 exact wrapper/direct Node child; not summed simultaneous process/host peak','members':members,'automaticRetries':0,'attempts':1,
  'old528dExperimentExecuted':False,'newFees':0}
 write(private/'receipt.json',r);print(json.dumps({'privateDir':str(private),'receiptSha256':sha((private/'receipt.json').read_bytes()),'businessExit':proc.returncode,'effectiveExit':effective,'timedOut':timeout,'sourceUnchanged':unchanged,'wholeSeconds':elapsed}));return effective
def check(run_id):
 assert re.fullmatch('[a-z0-9-]{1,40}',run_id);private=Path('/workspace/private-dtl')/('cap-size-boundary-'+run_id+'-20261212');r=json.loads((private/'receipt.json').read_text())
 for x in r['members']:
  f=private/x['path'];assert f.resolve().is_relative_to(private)
  if x.get('symlink'):assert f.is_symlink();continue
  assert not f.is_symlink();b=f.read_bytes();assert len(b)==x['bytes'] and sha(b)==x['sha256']
 if (private/'boundary-result.json').exists():assert json.loads((private/'boundary-result.json').read_text())==json.loads((private/'stdout.raw').read_text())
 print(json.dumps({'hashOnlyCheck':True,'businessRerun':False,'businessExit':r['businessExit'],'effectiveExit':r['effectiveExit']}))
if __name__=='__main__':
 a=argparse.ArgumentParser();g=a.add_mutually_exclusive_group(required=True);g.add_argument('--prepare',action='store_true');g.add_argument('--static-check',action='store_true');g.add_argument('--run-boundary');g.add_argument('--check');v=a.parse_args()
 if v.prepare:prepare()
 elif v.static_check:checked();print(json.dumps({'staticIdentityCheck':True,'businessCalls':0}))
 elif v.check:check(v.check)
 else:sys.exit(run(v.run_boundary))
