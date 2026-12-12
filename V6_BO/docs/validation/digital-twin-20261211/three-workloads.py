#!/usr/bin/env python3
"""原66.a/c/d一次人工数据真实算法竞争；check只读原回执。"""
from pathlib import Path
import argparse,datetime,difflib,hashlib,json,os,resource,signal,subprocess,sys,time
HERE=Path(__file__).resolve().parent;ROOT=HERE.parents[3];BASE='80621b1ceee3683159f8a98e9d1514f4997a878b';NODE=Path('/workspace/private-dtl/node22-cache/_npx/e5e7bdc4f892e393/node_modules/node/bin/node');CHILD=HERE/'three-workloads-child.cjs';PATCH=HERE/'three-workloads-preload.cjs';NS=HERE/'three-workloads-netns.py'
def sha(b):return hashlib.sha256(b).hexdigest()
def ident(p):
 b=p.read_bytes();return {'path':str(p.relative_to(ROOT)),'bytes':len(b),'sha256':sha(b)}
def dump(p,d):
 with p.open('x',encoding='utf8')as f:json.dump(d,f,ensure_ascii=False,indent=2);f.write('\n')
def git(*a):return subprocess.check_output(['git',*a],cwd=ROOT,timeout=30)
def sources():
 extra=['V6_BO/tests/helpers/worker-admission-fixture.js','V6_BO/tests/helpers/worker-admission-fixture-preload.cjs','V6_BO/tests/helpers/deny-network-connect.py','V6_BO/tests/full-server-isolated-smoke.js','V6_BO/tests/helpers/research-workspace-fixtures.js'];rows=[]
 for raw in git('ls-tree','-rz',BASE,'--','V6_BO').split(b'\0'):
  if not raw:continue
  meta,name=raw.split(b'\t',1);_,kind,oid=meta.decode().split();p=name.decode();rel=p.removeprefix('V6_BO/');cloned=(rel.split('/',1)[0]in['src','scripts','strategies','public']and Path(p).suffix in['.js','.cjs','.mjs','.json','.html','.css'])or('/'not in rel and rel.endswith('.js'))or rel in['package.json','config/research-calendar-2026.json','config/data-source-catalog.json','config/six-photo-sources.json']
  if kind!='blob'or not(cloned or p in extra):continue
  b=(ROOT/p).read_bytes();assert hashlib.sha1(b'blob '+str(len(b)).encode()+b'\0'+b).hexdigest()==oid,p;rows.append({'path':p,'bytes':len(b),'sha256':sha(b),'gitBlob':oid,'clonedByOriginalHelper':cloned})
 return sorted(rows,key=lambda x:x['path'])
def limits():
 resource.setrlimit(resource.RLIMIT_CPU,(15,15));resource.setrlimit(resource.RLIMIT_CORE,(0,0));os.sched_setaffinity(0,{min(os.sched_getaffinity(0))})
def cleanup(private):
 file=private/'children.ndjson';rows=[]
 if not file.exists():return rows
 for line in file.read_text().splitlines():
  x=json.loads(line);pid=x['pid']
  try:
   s=(Path('/proc')/str(pid)/'stat').read_text();parts=s[s.rfind(')')+2:].split()
   if parts[19]!=str(x['startTicks'])or os.getpgid(pid)!=pid:rows.append({'pid':pid,'state':'identity-differed-not-killed'});continue
   os.killpg(pid,signal.SIGKILL);rows.append({'pid':pid,'state':'owned-fixture-killed'})
  except(FileNotFoundError,ProcessLookupError):rows.append({'pid':pid,'state':'already-gone'})
 return rows

