#!/usr/bin/env python3
"""原24/65/66/70：唯一CPU/disk/risk实际同场组；--check只读不再运行服务。"""
from pathlib import Path
import argparse,datetime,difflib,gzip,hashlib,json,os,resource,shutil,signal,subprocess,sys,time
HERE=Path(__file__).resolve().parent;ROOT=HERE.parents[3];BASE='16df4ce334526788b43aaf95c09ec3e85d5c9f19';CHILD=HERE/'compound-worker-child-fixed.cjs';PATCH=HERE/'compound-worker-preload.cjs'
HELPER='V6_BO/tests/helpers/worker-admission-fixture.js';PRELOAD='V6_BO/tests/helpers/worker-admission-fixture-preload.cjs';WRAPPER='V6_BO/tests/helpers/deny-network-connect.py';SMOKE='V6_BO/tests/full-server-isolated-smoke.js'
def sha(b):return hashlib.sha256(b).hexdigest()
def git(*args):return subprocess.check_output(['git',*args],cwd=ROOT,timeout=20)
def ident(p):
 b=p.read_bytes();return {'path':str(p.relative_to(ROOT)),'sha256':sha(b),'bytes':len(b)}
def dump(p,d):
 with p.open('x',encoding='utf8') as f:json.dump(d,f,ensure_ascii=False,indent=2);f.write('\n')
def target(run,kind):return HERE/f'compound-worker-{run}-{kind}.json'
def source_files():
 extra={HELPER,PRELOAD,WRAPPER,SMOKE,'V6_BO/config/research-calendar-2026.json','V6_BO/config/data-source-catalog.json','V6_BO/config/six-photo-sources.json','V6_BO/package.json'};out=[]
 for row in git('ls-tree','-rz',BASE,'--','V6_BO').split(b'\0'):
  if not row:continue
  meta,rawpath=row.split(b'\t',1);mode,kind,oid=meta.decode().split();p=rawpath.decode();rel=p.removeprefix('V6_BO/');cloned=(rel.split('/',1)[0] in ['src','scripts','strategies','public'] and Path(p).suffix in ['.js','.cjs','.mjs','.json','.html','.css']) or ('/' not in rel and rel.endswith('.js')) or rel in ['package.json','config/research-calendar-2026.json','config/data-source-catalog.json','config/six-photo-sources.json']
  if kind!='blob' or not(cloned or p in extra):continue
  b=(ROOT/p).read_bytes();blob=hashlib.sha1(b'blob '+str(len(b)).encode()+b'\0'+b).hexdigest();assert blob==oid,p
  out.append({'path':p,'sha256':sha(b),'bytes':len(b),'gitBlob':oid,'clonedByOriginalHelper':cloned})
 return sorted(out,key=lambda x:x['path'])
def limits():
 resource.setrlimit(resource.RLIMIT_CPU,(30,30));resource.setrlimit(resource.RLIMIT_CORE,(0,0))
def cleanup_owned_servers(private):
 cleaned=[];file=private/'children.ndjson'
 if not file.exists():return cleaned
 for line in file.read_text().splitlines():
  d=json.loads(line);pid=int(d['pid'])
  try:
   stat=(Path('/proc')/str(pid)/'stat').read_text();parts=stat[stat.rfind(')')+2:].split()
   if parts[19]!=str(d['startTicks']) or os.getpgid(pid)!=pid:cleaned.append({'pid':pid,'state':'identity-differed-not-killed'});continue
   os.killpg(pid,signal.SIGKILL);cleaned.append({'pid':pid,'state':'owned-isolated-service-killed'})
  except ProcessLookupError:cleaned.append({'pid':pid,'state':'already-gone'})
  except FileNotFoundError:cleaned.append({'pid':pid,'state':'already-gone'})
 return cleaned

