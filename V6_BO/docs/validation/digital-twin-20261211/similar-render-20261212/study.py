#!/usr/bin/env python3
"""Static preparation by default; browser execution requires separate review."""
from pathlib import Path
import argparse,datetime,hashlib,json,os,resource,signal,subprocess,sys,time
HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[4]
BASE='2c961aa87c2d418ec2f389012ad0e4af46afdb4f'
PLAN=HERE/'plan.json'
CHILD=HERE/'study.cjs'
FIXTURE=HERE/'fixture.json'
NODE=Path('/workspace/private-dtl/node22-cache/_npx/e5e7bdc4f892e393/node_modules/node/bin/node')
CHROMIUM=Path('/usr/bin/chromium')
PW=Path('/opt/codex/runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright')
WRAPPER=ROOT/'V6_BO/tests/helpers/deny-network-connect.py'
RUN_ID='reviewed-once-47gh'
SOURCES=['V6_BO/public/nova/similar-case-readout.mjs','V6_BO/public/nova/ui.js','V6_BO/tests/helpers/deny-network-connect.py']
def sha(raw):return hashlib.sha256(raw).hexdigest()
def dump_new(p,value):
 with p.open('x',encoding='utf-8') as f:json.dump(value,f,ensure_ascii=False,indent=2);f.write('\n')
 os.chmod(p,0o600)
def identity(p):
 raw=p.read_bytes();return {'path':p.relative_to(ROOT).as_posix(),'bytes':len(raw),'sha256':sha(raw)}