def render(plan,r):
 a=r.get('actual')or{};out=['# 原66.a/c/d：行情解析、历史回放与知识积累的有限竞争','','本组只执行一次，不重复旧70、5000扫描、真实行情或消融研究。实际状态：**'+a.get('state','未取得可解析业务结果')+'**，退出`'+str(r['exitCode'])+'`；wait4退出前实测'+str(round(r['elapsedChildSeconds'],6))+'秒（不含退出后hash核对），未把barrier当工作量。','','## 三个原入口及架构映射','','- 行情：原`public-market.parse`＋`parallel-market.validateSnapshot/analyze`处理32次localhost人工Tencent格式wire，真实证券格式、时间与手转股校验。没有执行`createPublicMarket.sync`或修改其redirect门禁，没有供应商直连/实时生产接通；内层provider只为原接口身份，整个包明确synthetic。行情解析位于orchestrator进程，与两worker同单CPU，原begin/end及该进程CPU/RSS分别记录。','- 历史回测：原`replayPaperAccount`一次6只人工股票×96自然日bar，原默认startDay31/费用/风险/scanUniverse完整保留。合成名册只是原声明未认证的成员区间，不冒完整证券主数据/交易所日历/T+1市场认证。真实signals/equity/orders与provenance原样保留，即使订单0也不强改策略条件。注入原research槽，非正式回测caller接线认证。','- 学习/积累：原未修改`research-workspace-fixtures.fixture`生成12个不同证券的人工输入，经原`buildWorkspaceDecision`实算、原`S.appendEvent`保存、`saveKnowledge`登记、`readKnowledgeForDecision`实际按来源/时点/口径消费。使用原CAS和仅该新私有root的beforeCommit，不改Date、不删负面flags、不造成熟forecast/训练；任何原gate拒绝保partial。注入原learning-runtime槽，不把读取或准入0说成学习。','','## 实际控制结果','','|原控制|实际结果|','|---|---|']
 for k,v in a.get('criteria',{}).items():out.append('|'+k+'|'+str(v)+'|')
 out+=['','## 实际输出与资源观察','']
 for w in a.get('workers',[]):
  out+=['- '+w['role']+'：`'+json.dumps(w,ensure_ascii=False)+'`。']
 if a.get('quote'):out+=['','行情已处理'+str(a['quote']['processed'])+'次/尝试'+str(a['quote']['attempted'])+'次，原始wire逐份私有保存，原analyze单路证据不足状态不升级为来源一致或买入建议；失败：`'+json.dumps(a['quote']['failure'],ensure_ascii=False)+'`。']
 out+=['','重叠：`'+json.dumps(a.get('overlap'),ensure_ascii=False)+'`。真实quote整次处理完全位于两个原算法区间内才计共同观察；不能由仅同时存在进程或worker标签代替。启动barrier只调起点，CPU及算法结果均取release后。','','第三个public-factor准入探测在两worker就绪/占槽时进行，作用是确认原两槽预算边界，不冒第三类算法也不当CPU负载。每次quote后另读原预算及算法开始/结束状态，记录真实执行期两槽竞争和最终释放。原预算/默认规则/权限均未改。','','服务与orchestrator的RSS采样分开，服务512MiB采样停止阈值不是硬限额/生产峰值。线程CPU ticks与process CPU分别保留，orchestrator CPU包含transport/IPC/采样，不等纯parser成本；没有空载对照，不量化CPU净延迟因果或所有生产SLA。','','## 安全、真实性与保存','','只允许明确人工数据和硬编码localhost传输。fresh user+netns仅lo up/无外网路由并做真实ENETUNREACH负控，原server保seccomp出站禁令。当前f55数据/源、真实账户、Feishu、供应商、正式权重/权限/策略一字不动，外API0、训练0、真实市场/学习效果样本0、新费用0。原helper/core/test未改，只在新0700副本preload加角色映射。','','完整stdout/stderr、输入、真实paper报告、知识journal与原错误/stack私有保存；公开仅计数、状态、时间和hash。原source fixture的provider字段不代表真实供应商认证；人工自然日不代正式交易日历。原准入/算法失败/零值/未知与未执行分开，不为通过补字段、调负载或自动重试。私有档案仅本地，远端/跨机/长期保存另验。','','只读接续：`python3 V6_BO/docs/validation/digital-twin-20261211/three-workloads.py --check baseline`；仅核hash/保存trace，禁止默认再跑业务。原`--run baseline`不可覆盖既有run-id。','']
 if a.get('error'):out+=['错误分类：`'+json.dumps(a['error'],ensure_ascii=False)+'`；具体原错误私有保留。']
 return '\n'.join(out)

