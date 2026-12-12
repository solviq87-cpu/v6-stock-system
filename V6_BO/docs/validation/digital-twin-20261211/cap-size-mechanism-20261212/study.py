#!/usr/bin/env python3
"""DTL40: preparation/hash checks only unless a separate exact review authorizes one group."""
from pathlib import Path
import argparse,datetime,hashlib,json,os,re,resource,signal,subprocess,sys,time
os.umask(0o077)
HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[4]
BASE='7517e5e107390b5f96440b87e6c2da0bc923d582'
NODE=Path('/workspace/private-dtl/node22-cache/_npx/e5e7bdc4f892e393/node_modules/node/bin/node')
CHILD=HERE/'study.cjs'
PLAN=HERE/'plan-draft.json'
WRAPPER=ROOT/'V6_BO/tests/helpers/deny-network-connect.py'
SOURCE_ROOTS=[
 'V6_BO/src/core/advanced-portfolio-evidence.js','V6_BO/src/core/execution-risk.js',
 'V6_BO/src/core/factor-size-style-evidence.js','V6_BO/src/core/factor-evidence-capture.js',
 'V6_BO/src/core/factor-shadow-evolution.js','V6_BO/scripts/factor-source-preflight.js',
 'V6_BO/scripts/factor-eod-capture.js']
def sha(b):return hashlib.sha256(b).hexdigest()
def store(p,data):
 with p.open('x',encoding='utf-8') as f:json.dump(data,f,ensure_ascii=False,indent=2);f.write('\n')
 os.chmod(p,0o600)
def identity(p):
 assert not p.is_symlink() and p.is_file();b=p.read_bytes()
 return {'path':p.relative_to(ROOT).as_posix(),'bytes':len(b),'sha256':sha(b)}
def git(*args):return subprocess.check_output(['git','--no-optional-locks','-C',str(ROOT),*args])
def closure():
 todo=[ROOT/r for r in SOURCE_ROOTS]+[WRAPPER];seen=set()
 while todo:
  p=todo.pop().resolve();assert p.is_relative_to(ROOT) and p.is_file()
  if p in seen:continue
  seen.add(p);assert len(seen)<=1024
  if p.suffix not in ('.js','.cjs'):continue
  for rel in re.findall(r"require\(['\"]([^'\"]+)['\"]\)",p.read_text()):
   if not rel.startswith('.'):continue
   q=(p.parent/rel).resolve();options=[q,Path(str(q)+'.js'),Path(str(q)+'.cjs'),Path(str(q)+'.json'),q/'index.js']
   found=next((x for x in options if x.is_file()),None)
   assert found is not None,('unresolved-static-relative-require',str(p),rel)
   todo.append(found)
 rows=[]
 for p in sorted(seen):
  r=identity(p);raw=git('show',BASE+':'+r['path']);assert sha(raw)==r['sha256']
  r['gitBlob']=git('rev-parse',BASE+':'+r['path']).decode().strip();rows.append(r)
 return rows