def render(p,r):
 a=r.get('actual') or {};out=['# 原24/65/66/70：真实CPU、写盘失败与风险读取的有限组合','','**实际状态：'+a.get('state','未得到可解析业务结果')+'。** 本组只执行一次，不重跑B31原benchmark；不改原helper/core/test磁盘字节。只在原私有完整服务副本复制的preload加6处可核字节编辑：真实CPU开始/结束与消息区分、私有disk调度、仅指定disk worker临时文件fd的fsync EIO。','','人工输入为原factorPayload(100)、1个真实public-factor worker重复128次原analyzePublicFactors；单股40根合成缓存仅用于写盘保护。不是行情、正式策略命中、真实账户或交易样本。原fixed双后台槽/独立risk槽和原worker old-generation192/384/128MiB不改；不使用held/no-op伪造CPU工作。','','## 本组实际观测','', '|字段|实际值|','|---|---|']
 for k,v in [('主子进程退出',r['exitCode']),('whole child秒',round(r['elapsedSecondsWholeChild'],6)),('退出后wait4 maxRSS KiB',r['postExitRusage']['maxRssKiB']),('私有服务spawn',a.get('serverSpawns')),('准备缓存任务',a.get('preparationDiskJobs')),('同场磁盘尝试',a.get('concurrentDiskAttempts')),('实际CPU组',a.get('factorWorkGroups')),('风险HTTP请求',a.get('riskHttpRequests')),('采样RSS超过512MiB',a.get('rss',{}).get('triggered'))]:out.append('|'+k+'|'+str(v)+'|')
 if a.get('error'):out+=['','发生前置/原执行错误，公开分类：`'+json.dumps(a['error'],ensure_ascii=False)+'`；原错误正文/stack仅在私有归档。未执行的后续条件不得签收。']
 if a.get('criteria'):
  out+=['','|原控制条件|实际布尔|','|---|---|'];out+=['|'+k+'|'+str(v)+'|' for k,v in a['criteria'].items()]
 if a.get('overlap'):out+=['','重叠结果：`'+json.dumps(a['overlap'],ensure_ascii=False)+'`。CPU/磁盘/HTTP统一使用本机process.hrtime.bigint，不改clock；严格组合要求实际EIO瞬间同时落在CPU计算和风险request区间。未重叠保持partial，不能加长负载或重跑凑结果。']
 if a.get('work'):
  out+=['','实际因子计算完成任务'+str(a['work']['completedJobs'])+'个，原有效结果重复计数'+str(a['work']['results'][0]['available'] if a['work']['results'] else None)+'；这些是合成CPU工作量，不是128个独立市场/策略效果样本。']
 if a.get('disk'):
  d=a['disk'];out+=['','原磁盘批次返回ok='+str(d['originalOk'])+'，实际saved='+str(d['savedCount'])+'、skipped='+str(d['skippedCount'])+'。原API允许批次中逐项跳过，不能把ok:true称这次缓存写入成功；EIO是仅该fd的人工注入，不是生产磁盘根因，也不认证原主动报警已完成。']
 if a.get('risk'):out+=['','风险HTTP实际派生响应：`'+json.dumps(a['risk'],ensure_ascii=False)+'`；原完整HTTP正文私有留存，未公开token、账户正文或权限资料。']
 out+=['','## 安全、资源与保存边界','','整体55秒外层、每进程CPU30秒/core0；原服务单CPU亲和，原worker资源声明保留。512MiB为10ms采样停止阈值，不是硬RSS上限、主机峰值或生产性能SLA；wait4是整个orchestrator及其已等待子树资源，不是每条worker单独峰值。','','原server先经原kernel deny-network-connect负控制再exec，所有server workers继承外连拒绝；orchestrator只使用原helper硬编码的127.0.0.1/IPC通信，环境清除继承凭据。正常初始化可能尝试外连并被内核拒绝，不能声称从未尝试syscall；本组没有供应商采集成功、真实通知/账户操作、生产或新增费用。','','限定copy代理只替换原helper正在复制到全新0700 fixture的preload；限定spawn代理保持原命令/环境/业务参数，仅附加完整stdout/stderr原字节捕获。helper自身last16KiB诊断不是本证据来源；完整原日志、代码前后原字节diff、生成guard、缓存原字节、HTTP全文/错误与源码manifest保留在0700私有归档。公开只派生计数、时点、哈希和标明的错误分类，未公开私密正文。','','原fixture.cleanup的SIGKILL只用于结束本隔离服务，不冒人为崩溃研究或真实SIGABRT/OOM原因。若timeout/资源停止，外层仅按本组记录的PID启动tick/进程组身份清理本隔离服务，不接触其他进程。','','本组即使limited通过，也只证明这个CPU+单次磁盘EIO+一次riskHTTP组合。没有极端全市场、网络限流、资金缺失、队列洪峰、cache过期、全部后台崩溃同轮；原24全部8故障、原65/66各业务和原70全系统不签。没有测试生产吞吐、用户收件或长期无人值守。','','## 只读复核与接续','','```bash','python V6_BO/docs/validation/digital-twin-20261211/compound-worker-fixed.py --check '+p['runId'],'# 私有原档仍保留时额外核完整日志/缓存/注入字节：','python V6_BO/docs/validation/digital-twin-20261211/compound-worker-fixed.py --check '+p['runId']+' --private-parent /原私有目录','```','','check仅核保存hash/Git、原stdout解析、布尔/时间区间及私有字节，不执行Node、服务、故障或新HTTP。原精确私有路径记录在本次交接和受限recovery.json；公开路径用token，不承诺Cloud过期仍存在。此批仅本地Git，远端保存/完整门禁另核。原C/A/D/QS/OPS责任和唯一#168保持。','']
 return '\n'.join(out)