def run(name):
 assert name=='baseline'and git('rev-parse','HEAD').decode().strip()==BASE
 files={x:HERE/f'three-workloads-{name}-{x}.json'for x in ['plan','result','run-receipt']};out=HERE/f'three-workloads-{name}.stdout.log';err=HERE/f'three-workloads-{name}.stderr.log';doc=HERE/'THREE_WORKLOADS_BASELINE.md';diff=HERE/f'three-workloads-{name}-preload.diff'
 assert not any(p.exists()for p in[*files.values(),out,err,doc,diff]),'run-id exists; no overwrite/retry'
 private=Path('/workspace/private-dtl/three-workloads-baseline-20261212');private.mkdir(mode=0o700);(private/'tmp').mkdir(mode=0o700);before=sources();dump(private/'source-code-before.json',before);os.chmod(private/'source-code-before.json',0o600)
 tools=[Path(__file__),CHILD,PATCH,NS,HERE/'three-workloads-preflight.json'];plan={'schemaVersion':1,'originalConditions':['66.a','66.c','66.d'],'sourceCommit':BASE,'createdAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'runId':name,'sourceFiles':before,'tools':[ident(x)for x in tools],'node':{'bytes':NODE.stat().st_size,'sha256':sha(NODE.read_bytes()),'source':'existingNode22cache-no-install'},'workload':{'quoteCycles':32,'quoteLocalDelayMs':25,'quoteFunctions':['public-market.parse','parallel-market.validateSnapshot','parallel-market.analyze'],'backtestStocks':6,'backtestNaturalDayBars':96,'backtestSettings':'original defaults unchanged','backtestFunction':'replayPaperAccount','knowledgeInputs':12,'knowledgeFunctions':['buildWorkspaceDecision','appendEvent','saveKnowledge','readKnowledgeForDecision'],'knowledgeValidityMs':60000,'source':'explicit-artificial-only','noNegativeFlagsRemoved':True},'architecture':{'quoteProcess':'orchestrator no admission slot','backtestSlot':'research original256MiB','learningSlot':'learning-runtime original192MiB','privateExperimentalMappingNotFormalCallerWiring':True,'barrier':'start coordination only, excluded from work timing','thirdAdmissionProbe':'public-factor while both admitted; not CPU load'},'limits':{'childSeconds':30,'cpuSecondsPerProcess':15,'orchestratorOldSpaceMiB':256,'coreBytes':0,'singleCpu':True,'serviceRssStopMiB':512,'rssSampleMs':10,'hardRssCap':False},'network':'new user+net namespace onlylo/no routes; original service seccomp still denies outgoing; no suppliers/models/Feishu','failurePolicy':'once only; any rejection/non-overlap/timeout kept; no automatic retry or tuning','old70Or5000OrRealDailyOrAblationRuns':0,'realTrainingSamples':0,'productionChanged':False,'newFees':0};dump(files['plan'],plan)
 dump(private/'recovery.json',{'sourceCommit':BASE,'privateParent':str(private),'runId':name,'localOnly':True});os.chmod(private/'recovery.json',0o600)
 env={'PATH':str(NODE.parent)+':/usr/bin:/bin','HOME':str(private),'LANG':'C.UTF-8','TZ':'UTC','TMPDIR':str(private/'tmp'),'DTL_THREE_PRIVATE':str(private)};cmd=['/usr/bin/unshare','--user','--map-root-user','--net','/usr/bin/python3',str(NS),str(private),str(NODE),'--max-old-space-size=256',str(CHILD)]
 start=time.monotonic();timeout=False
 with out.open('xb')as stdout,err.open('xb')as stderr:
  process=subprocess.Popen(cmd,cwd=ROOT,env=env,stdout=stdout,stderr=stderr,start_new_session=True,preexec_fn=limits)
  while True:
   pid,status,usage=os.wait4(process.pid,os.WNOHANG)
   if pid:process.returncode=os.waitstatus_to_exitcode(status);break
   if time.monotonic()-start>=30:
    timeout=True;cleanup(private);os.killpg(process.pid,signal.SIGKILL);_,status,usage=os.wait4(process.pid,0);process.returncode=os.waitstatus_to_exitcode(status);break
   time.sleep(.01)
 elapsed=time.monotonic()-start;post_start=time.monotonic();cleaned=cleanup(private);actual=None;parse_error=None
 try:actual=json.loads(out.read_text())
 except(ValueError,UnicodeError)as e:parse_error=str(e)
 stable=before==sources();members=[{'name':str(x.relative_to(private)),'bytes':x.stat().st_size,'sha256':sha(x.read_bytes()),'mode':x.stat().st_mode&0o777}for x in sorted(private.rglob('*'))if x.is_file()]
 if(private/'preload.original.cjs').exists()and(private/'preload.injected.cjs').exists():
  with diff.open('x')as f:f.write(''.join(difflib.unified_diff((private/'preload.original.cjs').read_text().splitlines(keepends=True),(private/'preload.injected.cjs').read_text().splitlines(keepends=True),fromfile='original-preload.cjs',tofile='private-three-workloads-preload.cjs')))
 r={'schemaVersion':1,'classification':'explicit-synthetic-original-quote-backtest-knowledge-resource-study','exitCode':process.returncode,'timeout':timeout,'elapsedChildSeconds':elapsed,'postExitEvidenceSeconds':time.monotonic()-post_start,'postExitRusage':{'maxRssKiB':usage.ru_maxrss,'userSeconds':usage.ru_utime,'systemSeconds':usage.ru_stime},'actual':actual,'parseError':parse_error,'sourceFilesUnchanged':stable,'stdout':ident(out),'stderr':ident(err),'privateArchive':{'localOnly':True,'files':members},'cleanup':cleaned,'newBusinessRetries':0,'trainingRuns':0,'productionOperations':0,'realMessages':0,'realTrades':0,'newFees':0};dump(files['result'],r)
 with doc.open('x')as f:f.write(render(plan,r))
 artifacts=[ident(x)for x in[files['plan'],files['result'],out,err,doc,*tools]+([diff]if diff.exists()else[])];dump(files['run-receipt'],{'sourceCommit':BASE,'runId':name,'actualState':(actual or{}).get('state','no-parsed-business-result'),'exitCode':process.returncode,'artifacts':artifacts,'noBusinessRetry':True,'privateMembers':len(members),'canTrain':False,'canTrade':False,'canNotify':False,'productionChanged':False})
 print(json.dumps({'exitCode':process.returncode,'elapsedChildSeconds':elapsed,'state':(actual or{}).get('state'),'criteria':(actual or{}).get('criteria'),'overlap':(actual or{}).get('overlap'),'sourceFilesUnchanged':stable,'private':str(private)},ensure_ascii=False));return process.returncode

def check(name):
 p=json.loads((HERE/f'three-workloads-{name}-plan.json').read_text());r=json.loads((HERE/f'three-workloads-{name}-result.json').read_text());receipt=json.loads((HERE/f'three-workloads-{name}-run-receipt.json').read_text())
 for x in receipt['artifacts']:
  b=(ROOT/x['path']).read_bytes();assert len(b)==x['bytes']and sha(b)==x['sha256'],x['path']
 assert r['newBusinessRetries']==0 and r['sourceFilesUnchanged'];a=r.get('actual')or{}
 if a.get('criteria'):
  back=next(x for x in a['workers']if x['role']=='backtest');learn=next(x for x in a['workers']if x['role']=='learning');records=a['quote']['records'];both=sum(int(q['startNs'])>=int(back['startNs'])and int(q['endNs'])<=int(back['endNs'])and int(q['startNs'])>=int(learn['startNs'])and int(q['endNs'])<=int(learn['endNs'])for q in records if back.get('startNs')and learn.get('startNs'))
  assert both==a['overlap']['actualQuotesWithinBothWorkerAlgorithms'];assert(a['state']=='passed-limited-three-actual-workloads')==all(x is True for x in a['criteria'].values())
 assert(HERE/'THREE_WORKLOADS_BASELINE.md').read_text()==render(p,r)
 print(json.dumps({'savedHashesMatched':True,'statePreserved':receipt['actualState'],'newAlgorithmsOrServicesRun':0},ensure_ascii=False))
if __name__=='__main__':
 parser=argparse.ArgumentParser(description=__doc__);g=parser.add_mutually_exclusive_group(required=True);g.add_argument('--run');g.add_argument('--check');args=parser.parse_args();sys.exit(run(args.run)if args.run else check(args.check))