def prepare():
 assert git('rev-parse','HEAD').decode().strip()==BASE
 assert not PLAN.exists(),'O_EXCL frozen plan must not be overwritten'
 p={'schemaVersion':1,'status':'prepared-awaiting-root-and-next-static-review-no-experiment-executed',
  'originalTaskId':'40.a','originalTaskCount':80,'originalConditionCount':452,'preSigned':False,
  'ledger':'https://github.com/solviq87-cpu/v6-stock-system/issues/168','sourceBase':BASE,
  'methodId':'dtl40-capacity-size-input-domain/non-adopted-v1','classification':'explicit-artificial-mechanism-fixture',
  'sourceRoots':SOURCE_ROOTS,'sources':closure(),
  'tools':[identity(CHILD),identity(Path(__file__))],
  'inputs':[identity(HERE/'fixture.json'),identity(HERE/'future-input-contract.json')],
  'sourceScopeLimit':'Fixed public Git relative-literal require closure plus original network wrapper. Future intake modules are bound but not executed. Dynamic requires/configs outside this closure are not certified.',
  'resourceBudget':{'wholeChildTimeoutSeconds':15,'cpuSeconds':5,'nodeOldSpaceMiB':256,'coreBytes':0,'singleAllowedCpu':True,'priority':'nice10 inherited'},
  'runtime':{'node22':str(NODE),'kernelWrapper':WRAPPER.relative_to(ROOT).as_posix(),
   'network':'Original seccomp deny connect/sendto/sendmsg/sendmmsg/io_uring_setup; real ENETUNREACH negative control before exec. Preparation does not execute it.',
   'environment':'Fresh PATH/TMPDIR/LANG/TZ/task-specific authorization only; no HOME reassignment/inherited credentials.'},
  'groupCount':1,'scenarioCount':3,'labelArmsPerScenario':3,'plannedRows':9,
  'plannedBusinessCalls':{'capacityScenarios':9,'executionCapacity':9,'normalizeSizeEvidence':9},
  'exactOutputs':['Every actual original input/output and SHA','9 null synthetic size normalizations',
   '3 strict size-label pairs and 3 strict market-label pairs at fixed inner inputs',
   'strict quantity predicates and predeclared original-rounded money absolute tolerance1e-8',
   'actual business/effective exit, timeout, post-exit rusage, module hashes, before/after bound sources',
   'unknown or unexpected values preserved before failing; no retry or threshold adjustment'],
  'fixedMechanism':'same price10/order budget1m/lot100/targetWeight1/maxParticipation1%/fee5bps/impact50bps-at-limit; prior volume+amount co-scaled; no feeEstimator',
  'syntheticPolicy':'Preserve fixture/synthetic on prior and size. Prior evidenceKind historical is API prior-role fiction, not a real-data classification. Size normalizer must reject; never clear flags or enter original PIT partition.',
  'interpretation':{'assumptionLabelOnly':True,'originalModelConsumesSize':False,'realStockSizeEffect':'not-identifiable',
    'highQuantity':'100000 estimated shares is quantity upper bound, requires 5500 cost buffer, not affordable fill',
    'cannotConclude':['real small/large cap have no difference','real market liquidity state has no effect','a statistical/casual size effect','full original40.a acceptance','production wiring or strategy upgrade']},
  'existingEvidenceInheritedNotRerun':['../CAPACITY.md and capacity-result.json: old119/1071 controls','original participation-plan replay and DTL39 controls','original35.d size/style evidence; not capacity-size wiring'],
  'futureInputState':'needs-data; requirements in future-input-contract.json, no qualified real cap+amount cohort supplied to this package',
  'executionPolicy':'Separate exact root+next static review with maximumBusinessGroups=1; O_EXCL private run directory; one explicitly approved run id; no automatic retry. Source drift forces effective nonzero even when child exit0.',
  'businessCallsExecuted':0,'experimentsExecuted':0,'marketCalls':0,'trainingCalls':0,'notificationCalls':0,'production':False,'formalStrategyChanged':False,'newFees':0}
 store(PLAN,p)
 print(json.dumps({'preparedOnly':True,'businessCallsExecuted':0,'planSha256':sha(PLAN.read_bytes()),'sourceFiles':len(p['sources']),'rowsPlannedNotRun':9}))
def checked_plan():
 p=json.loads(PLAN.read_text())
 assert p['sourceBase']==BASE
 for r in p['sources']:
  assert identity(ROOT/r['path'])=={k:r[k] for k in ('path','bytes','sha256')},r['path']
  assert sha(git('show',BASE+':'+r['path']))==r['sha256']
  assert git('rev-parse',BASE+':'+r['path']).decode().strip()==r['gitBlob']
 for r in p['tools']+p['inputs']:assert identity(ROOT/r['path'])==r,r['path']
 return p
def limits():
 resource.setrlimit(resource.RLIMIT_CPU,(5,5));resource.setrlimit(resource.RLIMIT_CORE,(0,0))
 os.sched_setaffinity(0,{min(os.sched_getaffinity(0))});os.nice(10)
