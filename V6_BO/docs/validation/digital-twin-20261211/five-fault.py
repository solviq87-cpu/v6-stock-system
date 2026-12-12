#!/usr/bin/env python3
"""DTL原70.a/b一次有限五故障编排；--check只读hash/实际trace，不执行业务。"""
from pathlib import Path
import argparse,datetime,difflib,hashlib,json,os,resource,signal,subprocess,sys,time
HERE=Path(__file__).resolve().parent;ROOT=HERE.parents[3];BASE='ddee8a96d582b187c9d0739389e9cd9e95cbcf5c';NODE=Path('/workspace/private-dtl/node22-cache/_npx/e5e7bdc4f892e393/node_modules/node/bin/node');CHILD=HERE/'five-fault-child.cjs';PATCH=HERE/'five-fault-preload.cjs';NAMESPACE=HERE/'five-fault-netns.py'
def sha(b):return hashlib.sha256(b).hexdigest()
def ident(p):
 b=p.read_bytes();return {'path':str(p.relative_to(ROOT)),'bytes':len(b),'sha256':sha(b)}
def dump(p,d):
 with p.open('x',encoding='utf8') as f:json.dump(d,f,ensure_ascii=False,indent=2);f.write('\n')
def git(*a):return subprocess.check_output(['git',*a],cwd=ROOT,timeout=30)
def sources():
 rows=[]
 for raw in git('ls-tree','-rz',BASE,'--','V6_BO').split(b'\0'):
  if not raw:continue
  meta,name=raw.split(b'\t',1);_,kind,oid=meta.decode().split();p=name.decode();rel=p.removeprefix('V6_BO/');cloned=(rel.split('/',1)[0] in ['src','scripts','strategies','public'] and Path(p).suffix in ['.js','.cjs','.mjs','.json','.html','.css'])or('/'not in rel and rel.endswith('.js'))or rel in ['package.json','config/research-calendar-2026.json','config/data-source-catalog.json','config/six-photo-sources.json']
  if kind!='blob' or not (cloned or p in ['V6_BO/tests/helpers/worker-admission-fixture.js','V6_BO/tests/helpers/worker-admission-fixture-preload.cjs','V6_BO/tests/helpers/deny-network-connect.py','V6_BO/tests/full-server-isolated-smoke.js','V6_BO/docs/validation/digital-twin-20261211/compound-worker-preload.cjs','V6_BO/docs/validation/digital-twin-20261211/scan-pressure.cjs']):continue
  b=(ROOT/p).read_bytes();assert hashlib.sha1(b'blob '+str(len(b)).encode()+b'\0'+b).hexdigest()==oid,p
  rows.append({'path':p,'bytes':len(b),'sha256':sha(b),'gitBlob':oid,'clonedByOriginalHelper':cloned})
 return sorted(rows,key=lambda x:x['path'])
def limits():
 resource.setrlimit(resource.RLIMIT_CPU,(30,30));resource.setrlimit(resource.RLIMIT_CORE,(0,0));os.sched_setaffinity(0,{min(os.sched_getaffinity(0))})
def cleanup(private):
 rows=[];file=private/'children.ndjson'
 if not file.exists():return rows
 for line in file.read_text().splitlines():
  x=json.loads(line);pid=x['pid']
  try:
   s=(Path('/proc')/str(pid)/'stat').read_text();parts=s[s.rfind(')')+2:].split()
   if parts[19]!=str(x['startTicks'])or os.getpgid(pid)!=pid:rows.append({'pid':pid,'state':'identity-differed-not-killed'});continue
   os.killpg(pid,signal.SIGKILL);rows.append({'pid':pid,'state':'owned-fixture-killed'})
  except (FileNotFoundError,ProcessLookupError):rows.append({'pid':pid,'state':'already-gone'})
 return rows

