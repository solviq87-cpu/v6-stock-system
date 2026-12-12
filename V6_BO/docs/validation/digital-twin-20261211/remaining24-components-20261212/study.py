#!/usr/bin/env python3
"""Original24 component study: prepare only until explicit reviewed run receipt."""
from pathlib import Path
import argparse,json,hashlib,os,re,resource,subprocess,signal,time,datetime
H=Path(__file__).resolve().parent;R=H.parents[4];BASE='596b33a71344362908611733ed8634724cfdefce'
NODE=Path('/workspace/private-dtl/node22-cache/_npx/e5e7bdc4f892e393/node_modules/node/bin/node')
NS=H.parent/'five-fault-netns.py';CHILD=H/'child.cjs';PLAN=H/'plan-draft.json'
def sha(b):return hashlib.sha256(b).hexdigest()
def ident(p):b=p.read_bytes();return {'path':p.relative_to(R).as_posix(),'bytes':len(b),'sha256':sha(b)}
def store(p,x):
 with p.open('x') as f:json.dump(x,f,ensure_ascii=False,indent=2);f.write('\n')
def closure():
 entries=['src/core/market-failover.js','src/core/market-data-center.js','src/core/fund-batch-coverage.js','src/core/operational-health-failures.js','src/core/runtime-trace.js','src/strategy/opportunity-observations.js','src/core/radar-rule-execution.js','src/core/radar-publication-coverage.js','src/core/quote-observation-view.js','src/server/opportunity-radar.js','feishuq.js']
 seen=set();todo=[R/'V6_BO'/p for p in entries]
 while todo:
  p=todo.pop().resolve()
  if p in seen:continue
  assert p.is_file() and p.is_relative_to(R);seen.add(p)
  if p.suffix not in ['.js','.cjs','.mjs']:continue
  for name in re.findall(r"require\(['\"]([^'\"]+)['\"]\)",p.read_text()):
   if not name.startswith('.'):continue
   target=(p.parent/name).resolve();choices=[target,Path(str(target)+'.js'),Path(str(target)+'.json'),target/'index.js'];q=next((q for q in choices if q.is_file()),None)
   assert q is not None,('unresolved-literal-require',p,name);todo.append(q)
 # Full server/em disk bytes bound, but only frozen exact snippets are evaluated.
 seen.update([R/'V6_BO/server.js',R/'V6_BO/em.js',NS])
 return [ident(p) for p in sorted(seen)]