def run(run_id,review):
 assert re.fullmatch('[a-z0-9-]{1,40}',run_id)
 p=checked_plan();r=json.loads(review.read_text())
 assert r['approvedByRoot'] is True and r['approvedByNext'] is True
 assert r['authorizedRunId']==run_id and r['maximumBusinessGroups']==1
 for key,expected in [('planSha256',sha(PLAN.read_bytes())),('childSha256',sha(CHILD.read_bytes())),('launcherSha256',sha(Path(__file__).read_bytes())),('fixtureSha256',sha((HERE/'fixture.json').read_bytes()))]:assert r[key]==expected,key
 private=Path('/workspace/private-dtl')/('cap-size-mechanism-'+run_id+'-20261212')
 private.mkdir(mode=0o700);(private/'tmp').mkdir(mode=0o700)
 for src,name in [(PLAN,'plan.json'),(review,'review.json'),(HERE/'fixture.json','fixture.json')]:
  with (private/name).open('xb') as f:f.write(src.read_bytes())
 guarded=p['sources']+p['tools']+p['inputs']+[identity(PLAN)]
 before=[identity(ROOT/z['path']) for z in guarded]
 env={'PATH':str(NODE.parent)+':/usr/bin:/bin','TMPDIR':str(private/'tmp'),'LANG':'C.UTF-8','TZ':'UTC','DTL40_CHILD_AUTHORIZED':'exact-review-receipt-verified'}
 cmd=[sys.executable,str(WRAPPER),str(NODE),'--max-old-space-size=256',str(CHILD),'--child-only',str(private)]
 start=datetime.datetime.now(datetime.timezone.utc).isoformat();t=time.monotonic();timeout=False
 with (private/'stdout.raw').open('xb') as out,(private/'stderr.raw').open('xb') as err:
  proc=subprocess.Popen(cmd,cwd=ROOT,env=env,stdout=out,stderr=err,start_new_session=True,preexec_fn=limits)
  while True:
   pid,status,usage=os.wait4(proc.pid,os.WNOHANG)
   if pid:proc.returncode=os.waitstatus_to_exitcode(status);break
   if time.monotonic()-t>=15:
    timeout=True;os.killpg(proc.pid,signal.SIGKILL);_,status,usage=os.wait4(proc.pid,0);proc.returncode=os.waitstatus_to_exitcode(status);break
   time.sleep(.01)
 elapsed=time.monotonic()-t;after=[]
 for z in guarded:
  try:after.append(identity(ROOT/z['path']))
  except (OSError,AssertionError) as error:after.append({'path':z['path'],'identityReadFailed':type(error).__name__})
 unchanged=before==after;effective=proc.returncode if proc.returncode else (0 if unchanged and not timeout else 1)
 members=[]
 for f in sorted(private.iterdir()):
  if f.is_file():b=f.read_bytes();members.append({'name':f.name,'bytes':len(b),'sha256':sha(b)})
 receipt={'schemaVersion':1,'runId':run_id,'classification':p['classification'],'sourceBase':BASE,
  'actualGitHead':git('rev-parse','HEAD').decode().strip(),'startedAt':start,'businessExitCode':proc.returncode,'effectiveExitCode':effective,
  'rejectionReason':None if unchanged else 'BOUND_SOURCE_CHANGED_REJECTED','timedOut':timeout,'wholeChildSeconds':elapsed,
  'postExitRusage':{'maxRssKiB':usage.ru_maxrss,'userSeconds':usage.ru_utime,'systemSeconds':usage.ru_stime},
  'rusageScope':'entire kernel wrapper+Node exact child after exit, not algorithm-only/whole-host peak',
  'sourceUnchanged':unchanged,'guardScope':'bound public source modules plus frozen child/launcher/input/plan bytes','sourceBefore':before,'sourceAfter':after,'members':members,
  'businessGroupAttempts':1,'automaticRetries':0,'production':False,'newFees':0}
 store(private/'receipt.json',receipt)
 print(json.dumps({'privateDir':str(private),'receiptSha256':sha((private/'receipt.json').read_bytes()),'businessExitCode':proc.returncode,'effectiveExitCode':effective,'timedOut':timeout,'sourceUnchanged':unchanged}))
 return effective
def check(run_id):
 assert re.fullmatch('[a-z0-9-]{1,40}',run_id)
 private=Path('/workspace/private-dtl')/('cap-size-mechanism-'+run_id+'-20261212')
 r=json.loads((private/'receipt.json').read_text())
 for m in r['members']:
  assert Path(m['name']).name==m['name'];f=private/m['name'];assert not f.is_symlink();b=f.read_bytes()
  assert len(b)==m['bytes'] and sha(b)==m['sha256']
 if (private/'result.json').exists():assert json.loads((private/'stdout.raw').read_text())==json.loads((private/'result.json').read_text())
 print(json.dumps({'readOnlyHashCheckPassed':True,'businessCallsExecuted':0,'actualBusinessExit':r['businessExitCode'],'actualEffectiveExit':r['effectiveExitCode']}))
if __name__=='__main__':
 a=argparse.ArgumentParser();g=a.add_mutually_exclusive_group(required=True);g.add_argument('--prepare',action='store_true');g.add_argument('--static-check',action='store_true');g.add_argument('--run');g.add_argument('--check');a.add_argument('--review-approval',type=Path);v=a.parse_args()
 if v.prepare:prepare()
 elif v.static_check:checked_plan();print(json.dumps({'staticIdentityCheckPassed':True,'experimentExecuted':False,'businessCallsExecuted':0}))
 elif v.check:check(v.check)
 else:
  assert v.review_approval is not None,'separate root+next exact static approval required';sys.exit(run(v.run,v.review_approval))