def prepare():
 assert not PLAN.exists(),'O_EXCL: frozen plan already exists'
 assert subprocess.check_output(['git','--no-optional-locks','rev-parse','HEAD'],cwd=ROOT,text=True).strip()==BASE
 source=[]
 for rel in SOURCES:
  p=ROOT/rel;fixed=subprocess.check_output(['git','show',BASE+':'+rel],cwd=ROOT)
  assert fixed==p.read_bytes(),rel
  source.append({**identity(p),'gitBlob':subprocess.check_output(['git','rev-parse',BASE+':'+rel],cwd=ROOT,text=True).strip()})
  if rel.endswith(('similar-case-readout.mjs','ui.js')):
   with (HERE/('original-'+p.name+'.txt')).open('xb') as f:f.write(fixed)
 runtime={'node':str(NODE),'chromium':str(CHROMIUM),'playwrightEntry':str(PW/'index.js'),
  'versionsObservedBeforePreparation':{'node':'v22.23.5','chromium':'156.0.8078.79','playwright':'1.62.1'},
  'availabilityMeaning':'paths/package resolution and version-only commands observed; browser has not been launched',
  'scope':'installed runtime metadata; not a complete binary/module dependency hash closure',
  'installedPackageJsonSha256':sha((PW/'package.json').read_bytes())}
 assert NODE.is_file() and CHROMIUM.is_file() and (PW/'index.js').is_file()
 plan={'schemaVersion':1,'phase':'static-preparation-only-awaiting-independent-review','originalConditions':['47.g','47.h'],
  'sourceBase':BASE,'createdAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),
  'fixtureClassification':'manually-constructed-display-only-not-original-engine-result-not-market-data',
  'sources':source,'tools':[identity(CHILD),identity(Path(__file__))],'fixture':identity(FIXTURE),'runtime':runtime,
  'existingImplementation':'similarCaseReadout(value,scope,ctx) imports the original h/ui module, both disk sources unchanged',
  'minimalHarnessChoice':'existing installed Playwright+Chromium; original helpers require a full application/auth/server copy, unnecessary here; use a disposable local file test document and original modules, no server/workbench',
  'browserTransport':'fresh headless single-process/no-zygote Chromium with pipe transport, new browser context/profile, file-only original module loading; allow-file-access-from-files within disposable profile; no login/session reuse',
  'network':'original deny-network-connect.py performs kernel ENETUNREACH negative control before exec; inherited by Node/Chromium subtree; all non-whitelisted page requests also rejected',
  'controls':[
   {'id':'mixed-failure-and-unknown','input':'matched2/mature1/unavailable1, artificial -3.25 close change plus available=false/outcome=null',
    'expected':'actual original renderer visible text, DOM and screenshot show negative price change, unknown, counts, dimensions and original non-probability/net-return/source limits'},
   {'id':'abort-same-render','input':'abort original mixed renderer after its local buttons were exercised',
    'expected':'same original node hidden and cleared; retained button cannot call local spies after abort'},
   {'id':'zero-matches','input':'matched0/mature0/unavailable0 and no neighbour',
    'expected':'original visible zero-match message does not infer no similar stocks in whole market; capture DOM/text/screenshot'},
   {'id':'viewer-denial','input':'same mixed fixture, canEdit=false/role=view',
    'expected':'original needs-edit-permission message, zero articles, no new local callbacks'}],
  'fixturePreservation':'deepFreeze in browser; JSON before/after equal; source/fixture disk bytes before/after; no mutable raw market archive',
  'localCallbacks':'findStock/selectStock/onResearch are local display spies only; ctx.api rejects, no API/notification/order authority',
  'resources':{'wallSeconds':30,'perProcessCpuSeconds':8,'oneInheritedCpu':True,'nodeOldSpaceMiB':256,'coreBytes':0,
   'browserRendererProcessLimit':1,'browserSingleProcess':True,'viewport':{'width':1100,'height':950},
   'limitsMeaning':'CPU rlimit is per process, affinity/30-second outer timeout bound the subtree; Node heap is not total Chromium RSS; no production SLA or device visual acceptance'},
  'runId':RUN_ID,'groups':1,'browserLaunches':1,'automaticRetries':0,'businessExecutionsBeforeReview':0,
  'authorization':'separate prior root+independent reviewer receipt must bind plan, both tools and fixture SHA before --run; unique private directory rejects a second run',
  'outputs':['full stdout/stderr','real visible text and DOM','two real headless screenshots','original/after source and fixture hashes','local callbacks/requests/errors','exit/timeout/Linux wait4 receipt'],
  'sourceScopeLimit':'two explicitly loaded original UI files plus kernel wrapper; no whole-repository closure claim',
  'scopeLimits':['not an engine history or market calculation','not a real failed strategy/market case','no new small-sample or product text is invented',
   'negative close change is not trade/total return','does not certify G17 source/runId/firstKnown identity','not new UI/visual design or full device acceptance'],
  'canTrade':False,'canNotify':False,'formalUiModified':False,'cssModified':False,'formalStrategyModified':False,'newFees':0}
 dump_new(PLAN,plan)
 print(json.dumps({'preparedOnly':True,'businessExecutions':0,'planSha256':sha(PLAN.read_bytes()),'sourceFiles':len(source),'controls':len(plan['controls'])}))
def checked_plan():
 plan=json.loads(PLAN.read_bytes())
 for r in plan['sources']:
  p=ROOT/r['path'];actual=identity(p);assert all(actual[k]==r[k] for k in actual),r['path']
 for r in plan['tools']+[plan['fixture']]:assert identity(ROOT/r['path'])==r,r['path']
 for name in ['similar-case-readout.mjs','ui.js']:
  assert (HERE/('original-'+name+'.txt')).read_bytes()==(ROOT/'V6_BO/public/nova'/name).read_bytes()
 assert sha((PW/'package.json').read_bytes())==plan['runtime']['installedPackageJsonSha256']
 return plan
def limits():
 resource.setrlimit(resource.RLIMIT_CPU,(8,8));resource.setrlimit(resource.RLIMIT_CORE,(0,0))
 os.sched_setaffinity(0,{min(os.sched_getaffinity(0))});os.nice(10)