def prepare():
 assert not PLAN.exists(),'O_EXCL draft already exists'
 sources=closure();head=subprocess.check_output(['git','-C',str(R),'rev-parse','HEAD'],text=True).strip();assert head==BASE
 for z in sources:
  raw=subprocess.check_output(['git','-C',str(R),'show',BASE+':'+z['path']]);assert sha(raw)==z['sha256'];z['gitBlob']=subprocess.check_output(['git','-C',str(R),'rev-parse',BASE+':'+z['path']],text=True).strip()
 raw=(R/'V6_BO/server.js').read_text();fragments=[]
 for name,start,end,include in [('queue','let _radarEvaluatedQuotes=new Map()','\nfunction observeOpportunityRadar(',False),('alert','  const _healthAlerted = {};','  // —— 补推：每日复盘',False),('tick','  const _pushHealthTick = async () => {','\n  const _pushHealthGuarded',False),('unknown','function sendResultUnknown(','\n}\n',True)]:
  assert raw.count(start)==1;a=raw.index(start);b=raw.index(end,a);part=raw[a:b]+('\n}' if include else '');p=H/(name+'-source.js.txt');p.write_text(part);fragments.append({'name':name,'startAnchor':start,'endAnchor':end,'bytes':len(part.encode()),'sha256':sha(part.encode()),'snapshot':p.name})
 plan={'schemaVersion':1,'status':'frozen-preparation-awaiting-root-next-static-review-no-business-run','originalItems':80,'originalConditions':452,'originalConditionIds':['24.a','24.c','24.d','24.f','24.h','24.j'],'sourceBase':BASE,'sources':sources,'sourceScope':'declared original API literal-relative-require closure plus full raw server/em and existing netns wrapper; dynamic runtime files additionally recorded after actual execution, not full-system certification','tools':[ident(CHILD),ident(Path(__file__))],'serverSnippets':fragments,
 'input':{'classification':'explicit-artificial-no-provider-certification-no-production-reuse','quotes':64,'upQuotes':32,'upPct':7.9,'downQuotes':32,'downPct':-9,'historyBarsPerQuote':80,'reasonForUp7Point9':'retain original 2..8 discovery eligibility for actual evaluator work; not force formal strategy pass','historyRole':'separate retained artificial reference; not the expired importer cache','seedSymbols':1,'seedBars':41,'seedClock':'2026-11-04T10:30:00+08:00','frameClock':'seed+86400001ms','artificialFundRequested':2,'originalNegativeFieldsRemoved':False},
 'resources':{'wholeGroupSeconds':30,'eachProcessCpuSeconds':5,'mainNodeOldSpaceMiB':256,'backgroundNodeOldSpaceMiB':128,'coreBytes':0,'oneAvailableCpu':True,'nice':10,'rssSamplingStopKiB':524288},
 'isolation':{'freshUserNetns':True,'loopbackOnly':True,'noExternalRoutes':True,'kernelNegativeControl':'original five-fault-netns must observe real ENETUNREACH before exec','realProviders':0,'realFeishu':0,'realTrading':0,'productionWrites':0,'newFees':0,'modelApiOrTraining':0,'env':'fresh allowlist, no inherited credentials'},
 'originalDefaultsPreserved':{'maxCacheAgeMs':86400000,'sourceTimeoutMs':12000,'sourceRetries':0,'radarYieldEvery':10,'queueMinGapMs':1200,'queueMax':200,'originalFundsPoolAndRetry':True,'thresholdsOrStrategyParamsChanged':False},
 'transportMap':{'seed':'explicit artificial injected bytes; no response.url invented; original source URL/quality gates unchanged; rejection stops partial','failedConsumer':'real localhost503 Response fields forwarded; original HTTP non200 rejection before redirect check; no vendor body claims','funds':'real localhost empty diff through extracted exact fetchBatchFlowEM/pool; exception original coverage used, never zero-filled','background':'original center.sync fetch waits real /hold socket with original AbortSignal; kill only after actual queue batch and pending>0','alarm':'original health collector/tick/alert -> original queue -> localhost sink, not a hand-written alert array'},
 'dependencyBoundary':{'real':['evaluator.prepare/run','rule checks','opportunityRadar.observe/setWork','marketFailover/center sync+receipt+TTL','funds pool/adapter/coverage','health collector/tick/alert','notification queue'],
 'injectedOnly':['scoped VM artificial Date','read-only static role/session predicates','private maps/roster-null monitor scope','SSE no-op only','unknown news-review metadata','only-local network transports','private artificial task/frame metadata'],
 'notProductionCallerWiring':True},
 'sameWindowRequired':['first real original queue batch completed and actual pending>0','same artificial extreme frame still being processed','real original sync returned unavailable after both failed sources and default TTL expired','original fund exception/coverage missing and dependency audit recorded','actual background process entered original source sync and local /hold accepted, then experiment SIGKILL (not cleanup)','original health alarm reached actual localhost sink while strategy pending>0 after child exit'],
 'failurePolicy':'one reviewed O_EXCL run-id, no automatic retry/held/noop/extra scans or load expansion; failed seed/namespace/natural overlap is retained partial; no gate relaxation','oldExperimentsRepeated':False,'businessRunsExecuted':0,'approval':'requires root+next receipt binding plan/child/launcher and authorizedRunId before --run'}
 store(PLAN,plan);print(json.dumps({'preparedOnly':True,'sources':len(sources),'businessRunsExecuted':0,'planSha256':sha(PLAN.read_bytes())}))
def limits():resource.setrlimit(resource.RLIMIT_CPU,(5,5));resource.setrlimit(resource.RLIMIT_CORE,(0,0));os.sched_setaffinity(0,{min(os.sched_getaffinity(0))});os.nice(10)
def static_check():
 p=json.loads(PLAN.read_text())
 for z in p['sources']+p['tools']:assert sha((R/z['path']).read_bytes())==z['sha256'],z['path']
 for z in p['serverSnippets']:assert sha((H/z['snapshot']).read_bytes())==z['sha256']
 z=p['frozenFixture'];assert sha((H/z['name']).read_bytes())==z['sha256']
 return p