def run(run,private):
 assert git('rev-parse','HEAD').decode().strip()==BASE,'execution must use fixed source checkout'
 paths=[target(run,x) for x in ['plan','result','run-receipt']];out=HERE/f'compound-worker-{run}.stdout.log';err=HERE/f'compound-worker-{run}.stderr.log';doc=HERE/f'compound-worker-{run}.md';diff=HERE/f'compound-worker-{run}-preload.diff'
 assert not any(p.exists() for p in paths+[out,err,doc,diff]),'run-id already exists; no overwrite/retry'
 private=private or Path('/workspace/scratch')/('fayo-dtl-compound-'+run+'-private');assert private.is_absolute() and 'public' not in [x.lower() for x in private.parts]
 private.mkdir(mode=0o700);(private/'tmp').mkdir(mode=0o700);sources=source_files()
 with (private/'source-code-before.json').open('x',encoding='utf8') as f:json.dump(sources,f,ensure_ascii=False,indent=2);f.write('\n')
 os.chmod(private/'source-code-before.json',0o600)
 plan={'schemaVersion':1,'runId':run,'originalItems':[24,65,66,70],'sourceCommit':BASE,'ledger':'https://github.com/solviq87-cpu/v6-stock-system/issues/168#issuecomment-7620138379','createdAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'sourceFiles':sources,'boundTools':[ident(p) for p in [Path(__file__),CHILD,PATCH,ROOT/HELPER,ROOT/PRELOAD,ROOT/SMOKE,ROOT/WRAPPER]],'toolRevision':'explicit-cjs-resolution-v2','revisionManifest':ident(HERE/'compound-worker-tool-revision.json'),'preflight':'syntax-only generated scripts and explicit module resolution before group; no service/business workload','workload':{'factorStocks':100,'factorSessions':26,'factorJobs':1,'repetitions':128,'diskCodes':['600000'],'diskBars':40,'preparationDiskSaves':1,'concurrentDiskAttempts':1,'riskHttpRequests':1,'riskEndpoint':'/api/research/risk-center?advanced=1','adaptiveBudget':False,'singleCpu':True},'faultScope':'only private disk worker/action save/flag and exact .600000.<pid>.<hex16>.tmp regular fd under private dtl-compound-cache; synthetic fsync EIO, no directory/other fd/global failure','resources':{'wholeSeconds':55,'cpuSecondsEach':30,'coreBytes':0,'orchestratorOldSpaceMiB':256,'serverWorkerOriginalOldGenerationMiB':{'public-factor':192,'research-workspace':384,'advanced-account-risk':128},'originalBackgroundMaxWorkers':2,'originalBackgroundDeclaredMiB':768,'riskMaxWorkers':1,'riskDeclaredMiB':128,'serverRssSampleIntervalMs':10,'serverRssStopThresholdMiB':512,'rssGuardIsHardLimit':False},'strictOverlapCriterion':'EIO instant inside both actual CPU begin/end and actual risk HTTP request/response, all hrtime BigInt from same Linux instance; otherwise partial not signed','copyProxy':'original helper bytes executed in VM; only copying exact original preload to fresh fixture is substituted; no helper/core/test file mutation','spawnProxy':'same original kernel wrapper/taskset/private server command; tap complete raw stdout/stderr into private files, not helper16KiB tail','network':'server and all workers kernel connect/send* denied after original negative control; orchestrator original helper loopback/IPC only; no inherited credentials','failurePolicy':'one group only, no retry/padding/extension; timeout/non-overlap/unexpected EIO preserved; dependent stages stop on precondition failure','sourceDataProtection':'original helper source-private inventory before/after; no real private account/config reads; fresh synthetic accounts only','explicitlyNotCovered':['all-eight-extreme-market-composite','all-real-business-resource-competition','notification-flood','real-venue-sla','production-fault-cause'],'marketAcquisitions':0,'realMessages':0,'realTrades':0,'productionOperations':0,'newFees':0};dump(paths[0],plan)
 dump(private/'recovery.json',{'runId':run,'sourceCommit':BASE,'privateParent':str(private),'meaning':'local private archive only; not an external backup or long-term retention guarantee'})
 os.chmod(private/'recovery.json',0o600)
 node=shutil.which('node');assert node
 env={'PATH':'/usr/bin:/bin','LANG':'C.UTF-8','TZ':'UTC','TMPDIR':str(private/'tmp'),'DTL_COMPOUND_PRIVATE':str(private)}
 start=time.monotonic();timed_out=False
 with out.open('xb') as stdout,err.open('xb') as stderr:
  process=subprocess.Popen([node,'--max-old-space-size=256',str(CHILD)],cwd=ROOT,env=env,stdout=stdout,stderr=stderr,start_new_session=True,preexec_fn=limits)
  while True:
   pid,status,usage=os.wait4(process.pid,os.WNOHANG)
   if pid:process.returncode=os.waitstatus_to_exitcode(status);break
   if time.monotonic()-start>=55:
    timed_out=True;cleanup_owned_servers(private);os.killpg(process.pid,signal.SIGKILL);_,status,usage=os.wait4(process.pid,0);process.returncode=os.waitstatus_to_exitcode(status);break
   time.sleep(.01)
 wall_seconds=time.monotonic()-start
 cleanup=cleanup_owned_servers(private);actual,error=None,None
 try:actual=json.loads(out.read_text())
 except (ValueError,UnicodeError) as e:error=str(e)
 after=source_files();stable=sources==after
 private_files=[]
 for p in sorted(private.rglob('*')):
  if p.is_file():private_files.append({'name':str(p.relative_to(private)),'bytes':p.stat().st_size,'sha256':sha(p.read_bytes()),'mode':p.stat().st_mode&0o777})
 if (private/'preload.original.cjs').exists() and (private/'preload.injected.cjs').exists():
  before=(private/'preload.original.cjs').read_text().splitlines(keepends=True);injected=(private/'preload.injected.cjs').read_text().splitlines(keepends=True)
  with diff.open('x',encoding='utf8') as f:f.write(''.join(difflib.unified_diff(before,injected,fromfile='original-worker-admission-fixture-preload.cjs',tofile='private-DTL-preload.cjs')))
 result={'schemaVersion':1,'runId':run,'exitCode':process.returncode,'signal':-process.returncode if process.returncode<0 else None,'timedOut':timed_out,'elapsedSecondsWholeChild':wall_seconds,'postExitRusage':{'maxRssKiB':usage.ru_maxrss,'userSeconds':usage.ru_utime,'systemSeconds':usage.ru_stime},'stdout':ident(out),'stderr':ident(err),'actual':actual,'parseError':error,'sourceFilesUnchanged':stable,'ownedServiceCleanup':cleanup,'privateArchive':{'localOnly':True,'published':False,'rootToken':'<private-parent>','files':private_files},'newBusinessGroupRetries':0,'oldB31BenchmarkCalls':0,'marketAcquisitions':0,'realTrades':0,'realMessages':0,'productionOperations':0,'newFees':0};dump(paths[1],result)
 with doc.open('x',encoding='utf8') as f:f.write(render(plan,result))
 artifacts=[ident(p) for p in [*paths[:2],out,err,doc,Path(__file__),CHILD,PATCH,ROOT/HELPER,ROOT/PRELOAD,ROOT/SMOKE,ROOT/WRAPPER]]
 if diff.exists():artifacts.append(ident(diff))
 receipt={'schemaVersion':1,'operation':'single-private-real-CPU-disk-EIO-risk-HTTP-group','sourceCommit':BASE,'runId':run,'artifacts':artifacts,'privateRawLogsRepublished':False,'sourceFilesUnchanged':stable,'newBusinessGroupRetries':0,'oldB31BenchmarkCalls':0,'marketAcquisitions':0,'realTrades':0,'realMessages':0,'productionOperations':0,'newFees':0};dump(paths[2],receipt)
 print(json.dumps({'runId':run,'exitCode':process.returncode,'state':(actual or {}).get('state'),'overlap':(actual or {}).get('overlap'),'sourceFilesUnchanged':stable,'privateParent':str(private),'retries':0},ensure_ascii=False))

def check(run,private):
 plan,r,receipt=[json.loads(target(run,x).read_text()) for x in ['plan','result','run-receipt']]
 for x in receipt['artifacts']:
  b=(ROOT/x['path']).read_bytes();assert sha(b)==x['sha256'] and len(b)==x['bytes'],x['path']
 for x in plan['sourceFiles']:
  b=git('show',BASE+':'+x['path']);assert sha(b)==x['sha256'] and len(b)==x['bytes'];assert git('rev-parse',BASE+':'+x['path']).decode().strip()==x['gitBlob']
 assert (json.loads((ROOT/r['stdout']['path']).read_text()) if r['actual'] else None)==r['actual']
 a=r['actual']
 if a and a.get('overlap'):
  cpu=a['work']['results'][0];fault=[x for x in a['disk']['trace'] if x['event']=='synthetic-target-file-fsync-EIO'];assert len(fault)==1;f=int(fault[0]['atNs']);inside=int(cpu['cpuStartNs'])<=f<=int(cpu['cpuEndNs']) and int(a['risk']['startNs'])<=f<=int(a['risk']['endNs']);assert a['overlap']['strictFaultDuringCpuAndRisk']==inside
 if a and a.get('state')=='passed-limited-same-window-combination':
  assert r['exitCode']==0 and not r['timedOut'] and r['sourceFilesUnchanged'];assert all(a['criteria'].values());assert a['serverSpawns']==1 and a['factorWorkGroups']==1 and a['concurrentDiskAttempts']==1 and a['riskHttpRequests']==1;assert a['originalHelperCleanupAndSourceInventoryPassed'] is True
 assert (HERE/f'compound-worker-{run}.md').read_text()==render(plan,r)
 if private:
  for x in r['privateArchive']['files']:
   p=private/x['name'];b=p.read_bytes();assert len(b)==x['bytes'] and sha(b)==x['sha256']
  if a:
   assert sha((private/'preload.original.cjs').read_bytes())==a['preloadOriginalSha256'];assert sha((private/'preload.injected.cjs').read_bytes())==a['preloadInjectedSha256']
   for log in a.get('fullPrivateLogs',[]):
    if not log.get('notCreated'):assert sha((private/('server.'+log['stream']+'.raw')).read_bytes())==log['sha256']
 print(json.dumps({'verified':True,'runId':run,'actualState':(a or {}).get('state'),'privateBytesChecked':bool(private),'fixedSourceFiles':len(plan['sourceFiles']),'newServiceOrExperimentRuns':0,'notAllCompoundScenariosAccepted':True},ensure_ascii=False))

if __name__=='__main__':
 p=argparse.ArgumentParser(description=__doc__);g=p.add_mutually_exclusive_group(required=True);g.add_argument('--run-id');g.add_argument('--check');p.add_argument('--private-parent',type=Path);a=p.parse_args();name=a.run_id or a.check;assert name and len(name)<=40 and all(c in 'abcdefghijklmnopqrstuvwxyz0123456789-' for c in name)
 if a.run_id:run(name,a.private_parent)
 else:check(name,a.private_parent)
