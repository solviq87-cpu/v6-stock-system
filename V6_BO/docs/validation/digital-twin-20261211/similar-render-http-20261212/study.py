#!/usr/bin/env python3
"""Prepare only by default. A new reviewed receipt authorizes one netns HTTP group."""
from pathlib import Path
import argparse,datetime,hashlib,json,os,resource,signal,stat,subprocess,sys,tempfile,time
HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[4]
ORIGINAL=HERE.parent/'similar-render-20261212'
BASE='7517e5e107390b5f96440b87e6c2da0bc923d582'
RUN_ID='reviewed-http-netns-once-47gh'
PLAN=HERE/'plan.json'
CHILD=HERE/'study.cjs'
FIXTURE=ORIGINAL/'fixture.json'
NODE=Path('/workspace/private-dtl/node22-cache/_npx/e5e7bdc4f892e393/node_modules/node/bin/node')
CHROMIUM=Path('/usr/bin/chromium')
PW=Path('/opt/codex/runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright')
NS=HERE.parent/'five-fault-netns.py'
SOURCES=['V6_BO/public/nova/similar-case-readout.mjs','V6_BO/public/nova/ui.js',str(NS.relative_to(ROOT))]
ROUTES=[('/',HERE/'http-document.html','text/html; charset=utf-8'),('/nova/similar-case-readout.mjs',ORIGINAL/'original-similar-case-readout.mjs.txt','text/javascript; charset=utf-8'),('/nova/ui.js',ORIGINAL/'original-ui.js.txt','text/javascript; charset=utf-8')]
def sha(raw):return hashlib.sha256(raw).hexdigest()
def identity(p):
 raw=p.read_bytes();return {'path':p.relative_to(ROOT).as_posix(),'bytes':len(raw),'sha256':sha(raw)}
def dump_new(p,value):
 with p.open('x',encoding='utf-8') as f:json.dump(value,f,ensure_ascii=False,indent=2);f.write('\n')
 os.chmod(p,0o600)
def route_identity():return [{'path':route,'bodyFile':str(p.relative_to(ROOT)),'bytes':p.stat().st_size,'sha256':sha(p.read_bytes()),'contentType':mime} for route,p,mime in ROUTES]
def prepare():
 assert not PLAN.exists(),'O_EXCL: plan already frozen'
 assert subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip()==BASE
 source=[]
 for rel in SOURCES:
  p=ROOT/rel;fixed=subprocess.check_output(['git','show',BASE+':'+rel],cwd=ROOT);assert fixed==p.read_bytes(),rel
  source.append({**identity(p),'gitBlob':subprocess.check_output(['git','rev-parse',BASE+':'+rel],cwd=ROOT,text=True).strip()})
 for name in ['similar-case-readout.mjs','ui.js']:assert (ORIGINAL/('original-'+name+'.txt')).read_bytes()==(ROOT/'V6_BO/public/nova'/name).read_bytes()
 assert sha(FIXTURE.read_bytes())=='44ac85143cb0578bd9aba04482f38a7b294ee6844b7da360fba64961e6a1ab83'
 old=json.loads((ORIGINAL/'plan.json').read_bytes())
 plan={'schemaVersion':1,'phase':'static-prepared-not-authorized-to-run','sourceBase':BASE,'originalConditions':['47.g','47.h'],
  'runId':RUN_ID,'createdAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'sources':source,'tools':[identity(CHILD),identity(Path(__file__))],
  'fixture':identity(FIXTURE),'routes':route_identity(),'preservedOriginalArtifacts':[identity(p) for p in sorted(ORIGINAL.iterdir()) if p.is_file()],
  'priorFailures':[{'runId':'reviewed-once-47gh','reason':'socket-path-too-long-before-browser-context','originalReceiptSha256':'82625d7afe046ac41aef4f85347ffc5f93ad429fa13ba090fdb5a6f6547d2b00'},
   {'runId':'reviewed-short-tmp-once-47gh','reason':'file-navigation-ERR_BLOCKED_BY_ADMINISTRATOR-before-renderer','originalReceiptSha256':'10633e0d8a11cd2d04203feec6559bc19546044a321acac59ae03c9bf4e79fce'}],
  'networkBoundaryChange':{'old':'kernel deny-network-connect blocks all connect including loopback','new':'fresh user+net namespace via unchanged five-fault-netns.py; only lo, no IPv4 routes, actual reserved-address ENETUNREACH control before exec',
   'hostNetworkChanged':False,'namespaceWrapperBytesUnchanged':True,'oldDenyConnectWrapperReused':False,'notClaimedSameNetworkBytes':True,
   'currentHttpPolicyOutcome':'unverified; if rejected keep failure and do not change browser policy/flags or retry'},
  'httpContract':'only three exact GET req.url strings from preloaded memory Map; queries/other method/path/encoding/directory/proxy/API rejected; bind 127.0.0.1 random port inside namespace; browser second exact whitelist; no general filesystem serving',
  'standardRepositoryPrecedent':'V6_BO/scripts/fayo-advanced-safety-browser-check.js:45-75 local http.createServer/listen(0,127.0.0.1)/Playwright page.goto; not a new product app/server/auth/UI',
  'runtime':{**old['runtime'],'availabilityMeaning':'inherited earlier observed runtime versions and current path/package-byte existence only; no new version process or browser launch'},
  'browserTransport':'unchanged original pipe/single-process Chromium flags (including now-unused allow-file-access flag), fresh context/profile; only navigation/module URLs change from file to local HTTP; no managed-policy change',
  'controls':old['controls'],'resources':old['resources'],'fixtureClassification':old['fixtureClassification'],'fixturePreservation':old['fixturePreservation'],
  'localCallbacks':old['localCallbacks'],'scopeLimits':old['scopeLimits'],'groups':1,'browserLaunches':1,'automaticRetries':0,'businessExecutionsBeforeReview':0,
  'authorization':'NEW root+independent approval binds plan/child/launcher/fixture SHA, routeBodySha256 dictionary, namespaceSha256 and sourceSha256 dictionary; old approvals invalid; O_EXCL run directory prevents retry',
  'outputs':old['outputs']+['namespace.json proof before Node exec','exact HTTP accepted/rejected requests and three route-body hashes','short TMP ownership/mode/length and effective nonzero exit on source drift'],
  'canTrade':False,'canNotify':False,'formalUiModified':False,'cssModified':False,'formalStrategyModified':False,'newFees':0}
 assert NODE.is_file() and CHROMIUM.is_file() and (PW/'index.js').is_file()
 dump_new(PLAN,plan);print(json.dumps({'preparedOnly':True,'planSha256':sha(PLAN.read_bytes()),'browserLaunches':0,'namespaceExecutions':0,'rendererCalls':0,'routes':len(plan['routes'])}))
