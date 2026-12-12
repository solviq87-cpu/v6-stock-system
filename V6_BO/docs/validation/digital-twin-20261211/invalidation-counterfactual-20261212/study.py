#!/usr/bin/env python3
"""DTL39.a: static preparation by default; one bounded group only after review."""
from pathlib import Path
import argparse, datetime, hashlib, json, os, re, resource, signal, subprocess, sys, time
HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[4]
BASE='b2e70b6cf60238a38cba906934ea1597dc237860'
REL='V6_BO/src/core/participation-plan-replay.js'
NODE=Path('/workspace/private-dtl/node22-cache/_npx/e5e7bdc4f892e393/node_modules/node/bin/node')
CHILD=HERE/'study.cjs'
WRAPPER=ROOT/'V6_BO/tests/helpers/deny-network-connect.py'
PLAN=HERE/'plan-draft.json'
CONTROLS=[
 ('empty-observations','原/派生完整payload deepEqual，身份由wrapper另列'),
 ('same-day-T1-then-next-open','失效决策与成交分开；同日T+1阻断，下一有效开盘仍原费率'),
 ('limit-down-suspension-and-liquidity-delay','原跌停/停牌/低量连续阻断，后续可执行开盘才模拟退出'),
 ('known-exactly-at-open-waits','knownAt==openAt不能在同一开盘瞬时卖出'),
 ('late-known-no-backfill','invalidAt早、knownAt晚；只在knownAt之后首个open决策，禁止回填'),
 ('unknown','unknown不转明确失效或策略失败'),('generic-fail','一般fail不转明确invalidated'),
 ('other-stock','异股拒绝'),('other-plan','异计划拒绝'),('other-signal','异信号拒绝'),
 ('other-version','异策略版本拒绝'),('future-known','knownAt晚于asOf不可用'),
 ('future-invalid-clock','invalidAt晚于knownAt拒绝'),
 ('existing-risk-not-downgraded','已存在风险pending不被新研究观察覆盖/撤销'),
 ('original-negative-bar-retained','人工simulated标记原样保留时原门禁与派生均拒绝，不清flag'),
 ('entry-limit-up-not-bypassed','原涨停入场门禁保留，观察不凭空造持仓/退出')]
def sha(b): return hashlib.sha256(b).hexdigest()
def store(p,x):
 with p.open('x',encoding='utf-8') as f: json.dump(x,f,ensure_ascii=False,indent=2);f.write('\n')
 os.chmod(p,0o600)
def identity(p):
 b=p.read_bytes();return {'path':p.relative_to(ROOT).as_posix(),'bytes':len(b),'sha256':sha(b)}
def source_closure():
 # Public relative literal require closure; runtime-loaded cache is separately
 # captured by the child. This is not a claim of every possible dynamic branch.
 todo=[ROOT/REL,ROOT/'V6_BO/tests/helpers/participation-plan-fixture.js'];seen=set()
 while todo:
  p=todo.pop().resolve()
  if p in seen:continue
  assert p.is_relative_to(ROOT) and p.is_file();seen.add(p)
  if p.suffix!='.js':continue
  for name in re.findall(r"require\(['\"]([^'\"]+)['\"]\)",p.read_text()):
   if not name.startswith('.'):continue
   target=(p.parent/name).resolve()
   options=[target,target.with_suffix('.js'),target.with_suffix('.json'),target/'index.js']
   found=next((q for q in options if q.is_file()),None)
   assert found is not None,('unresolved-static-relative-require',p,name)
   todo.append(found)
 seen.add(WRAPPER)
 return [identity(p) for p in sorted(seen)]
def derived_bytes():
 text=CHILD.read_text();m=re.search(r'const INSERTION=String.raw`(.*?)`;\n// END_STATIC_INSERTION',text,re.S);assert m
 assert '`' not in m[1] and '${' not in m[1]
 raw=(ROOT/REL).read_text();anchor='    if(entry&&pendingExit){';assert raw.count(anchor)==1
 return raw.encode(),raw.replace(anchor,m[1]).encode()