def render(plan,r):
 a=r.get('actual')or{};out=['# 原70：有界五故障同场实验','','本组只有一次实际运行，属于原70.a/b接续，不是新增专项。原策略/权限/阈值/core/helper/test字节不改；原CPU/EIO/risk三窗实验及所有历史失败均独立保留。','','实际状态：**'+a.get('state','未取得可解析业务结果')+'**；退出码`'+str(r['exitCode'])+'`，外层耗时'+str(round(r['elapsedSeconds'],6))+'秒。','', '五类实际路径：600只明确合成股的原scanUniverse；原governor消费localhost真实429并进入原60000ms冷却；原workspace真实disk任务tail后两个只读任务及第三个忙拒；原临时fd的fsync EIO；原feishuq消费localhost400负回执及后续200。扫描输入来自旧stocksFor构造但本次为新300上/300下组合，未重跑旧5000/真实单股/消融。通知内容为明确合成风险演练，无正式策略正选要求。','','|实测条件|结果|','|---|---|']
 for k,v in a.get('criteria',{}).items():out.append('|'+k+'|'+str(v)+'|')
 out+=['','|EIO瞬间与实际状态重叠|结果|','|---|---|']
 for k,v in a.get('overlap',{}).items():out.append('|'+k+'|'+str(v)+'|')
 out+=['','只有五条件真实重叠才记该有限组合通过；未重叠/业务异常/前置错误一律保原失败，不改输入/阈值或扩大重试。网络冷却和通知失败窗口分别指真实负回执后至所记录复核/首次恢复，不冒请求仍在飞行。workspace积压窗口取真实入队至首个排队任务settle，不用仅任务标签当执行。','','原governor只登记node-https/curl两类供应商transport，本组custom loopback HTTP沿run/checkResponse，不借node-https类别伪记；其measure的unobservedDispatches需与独立HTTP trace分开解释。合成localhost429不是Eastmoney/Tencent实际限制或许可认证。','','通知保持原1200ms间隔/maxQ200/retry2/guard25000，真实时钟，无虚拟推进；400为实验接收端明确负回执，后续200只表示本地sink接受，外部收件确认false。网络、queue与服务是实验driver协调的原组件API，不冒正式producer已联通全链。','','所有原始stdout/stderr、合成输入/扫描正文、旧缓存前后、risk HTTP全文、私有preload原字节/diff与原代码清单仅在0700私有档案；公开只派生trace/计数/hash，不公开令牌/账户正文。网络空间只有lo、无外网路由，原服务仍叠加seccomp出站拒绝；未改主机网络。','','资源：外层55秒、每进程CPU30秒/core0、单CPU；orchestrator old-space256MiB，原worker192/384/128MiB和两后台/独立risk槽不改。512MiB为服务10ms采样停止阈值，不是RSS硬限额或生产峰值。原cleanup SIGKILL仅结束本实验副本，不冒生产崩溃。','','没有真实行情、收益、正式交易/通知/生产操作、模型训练、外部取数或新增费用；不凭本组签所有极端场景、所有生产生存或长期运行。','','只读复核：`python3 V6_BO/docs/validation/digital-twin-20261211/five-fault.py --check baseline`；它只核既有hash/退出/trace，不重跑服务或市场。','']
 if a.get('error'):out+=['实际错误分类：`'+json.dumps(a['error'],ensure_ascii=False)+'`；原message/stack私有保留。']
 return '\n'.join(out)