def checked_plan():
 plan=json.loads(PLAN.read_bytes());assert plan['runId']==RUN_ID and plan['sourceBase']==BASE
 for x in plan['sources']+plan['tools']+[plan['fixture']]+plan['preservedOriginalArtifacts']:
  assert identity(ROOT/x['path'])=={k:x[k] for k in ['path','bytes','sha256']},x['path']
 assert route_identity()==plan['routes']
 for name in ['similar-case-readout.mjs','ui.js']:assert (ORIGINAL/('original-'+name+'.txt')).read_bytes()==(ROOT/'V6_BO/public/nova'/name).read_bytes()
 assert sha((PW/'package.json').read_bytes())==plan['runtime']['installedPackageJsonSha256']
 return plan
def limits():
 resource.setrlimit(resource.RLIMIT_CPU,(8,8));resource.setrlimit(resource.RLIMIT_CORE,(0,0));os.sched_setaffinity(0,{min(os.sched_getaffinity(0))});os.nice(10)
def run(review):
 plan=checked_plan();approval=json.loads(review.read_bytes());assert approval['approvedByRoot'] is True and approval['approvedByIndependentReviewer'] is True
 expected={'planSha256':sha(PLAN.read_bytes()),'childSha256':sha(CHILD.read_bytes()),'launcherSha256':sha(Path(__file__).read_bytes()),'fixtureSha256':sha(FIXTURE.read_bytes()),
  'routeBodySha256':{x['path']:x['sha256'] for x in plan['routes']},'namespaceSha256':sha(NS.read_bytes()),'sourceSha256':{x['path']:x['sha256'] for x in plan['sources']}}
 for k,v in expected.items():assert approval[k]==v,k
 private=Path('/workspace/private-dtl')/('similar-render-'+RUN_ID+'-20261212');private.mkdir(mode=0o700);os.chmod(private,0o700)
 short=Path(tempfile.mkdtemp(prefix='f47h-',dir='/tmp'));st=short.lstat();assert stat.S_ISDIR(st.st_mode) and st.st_uid==os.getuid() and st.st_mode&0o777==0o700 and len(os.fsencode(short))<=40
 for name,p in [('plan.json',PLAN),('review.json',review),('fixture.json',FIXTURE)]:
  with (private/name).open('xb') as f:f.write(p.read_bytes())
  os.chmod(private/name,0o600)
 before=[identity(ROOT/x['path']) for x in plan['sources']]
 env={'PATH':'/usr/bin:/bin','TMPDIR':str(short),'LANG':'C.UTF-8','TZ':'UTC','DTL47GH_CHILD_AUTHORIZED':'review-receipt-verified'}
 cmd=['/usr/bin/unshare','--user','--map-root-user','--net','/usr/bin/python3',str(NS),str(private),str(NODE),'--max-old-space-size=256',str(CHILD),'--reviewed-child',str(private)]
 started=datetime.datetime.now(datetime.timezone.utc).isoformat();began=time.monotonic();timeout=False;error=None;usage=None;code=None
 try:
  outfd=os.open(private/'stdout.raw',os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600);errfd=os.open(private/'stderr.raw',os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
  with os.fdopen(outfd,'wb') as out,os.fdopen(errfd,'wb') as err:
   proc=subprocess.Popen(cmd,cwd=ROOT,env=env,stdout=out,stderr=err,start_new_session=True,preexec_fn=limits)
   while True:
    pid,status,usage_now=os.wait4(proc.pid,os.WNOHANG)
    if pid:usage=usage_now;code=os.waitstatus_to_exitcode(status);proc.returncode=code;break
    if time.monotonic()-began>=30:
     timeout=True;os.killpg(proc.pid,signal.SIGKILL);_,status,usage=os.wait4(proc.pid,0);code=os.waitstatus_to_exitcode(status);proc.returncode=code;break
    time.sleep(.01)
   try:os.killpg(proc.pid,signal.SIGKILL)
   except ProcessLookupError:pass
 except Exception as exc:error={'name':type(exc).__name__,'message':str(exc)}
 after=[]
 try:after=[identity(ROOT/x['path']) for x in plan['sources']]
 except Exception as exc:error=error or {'name':type(exc).__name__,'message':str(exc)}
 unchanged=before==after
 try:checked_plan();guards=True
 except Exception as exc:guards=False;error=error or {'name':type(exc).__name__,'message':str(exc)}
 removed=False
 try:short.rmdir();removed=True
 except OSError:pass
 members=[{'name':p.name,'bytes':p.stat().st_size,'sha256':sha(p.read_bytes())} for p in sorted(private.iterdir()) if p.is_file()]
 effective=code if code else (1 if timeout or not unchanged or not guards or error else 0)
 receipt={'schemaVersion':1,'runId':RUN_ID,'sourceBase':BASE,'actualGitHead':subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip(),
  'startedAt':started,'command':cmd,'businessExitCode':code,'effectiveExitCode':effective,'timedOut':timeout,'wholeChildSeconds':time.monotonic()-began,
  'postExitWait4':None if usage is None else {'maxRssKiB':usage.ru_maxrss,'userSeconds':usage.ru_utime,'systemSeconds':usage.ru_stime},
  'rusageScope':'Linux wait4 exited child/descendants accounting; not simultaneous summed RSS/host peak or algorithm time','sourceBefore':before,'sourceAfter':after,'sourceUnchanged':unchanged,'allFinalGuardsPassed':guards,'error':error,
  'shortTmp':{'privatePath':str(short),'mode':oct(st.st_mode&0o777),'ownedByCurrentUid':st.st_uid==os.getuid(),'utf8Bytes':len(os.fsencode(short)),'emptyRootRemoved':removed},
  'members':members,'groupsAttempted':1,'automaticRetries':0,'marketCalculations':0,'strategyEvaluations':0,'formalSourceModified':False,'newFees':0}
 dump_new(private/'receipt.json',receipt);print(json.dumps({'privateDirectory':str(private),'receiptSha256':sha((private/'receipt.json').read_bytes()),'effectiveExitCode':effective,'timedOut':timeout,'sourceUnchanged':unchanged}));return effective
if __name__=='__main__':
 parser=argparse.ArgumentParser();group=parser.add_mutually_exclusive_group();group.add_argument('--prepare',action='store_true');group.add_argument('--static-check',action='store_true');group.add_argument('--run',action='store_true');parser.add_argument('--review-approval',type=Path);args=parser.parse_args()
 if args.run:
  assert args.review_approval is not None,'new separate root and independent approval required';sys.exit(run(args.review_approval))
 elif args.static_check:checked_plan();print(json.dumps({'staticIdentityOnly':True,'browserLaunches':0,'namespaceExecutions':0,'rendererCalls':0}))
 else:prepare()