def run(run_id,review_path):
 os.umask(0o077)
 p=static_check();review=json.loads(review_path.read_text());assert review['approvedByRoot'] is True and review['approvedByNext'] is True and review['authorizedRunId']==run_id and review['maximumBusinessGroups']==1
 for k,v in [('planSha256',sha(PLAN.read_bytes())),('childSha256',sha(CHILD.read_bytes())),('launcherSha256',sha(Path(__file__).read_bytes()))]:assert review[k]==v,k
 assert re.fullmatch('[a-z0-9-]{1,40}',run_id);private=Path('/workspace/private-dtl')/('remaining24-'+run_id+'-20261212');private.mkdir(mode=0o700);(private/'tmp').mkdir(mode=0o700)
 for n,raw in [('plan.json',PLAN.read_bytes()),('review.json',review_path.read_bytes())]:
  with (private/n).open('xb') as f:f.write(raw)
 before=[ident(R/z['path']) for z in p['sources']];env={'PATH':str(NODE.parent)+':/usr/bin:/bin','TMPDIR':str(private/'tmp'),'LANG':'C.UTF-8','TZ':'UTC','DTL24_REVIEWED':'verified','DTL24_SOURCE_HEAD':subprocess.check_output(['git','-C',str(R),'rev-parse','HEAD'],text=True).strip()}
 cmd=['/usr/bin/unshare','--user','--map-root-user','--net',sys.executable,str(NS),str(private),str(NODE),'--max-old-space-size=256',str(CHILD),'--group',str(private)]
 t=time.monotonic();timeout=False;rss_stop=False;rss=[]
 with (private/'stdout.raw').open('xb') as out,(private/'stderr.raw').open('xb') as err:
  q=subprocess.Popen(cmd,cwd=R,env=env,stdout=out,stderr=err,start_new_session=True,preexec_fn=limits)
  while True:
   pid,status,usage=os.wait4(q.pid,os.WNOHANG)
   if pid:q.returncode=os.waitstatus_to_exitcode(status);break
   total=0
   for proc in Path('/proc').iterdir():
    if not proc.name.isdigit():continue
    try:
     stat=(proc/'stat').read_text().rsplit(')',1)[1].split()
     if int(stat[2])!=q.pid:continue
     total+=int((proc/'statm').read_text().split()[1])*os.sysconf('SC_PAGE_SIZE')//1024
    except(OSError,ValueError,IndexError):continue
   rss.append({'elapsed':time.monotonic()-t,'sampledProcessGroupRssKiB':total});rss_stop=total>524288
   if time.monotonic()-t>=30 or rss_stop:
    timeout=not rss_stop;os.killpg(q.pid,signal.SIGKILL);_,status,usage=os.wait4(q.pid,0);q.returncode=os.waitstatus_to_exitcode(status);break
   time.sleep(.02)
  # Clean only this new isolated process group, not a source/runtime process.
  try:os.killpg(q.pid,signal.SIGKILL)
  except ProcessLookupError:pass
 after=[ident(R/z['path']) for z in p['sources']];source_unchanged=before==after
 effective_exit=q.returncode if q.returncode else (0 if source_unchanged else 1)
 rejection_reasons=[] if source_unchanged else ['BOUND_SOURCE_CHANGED_DURING_GROUP']
 store(private/'rss-samples.json',rss)
 files=[{'name':f.name,'bytes':f.stat().st_size,'sha256':sha(f.read_bytes())} for f in sorted(private.iterdir()) if f.is_file()]
 store(private/'receipt.json',{'sourceBase':BASE,'command':cmd,'exitCode':q.returncode,'timedOut':timeout,'rssStopTriggered':rss_stop,'wholeSeconds':time.monotonic()-t,'postExitRusage':{'maxRssKiB':usage.ru_maxrss,'user':usage.ru_utime,'system':usage.ru_stime},'sourceBefore':before,'sourceAfter':after,'sourceUnchanged':source_unchanged,'businessExitCode':q.returncode,'effectiveExitCode':effective_exit,'acceptanceRejectedReasons':rejection_reasons,'files':files,'businessGroupAttempts':1,'automaticRetries':0,'uploads':0});print(json.dumps({'privateDir':str(private),'exitCode':q.returncode,'timedOut':timeout,'rssStop':rss_stop,'businessExitCode':q.returncode,'effectiveExitCode':effective_exit,'acceptanceRejectedReasons':rejection_reasons}));return effective_exit
if __name__=='__main__':
 import sys
 a=argparse.ArgumentParser();g=a.add_mutually_exclusive_group(required=True);g.add_argument('--prepare',action='store_true');g.add_argument('--static-check',action='store_true');g.add_argument('--run');a.add_argument('--review-approval',type=Path);z=a.parse_args()
 if z.prepare:prepare()
 elif z.static_check:static_check();print(json.dumps({'staticIdentityOnly':True,'businessRuns':0}))
 else:assert z.review_approval;sys.exit(run(z.run,z.review_approval))