def run(review):
 plan=checked_plan();approval=json.loads(review.read_bytes())
 assert approval['approvedByRoot'] is True and approval['approvedByIndependentReviewer'] is True
 for key,expected in [('planSha256',sha(PLAN.read_bytes())),('childSha256',sha(CHILD.read_bytes())),
  ('launcherSha256',sha(Path(__file__).read_bytes())),('fixtureSha256',sha(FIXTURE.read_bytes()))]:assert approval[key]==expected,key
 private=Path('/workspace/private-dtl')/('similar-render-'+RUN_ID+'-20261212');private.mkdir(mode=0o700)
 os.chmod(private,0o700);(private/'tmp').mkdir(mode=0o700)
 for name,p in [('plan.json',PLAN),('review.json',review),('fixture.json',FIXTURE)]:
  with (private/name).open('xb') as f:f.write(p.read_bytes())
  os.chmod(private/name,0o600)
 before=[identity(ROOT/r['path']) for r in plan['sources']]
 env={'PATH':'/usr/bin:/bin','TMPDIR':str(private/'tmp'),'LANG':'C.UTF-8','TZ':'UTC','DTL47GH_CHILD_AUTHORIZED':'review-receipt-verified'}
 cmd=[sys.executable,str(WRAPPER),str(NODE),'--max-old-space-size=256',str(CHILD),'--reviewed-child',str(private)]
 start=datetime.datetime.now(datetime.timezone.utc).isoformat();began=time.monotonic();timeout=False
 outfd=os.open(private/'stdout.raw',os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
 errfd=os.open(private/'stderr.raw',os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
 with os.fdopen(outfd,'wb') as out,os.fdopen(errfd,'wb') as err:
  proc=subprocess.Popen(cmd,cwd=ROOT,env=env,stdout=out,stderr=err,start_new_session=True,preexec_fn=limits)
  while True:
   pid,status,usage=os.wait4(proc.pid,os.WNOHANG)
   if pid:proc.returncode=os.waitstatus_to_exitcode(status);break
   if time.monotonic()-began>=30:
    timeout=True;os.killpg(proc.pid,signal.SIGKILL);_,status,usage=os.wait4(proc.pid,0);proc.returncode=os.waitstatus_to_exitcode(status);break
   time.sleep(.01)
  try:os.killpg(proc.pid,signal.SIGKILL)
  except ProcessLookupError:pass
 after=[identity(ROOT/r['path']) for r in plan['sources']];members=[]
 for p in sorted(private.iterdir()):
  if p.is_file():raw=p.read_bytes();members.append({'name':p.name,'bytes':len(raw),'sha256':sha(raw)})
 receipt={'schemaVersion':1,'runId':RUN_ID,'sourceBase':BASE,'actualGitHead':subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip(),
  'startedAt':start,'command':cmd,'exitCode':proc.returncode,'timedOut':timeout,'wholeChildSeconds':time.monotonic()-began,
  'postExitWait4':{'maxRssKiB':usage.ru_maxrss,'userSeconds':usage.ru_utime,'systemSeconds':usage.ru_stime},
  'rusageScope':'Linux wait4 completed child/descendant accounting, not simultaneous summed browser RSS or algorithm/host peak',
  'sourceBefore':before,'sourceAfter':after,'sourceUnchanged':before==after,'members':members,
  'groupsAttempted':1,'automaticRetries':0,'marketCalculations':0,'strategyEvaluations':0,'formalSourceModified':False,'newFees':0}
 dump_new(private/'receipt.json',receipt)
 print(json.dumps({'privateDirectory':str(private),'receiptSha256':sha((private/'receipt.json').read_bytes()),'exitCode':proc.returncode,'timedOut':timeout,'sourceUnchanged':before==after}))
 return proc.returncode or (0 if before==after else 1)
if __name__=='__main__':
 parser=argparse.ArgumentParser();group=parser.add_mutually_exclusive_group();group.add_argument('--prepare',action='store_true');group.add_argument('--static-check',action='store_true');group.add_argument('--run',action='store_true');parser.add_argument('--review-approval',type=Path);args=parser.parse_args()
 if args.run:
  assert args.review_approval is not None,'separate prior root and independent review receipt required';sys.exit(run(args.review_approval))
 elif args.static_check:checked_plan();print(json.dumps({'staticIdentityOnly':True,'browserLaunches':0,'businessExecutions':0}))
 else:prepare()