def prepare():
 assert not PLAN.exists(),'O_EXCL: draft already exists; do not overwrite frozen draft'
 old,new=derived_bytes()
 for name,b in [('original-source.js.txt',old),('candidate-source.js.txt',new)]:
  with (HERE/name).open('xb') as f:f.write(b)
 head=subprocess.check_output(['git','--no-optional-locks','-C',str(ROOT),'rev-parse','HEAD'],text=True).strip()
 assert head==BASE
 p={'schemaVersion':1,'status':'draft-implementation-awaiting-root-and-lab-static-review-no-experiment-executed',
  'originalTaskId':'39.a','originalTaskCount':80,'originalConditionCount':452,
  'ledger':'https://github.com/solviq87-cpu/v6-stock-system/issues/168#issuecomment-7655003740',
  'sourceBase':BASE,'classification':'explicit-artificial-fixture-counterfactual-non-adopted',
  'baseModuleVersion':'fayo-participation-replay/v1',
  'derivedResearchVersion':'dtl39-explicit-invalidation-counterfactual/non-adopted-v1',
  'originalSource':{'path':REL,'bytes':len(old),'sha256':sha(old)},
  'candidateSource':{'path':'candidate-source.js.txt','bytes':len(new),'sha256':sha(new)},
  'staticAnchor':{'exact':'    if(entry&&pendingExit){','requiredOccurrences':1,'operation':'prepend-isolated-observation-to-pendingExit-extension-only'},
  'sources':source_closure(),'tools':[identity(CHILD),identity(Path(__file__))],
  'sourceScopeLimit':'literal-public-relative-require closure plus original kernel wrapper, not a whole-repository runtime certification',
  'resourceBudget':{'wholeChildTimeoutSeconds':30,'cpuSeconds':5,'nodeOldSpaceMiB':256,'coreBytes':0,'singleAllowedCpu':True},
  'runtime':{'node22':str(NODE),'kernelWrapper':str(WRAPPER.relative_to(ROOT)),
    'outboundNegativeControl':'original wrapper actual ENETUNREACH before exec; not executed in this preparation',
    'env':'fresh allowlist PATH HOME TMPDIR LANG TZ DTL39_CHILD_AUTHORIZED; no inherited credentials/research env'},
  'groupCount':1,'plannedControls':len(CONTROLS),'controls':[{'id':i,'expected':t} for i,t in CONTROLS],
  'observationContract':{'identity':['code','planId','termsHash','signalId','signalVersion','strategyId','strategyVersion'],
    'status':'only explicit invalidated; unknown/generic fail not invalidated',
    'source':'explicit artificial identity, synthetic=true/providerCertified=false/production=false',
    'clock':'plan.createdAt<=invalidAt<=knownAt<=asOf; frozenAt<=plan.createdAt; knownAt strictly less than current openAt',
    'lateArrival':'retain invalidAt and knownAt; triggerDecisionAt is the later visible opening, never backfilled',
    'existingPendingExit':'never erased or overwritten by this extension; original later risk priority unchanged'},
  'input':'unchanged original participation-plan fixture including counterEvidence/risks; artificial OHLC/observations; fixed original params/fee/T+1; explicit finite synthetic-open-day answers',
  'fixtureProviderLabels':'existing fixture labels do not certify vendor/history/permissions; synthetic flags never removed to bypass original bars gate',
  'executionPolicy':'requires separate root+lab static review receipt matching plan/tool/candidate SHA; exactly one O_EXCL run-id; no retry; first unexpected exception/assertion stops remaining dependent controls',
  'scopeLimits':['not formal C invalidation API/caller repair','not pre-entry invalidation state machine','not production portfolio/account/order writes',
    'completed-bar liquidity remains original ex-post hypothesis, not executable at-open knowledge',
    'synthetic intraday/natural-day fixture not licensed history, official calendar, live performance or strategy advantage'],
  'production':False,'formalStrategyChanged':False,'businessCallsExecuted':0,'marketCalls':0,'notificationCalls':0,'trainingCalls':0,'newFees':0}
 store(PLAN,p)
 print(json.dumps({'preparedOnly':True,'businessCallsExecuted':0,'planSha256':sha(PLAN.read_bytes()),'controls':len(CONTROLS),'sources':len(p['sources']),'candidateSha256':sha(new)}))
def limits():
 resource.setrlimit(resource.RLIMIT_CPU,(5,5));resource.setrlimit(resource.RLIMIT_CORE,(0,0))
 os.sched_setaffinity(0,{min(os.sched_getaffinity(0))})
def checked_plan():
 p=json.loads(PLAN.read_text());old,new=derived_bytes();assert sha(old)==p['originalSource']['sha256'];assert sha(new)==p['candidateSource']['sha256']
 assert (HERE/'original-source.js.txt').read_bytes()==old and (HERE/'candidate-source.js.txt').read_bytes()==new
 for r in p['sources']+p['tools']:
  f=ROOT/r['path'];assert identity(f)==r,('source-or-tool-changed',r['path'])
 return p