def run(name):
 assert name=='baseline'and git('rev-parse','HEAD').decode().strip()==BASE
 names={k:HERE/('five-fault-'+name+'-'+k+'.json')for k in ['plan','result','run-receipt']};stdout=HERE/('five-fault-'+name+'.stdout.log');stderr=HERE/('five-fault-'+name+'.stderr.log');doc=HERE/('five-fault-'+name+'.md');diff=HERE/('five-fault-'+name+'-preload.diff')
 assert not any(p.exists()for p in [*names.values(),stdout,stderr,doc,diff]),'run-id exists; no automatic retry/overwrite'
 private=Path('/workspace/private-dtl/five-fault-'+name+'-20261212');private.mkdir(mode=0o700);(private/'tmp').mkdir(mode=0o700);before=sources();dump(private/'source-code-before.json',before);os.chmod(private/'source-code-before.json',0o600)
 tools=[Path(__file__),CHILD,PATCH,NAMESPACE,HERE/'compound-worker-preload.cjs',HERE/'scan-pressure.cjs']
 plan={'schemaVersion':1,'originalItems':[70],'originalConditions':['70.a','70.b'],'runId':name,'sourceCommit':BASE,'createdAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'ledger':'https://github.com/solviq87-cpu/v6-stock-system/issues/168','tools':[ident(x)for x in tools],'sourceFiles':before,'node':{'bytes':NODE.stat().st_size,'sha256':sha(NODE.read_bytes()),'pathClass':'existing-private-cache-Node22-not-installed-by-this-study'},'workload':{'scanStocks':600,'up':300,'down':300,'barsEach':61,'source':'simulated','now':'2026-11-04T15:00:00+08:00','diskPreparation':1,'diskFaultAttempts':1,'actualQueuedWorkspaceReads':2,'workspaceOverflowProbe':1,'localhostMarket429Requests':1,'localhostNoticeRequests':3,'realRiskHttp':1,'old5000OrRealDailyOrAblationRuns':0},'sequence':'prepare original cache; start original admitted scan; actual429 governor and400 original queue callback; then concurrent original disk EIO, original workspace tail backlog and one actual riskHTTP; five-fault overlap checked at actual EIO instant, else preserve partial','resources':{'wholeSeconds':55,'cpuSecondsPerProcess':30,'coreBytes':0,'singleCpu':True,'orchestratorOldSpaceMiB':256,'originalWorkerOldGenerationMiB':[192,384,128],'serviceRssSampleMs':10,'serviceRssStopMiB':512,'hardRssCap':False},'network':'fresh user+net namespace only lo up/no IPv4 route/actual reserved-IP ENETUNREACH negative control; original server seccomp still rejects all outgoing; orchestrator only hardcoded127.0.0.1','originalQueueDefaultsUnchanged':{'minGap':1200,'maxQ':200,'retry':2,'guardMs':25000},'originalGovernorDefaultsUnchanged':{'minIntervalMs':1000,'maxActive':1,'maxQueue':100,'maxWaitMs':30000,'cooldown429Ms':60000},'fault':'only original private disk worker regular temporary fd under dtl-compound-cache fsync EIO; no general disk corruption','failurePolicy':'one group; no automatic retry/extension/input selection/threshold change; all actual unknown/failure preserved','canTrade':False,'canNotify':False,'productionChanged':False,'newFees':0};dump(names['plan'],plan)
 dump(private/'recovery.json',{'privateParent':str(private),'sourceCommit':BASE,'runId':name,'localOnly':True});os.chmod(private/'recovery.json',0o600)
 env={'PATH':str(NODE.parent)+':/usr/bin:/bin','HOME':str(private),'LANG':'C.UTF-8','TZ':'UTC','TMPDIR':str(private/'tmp'),'DTL_COMPOUND_PRIVATE':str(private)}
 command=['/usr/bin/unshare','--user','--map-root-user','--net','/usr/bin/python3',str(NAMESPACE),str(private),str(NODE),'--max-old-space-size=256',str(CHILD)]
 start=time.monotonic();timeout=False
 with stdout.open('xb')as out,stderr.open('xb')as err:
  process=subprocess.Popen(command,cwd=ROOT,env=env,stdout=out,stderr=err,start_new_session=True,preexec_fn=limits)
  while True:
   pid,status,usage=os.wait4(process.pid,os.WNOHANG)
   if pid:process.returncode=os.waitstatus_to_exitcode(status);break
   if time.monotonic()-start>=55:
    timeout=True;cleanup(private);os.killpg(process.pid,signal.SIGKILL);_,status,usage=os.wait4(process.pid,0);process.returncode=os.waitstatus_to_exitcode(status);break
   time.sleep(.01)
 cleaned=cleanup(private);actual=None;parse_error=None
 try:actual=json.loads(stdout.read_text())
 except(ValueError,UnicodeError)as e:parse_error=str(e)
 after=sources();private_files=[{'name':str(x.relative_to(private)),'bytes':x.stat().st_size,'sha256':sha(x.read_bytes()),'mode':x.stat().st_mode&0o777}for x in sorted(private.rglob('*'))if x.is_file()]
 if(private/'preload.original.cjs').exists()and(private/'preload.injected.cjs').exists():
  with diff.open('x')as f:f.write(''.join(difflib.unified_diff((private/'preload.original.cjs').read_text().splitlines(keepends=True),(private/'preload.injected.cjs').read_text().splitlines(keepends=True),fromfile='original-preload.cjs',tofile='private-five-fault-preload.cjs')))
 result={'schemaVersion':1,'runId':name,'classification':'synthetic-real-component-five-fault-HTTP-worker-queue-disk-scan-study-not-production','exitCode':process.returncode,'timeout':timeout,'elapsedSeconds':time.monotonic()-start,'postExitRusage':{'maxRssKiB':usage.ru_maxrss,'userSeconds':usage.ru_utime,'systemSeconds':usage.ru_stime},'actual':actual,'parseError':parse_error,'stdout':ident(stdout),'stderr':ident(stderr),'sourceFilesUnchanged':before==after,'privateArchive':{'localOnly':True,'published':False,'files':private_files},'ownedServiceCleanup':cleaned,'businessGroupRetries':0,'realMarketSamples':0,'realTradeOrNotification':0,'productionOperations':0,'newFees':0};dump(names['result'],result)
 with doc.open('x')as f:f.write(render(plan,result))
 artifacts=[ident(x)for x in [names['plan'],names['result'],stdout,stderr,doc,*tools]+([diff]if diff.exists()else[])]
 dump(names['run-receipt'],{'schemaVersion':1,'runId':name,'sourceCommit':BASE,'artifacts':artifacts,'actualState':actual.get('state')if actual else'no-parsed-business-result','exitCode':process.returncode,'businessRetries':0,'privateArchiveCount':len(private_files),'canTrade':False,'canNotify':False,'productionChanged':False,'newFees':0})
 print(json.dumps({'exitCode':process.returncode,'actualState':actual.get('state')if actual else None,'elapsedSeconds':result['elapsedSeconds'],'sourceFilesUnchanged':before==after,'privateArchive':str(private),'criteria':actual.get('criteria')if actual else None,'overlap':actual.get('overlap')if actual else None},ensure_ascii=False));return process.returncode

def check(name):
 plan=json.loads((HERE/('five-fault-'+name+'-plan.json')).read_text());r=json.loads((HERE/('five-fault-'+name+'-result.json')).read_text());receipt=json.loads((HERE/('five-fault-'+name+'-run-receipt.json')).read_text())
 for x in receipt['artifacts']:
  b=(ROOT/x['path']).read_bytes();assert len(b)==x['bytes']and sha(b)==x['sha256'],x['path']
 assert r['businessGroupRetries']==0 and r['sourceFilesUnchanged']and plan['originalConditions']==['70.a','70.b']
 assert receipt['actualState']==((r.get('actual')or{}).get('state')or'no-parsed-business-result')
 a=r.get('actual')or{}
 if a.get('criteria'):
  scan=a['scan'];fault=[x for x in a['disk']['trace']if x['event']=='synthetic-target-file-fsync-EIO'];f=int(fault[0]['atNs'])if len(fault)==1 else None;end=min(int(x['settledNs'])for x in a['backlog']['events']);notice=next((x for x in a['notification']['callbacks']if x['ok']is True),None)
  o={'storageFaultInsideActualExtremeScan':f is not None and int(scan['startNs'])<=f<=int(scan['endNs']),'storageFaultAfterActual429BeforeCooldownProbe':f is not None and int(a['network']['atNs'])<=f<=int(a['cooldownProbe']['atNs']),'storageFaultWhileActualWorkspaceTasksPending':f is not None and int(a['backlog']['enqueuedNs'])<=f<=end,'storageFaultAfterNotificationFailureBeforeFirstRecovery':f is not None and notice is not None and int(a['noticeFailure']['atNs'])<=f<=int(notice['atNs']),'storageFaultInsideRiskHttp':f is not None and int(a['risk']['startNs'])<=f<=int(a['risk']['endNs'])}
  assert o==a['overlap'],(o,a['overlap']);assert(a['state']=='passed-limited-five-fault-overlap')==all(a['criteria'].values())
 assert(HERE/('five-fault-'+name+'.md')).read_text()==render(plan,r)
 print(json.dumps({'hashBindingsMatched':True,'actualStatePreserved':receipt['actualState'],'newNodeOrServiceOrFaultRuns':0,'noProductionCertification':True},ensure_ascii=False))
if __name__=='__main__':
 parser=argparse.ArgumentParser(description=__doc__);g=parser.add_mutually_exclusive_group(required=True);g.add_argument('--run');g.add_argument('--check');args=parser.parse_args();sys.exit(run(args.run)if args.run else check(args.check))