def run(run_id,review):
 assert re.fullmatch('[a-z0-9-]{1,40}',run_id)
 p=checked_plan();r=json.loads(review.read_text())
 assert r['approvedByRoot'] is True and r['approvedByLab'] is True
 for key,expected in [('planSha256',sha(PLAN.read_bytes())),('childSha256',sha(CHILD.read_bytes())),('launcherSha256',sha(Path(__file__).read_bytes())),('candidateSha256',p['candidateSource']['sha256'])]:assert r[key]==expected,key
 private=Path('/workspace/private-dtl')/('invalidation-counterfactual-'+run_id+'-20261212')
 private.mkdir(mode=0o700);os.chmod(private,0o700);(private/'tmp').mkdir(mode=0o700)
 with (private/'plan.json').open('xb') as f:f.write(PLAN.read_bytes())
 with (private/'review.json').open('xb') as f:f.write(review.read_bytes())
 before=[identity(ROOT/z['path']) for z in p['sources']]
 env={'PATH':str(NODE.parent)+':/usr/bin:/bin','HOME':str(private),'TMPDIR':str(private/'tmp'),
      'LANG':'C.UTF-8','TZ':'UTC','DTL39_CHILD_AUTHORIZED':'review-receipt-verified'}
 cmd=[sys.executable,str(WRAPPER),str(NODE),'--max-old-space-size=256',str(CHILD),'--child-only',str(private)]
 started=datetime.datetime.now(datetime.timezone.utc).isoformat();t=time.monotonic();timeout=False
 with (private/'stdout.raw').open('xb') as out,(private/'stderr.raw').open('xb') as err:
  proc=subprocess.Popen(cmd,cwd=ROOT,env=env,stdout=out,stderr=err,start_new_session=True,preexec_fn=limits)
  while True:
   pid,status,usage=os.wait4(proc.pid,os.WNOHANG)
   if pid:proc.returncode=os.waitstatus_to_exitcode(status);break
   if time.monotonic()-t>=30:
    timeout=True;os.killpg(proc.pid,signal.SIGKILL);_,status,usage=os.wait4(proc.pid,0);proc.returncode=os.waitstatus_to_exitcode(status);break
   time.sleep(.01)
 elapsed=time.monotonic()-t;after=[identity(ROOT/z['path']) for z in p['sources']]
 members=[]
 for f in sorted(private.iterdir()):
  if f.is_file():b=f.read_bytes();members.append({'name':f.name,'bytes':len(b),'sha256':sha(b)})
 receipt={'schemaVersion':1,'runId':run_id,'classification':p['classification'],'sourceBase':BASE,
  'actualGitHead':subprocess.check_output(['git','--no-optional-locks','-C',str(ROOT),'rev-parse','HEAD'],text=True).strip(),
  'startedAt':started,'command':cmd,'exitCode':proc.returncode,'timedOut':timeout,'wholeChildSeconds':elapsed,
  'postExitRusage':{'maxRssKiB':usage.ru_maxrss,'userSeconds':usage.ru_utime,'systemSeconds':usage.ru_stime},
  'rusageScope':'wrapper+Node entire exact child after exit, not whole host/algorithm-only peak',
  'sourceUnchanged':before==after,'sourceBefore':before,'sourceAfter':after,'members':members,
  'businessGroupAttempts':1,'automaticRetries':0,'production':False,'formalStrategyChanged':False,'newFees':0}
 store(private/'receipt.json',receipt);print(json.dumps({'privateDir':str(private),'receiptSha256':sha((private/'receipt.json').read_bytes()),'exitCode':proc.returncode,'timedOut':timeout,'sourceUnchanged':before==after}))
 return proc.returncode if proc.returncode else (0 if before==after else 1)
def check(run_id):
 private=Path('/workspace/private-dtl')/('invalidation-counterfactual-'+run_id+'-20261212')
 r=json.loads((private/'receipt.json').read_text())
 for m in r['members']:
  assert Path(m['name']).name==m['name'];b=(private/m['name']).read_bytes();assert len(b)==m['bytes'] and sha(b)==m['sha256']
 result=private/'result.json'
 if result.exists():assert json.loads((private/'stdout.raw').read_text())==json.loads(result.read_text())
 print(json.dumps({'hashCheckPassed':True,'businessCallsExecuted':0,'receiptActualExitCode':r['exitCode'],'timedOut':r['timedOut'],'sourceUnchangedAsRecorded':r['sourceUnchanged']}))
if __name__=='__main__':
 a=argparse.ArgumentParser();g=a.add_mutually_exclusive_group(required=True);g.add_argument('--prepare',action='store_true');g.add_argument('--static-check',action='store_true');g.add_argument('--run');g.add_argument('--check');a.add_argument('--review-approval',type=Path);args=a.parse_args()
 if args.prepare:prepare()
 elif args.static_check:checked_plan();print(json.dumps({'staticIdentityCheckPassed':True,'businessCallsExecuted':0,'experimentExecuted':False}))
 elif args.check:check(args.check)
 else:
  assert args.review_approval is not None,'separate prior root+lab review receipt required';sys.exit(run(args.run,args.review_approval))
