#!/usr/bin/env python3
"""原63/24单次7轮原消费者链；--check只读Git/hash/已保存状态，不再运行Node。"""
from pathlib import Path
import argparse,datetime,gzip,hashlib,json,os,platform,resource,shutil,signal,subprocess,sys,time
H=Path(__file__).resolve().parent;R=H.parents[3];BASE='1344938b2e37995aa253e7753a52552a081aab59';CHILD=H/'source-fault-cycle.cjs';DENY=R/'V6_BO/tests/helpers/deny-network-connect.py'
def sha(b):return hashlib.sha256(b).hexdigest()
def git(*args):return subprocess.check_output(['git',*args],cwd=R,timeout=20)
def identity(p):
 b=p.read_bytes();return {'path':str(p.relative_to(R)),'sha256':sha(b),'bytes':len(b)}
def write(p,d):
 with p.open('x',encoding='utf8') as f:json.dump(d,f,ensure_ascii=False,indent=2);f.write('\n')
def name(run,suffix):return H/f'source-fault-cycle-{run}-{suffix}.json'
def sources():
 out=[]
 for row in git('ls-tree','-rz',BASE,'--','V6_BO').split(b'\0'):
  if not row:continue
  meta,p=row.split(b'\t',1);mode,kind,oid=meta.decode().split();p=p.decode();rel=p.removeprefix('V6_BO/')
  selected=(rel.split('/',1)[0] in ['src','scripts','strategies','public'] and Path(p).suffix in ['.js','.cjs','.mjs','.json','.html','.css']) or ('/' not in rel and rel.endswith('.js')) or rel in ['package.json','config/research-calendar-2026.json','config/data-source-catalog.json','config/six-photo-sources.json','tests/helpers/deny-network-connect.py','tests/refresh-cache-http-cycle.test.js','tests/fayo-d-failover-recovery-integrity.test.js','tests/fayo-d-history-archive-combination.test.js','tests/market-data-center-e2e.test.js']
  if kind!='blob' or not selected:continue
  b=(R/p).read_bytes();assert hashlib.sha1(b'blob '+str(len(b)).encode()+b'\0'+b).hexdigest()==oid,p
  out.append({'path':p,'gitBlob':oid,'sha256':sha(b),'bytes':len(b)})
 return sorted(out,key=lambda x:x['path'])
def limits():resource.setrlimit(resource.RLIMIT_CPU,(5,5));resource.setrlimit(resource.RLIMIT_CORE,(0,0))
def render(plan,r):
 a=r.get('actual') or {};out=['# 原63/24：主备源故障与恢复的原消费者链','','**本组实际状态：'+a.get('state','未取得可解析业务输出')+'；child exit='+str(r['exitCode'])+'。** 原始失败如有保留，不重试、不扩大范围。','','这是一组固定7轮合成响应的方法验证。原createMarketFailover→createMarketDataCenter→共享governor→readMarketDataAsOf实际消费原始字节/保存档案；没有替换原导入、质量、来源门禁。单股41个自然日期条目为人工构造，不是交易日历认证、腾讯120档案、新市场样本、收益或正式战绩。2个provider明确为dtl-synthetic，原始合成包内也含fixtureDeclaration；Eastmoney/Tencent地址仅用于原治理家族路由，未执行DNS/socket/供应商请求或许可认证，禁止复用入真实档案。','','默认请求超时12000毫秒，默认家族间隔1000毫秒、429冷却60000毫秒及队列门禁保留；retries按计划合法设0。真实超时使用原AbortSignal.timeout，虚拟时间只通过原now接口单调前进，未改OS/ambient Date。每份新缓存仅seed后一次把mtime对齐合成时点，失败与恢复期间不触摸续期。','','|轮|预声明阶段|实际mode|注入transport次数|资格|','|---|---|---|---|---|']
 for p in a.get('phases',[]):
  q=p['response'];out.append('|'+str(p['id'])+'|'+p['name']+'|'+q['mode']+'|'+str(len(p['injectedCalls']))+'|stale='+str(q['stale'])+' / canTrade='+str(q['canTrade'])+'|')
 out+=['','整组耗时'+str(round(r['elapsedSeconds'],6))+'秒；退出后wait4最大RSS '+str(r['rusage']['maxRssKiB'])+'KiB（不是逐时采样峰值或SLA）。真实已记录信号abort '+str(len(a.get('signalEvents',[])))+'次。']
 for c in a.get('calls',[]):
  if c['kind']=='timeout' and c.get('endedNs'):out+=['','第'+str(c['phase'])+'轮 '+c['id']+'原signal='+str(c.get('abortReason'))+'，注入fetch入口至abort实际单调耗时 '+str(round((int(c['endedNs'])-int(c['startedNs']))/1e6,6))+'毫秒；该轮虚拟时钟没有推进。']
 if a.get('firstKnowledgePreserved'):out+=['','恢复后的原firstKnownAt保持最初合成入库时点，新恢复回执有自己的receivedAt；组前decisionAt读取仍不可得。'+json.dumps(a['firstKnowledgePreserved'],ensure_ascii=False)]
 if a.get('error'):out+=['','**失败阶段及分类：** `'+json.dumps(a['error'],ensure_ascii=False)+'`。后续未执行/结果未知不得写成通过；完整原错误正文仅在私有归档。']
 out+=['','## 复用与安全边界','','旧503 HTTP三轮、主429切备、单源格式/来源错误与原档案完整性控制直接继承原e10已通过证据，不把本组seed或每一轮相加成新独立实验数量。41继承包没有这条完整组合。本组只覆盖顺序主备同轮失效，不称两源物理并发。缓存保留和历史研究资格不代表供数恢复认证，更不允许按旧价交易。','','原kernel负控先于Node，所有连接/外传syscall被拒；自定义fetch仅创建内存响应流。HOME/状态目录/TMPDIR都在全新0700私有根内，原完整响应/回执/缓存/日志留600；不读取生产账户/配置，不调用paper、策略、模型、通知或外网。Node256MiB/CPU5/core0/whole55秒，单次执行，无自动retry；有界空闲timer只保持无socket的注入Promise等待真实原超时，不代表实算负载。','','原63的全部供应源/格式类型/备用链/生产恢复，及原24全部极端波动和复合故障不签。合成条目与真实行情、正式样本和原120/600标签完全分开；原C/A/DAT责任不变。仅本地Git，私有Cloud文件不冒远端永久保全。','','## 只读核验','','```bash','python V6_BO/docs/validation/digital-twin-20261211/source-fault-cycle.py --check '+plan['runId'],'# 私有原档存在时另加：--private-root /原私有目录','```','','该命令只校验已保存hash/Git身份、派生状态、注入计数与纳秒区间，不启动Node、服务、供应源或任何市场计算。','']
 return '\n'.join(out)
def run(run,private):
 assert git('rev-parse','HEAD').decode().strip()==BASE
 files=[name(run,k) for k in ['plan','result','run-receipt']];stdout=H/f'source-fault-cycle-{run}.stdout.log';stderr=H/f'source-fault-cycle-{run}.stderr.log';md=H/f'source-fault-cycle-{run}.md'
 assert not any(p.exists() for p in files+[stdout,stderr,md]),'O_EXCL run identity already used'
 private=private or Path('/workspace/scratch')/f'fayo-dtl-source-fault-cycle-{run}-private';assert private.is_absolute();private.mkdir(mode=0o700);(private/'home').mkdir(mode=0o700);(private/'tmp').mkdir(mode=0o700);(private/'singleton-state').mkdir(mode=0o700)
 before=sources();plan={'schemaVersion':1,'originalItems':[63,24],'runId':run,'sourceCommit':BASE,'ledger':'https://github.com/solviq87-cpu/v6-stock-system/issues/168#issuecomment-7621079463','createdAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'classification':'one-seven-pass-synthetic-transport-original-consumer-method-group','groups':1,'phases':['primary-seed','backup-seed-after-primary-503','both-original-12s-timeouts','both-supplier-429','both-cooldowns-block-transport','expired-cooldown-but-both-invalid-bytes','valid-primary-recovery'],'sourceFiles':before,'tools':[identity(p) for p in [Path(__file__),CHILD,DENY]],'fixedParameters':{'sourceCount':2,'syntheticCodes':1,'syntheticNaturalDateBars':41,'defaultTimeoutMs':12000,'defaultGovernorIntervalMs':1000,'default429CooldownMs':60000,'defaultQueueMax':100,'defaultQueueDeadlineMs':30000,'retries':0,'ambientClockAltered':False,'virtualClockOnlyOriginalNowParameter':True,'mtimeAlignmentsMax':2,'mtimeAlignOnlyFreshSeeds':True},'resources':{'wholeSeconds':55,'cpuSeconds':5,'nodeOldSpaceMiB':256,'coreBytes':0},'sourceDeclaration':'dtl-synthetic provider/dataset labels and fixtureDeclaration inside raw package; route URLs classify governor family only, not vendor response/provenance or permission','keptExistingEvidence':'e10 original passed-lines11886/4423/4484/4485/4486/4488/8208/8215/8216; setup not new standalone experiments','preflightOnly':'node --check and explicit module resolution, no consumer/group invocation','preflight':identity(H/'source-fault-cycle-preflight.json'),'failurePolicy':'one group, no automatic retry; preserve every actual completed/failed stage and no post-hoc expected changes','environment':{'python':sys.version,'system':platform.platform()},'newMarketComputations':0,'realProviderRequests':0,'newFees':0};write(files[0],plan)
 write(private/'recovery.json',{'runId':run,'sourceCommit':BASE,'privateRoot':str(private),'localOnly':True,'classification':plan['classification']});os.chmod(private/'recovery.json',0o600)
 env={'PATH':'/usr/bin:/bin','LANG':'C.UTF-8','TZ':'UTC','HOME':str(private/'home'),'TMPDIR':str(private/'tmp'),'V6_MARKET_REQUEST_STATE_DIR':str(private/'singleton-state'),'DTL_SOURCE_CYCLE_PRIVATE':str(private)}
 t=time.monotonic();timeout=False
 with stdout.open('xb') as o,stderr.open('xb') as e:
  p=subprocess.Popen(['/usr/bin/python3',str(DENY),shutil.which('node'),'--max-old-space-size=256',str(CHILD)],cwd=R,env=env,stdout=o,stderr=e,start_new_session=True,preexec_fn=limits)
  while True:
   pid,status,usage=os.wait4(p.pid,os.WNOHANG)
   if pid:p.returncode=os.waitstatus_to_exitcode(status);break
   if time.monotonic()-t>=55:
    timeout=True;os.killpg(p.pid,signal.SIGKILL);_,status,usage=os.wait4(p.pid,0);p.returncode=os.waitstatus_to_exitcode(status);break
   time.sleep(.01)
 elapsed=time.monotonic()-t;actual=None;error=None
 try:actual=json.loads(stdout.read_text())
 except (ValueError,UnicodeError) as exc:error=str(exc)
 with (private/'orchestrator.stdout.raw').open('xb') as f:f.write(stdout.read_bytes())
 with (private/'orchestrator.stderr.raw').open('xb') as f:f.write(stderr.read_bytes())
 os.chmod(private/'orchestrator.stdout.raw',0o600);os.chmod(private/'orchestrator.stderr.raw',0o600)
 after=sources();privateFiles=[]
 for f in sorted(private.rglob('*')):
  if f.is_file():privateFiles.append({'name':str(f.relative_to(private)),'sha256':sha(f.read_bytes()),'bytes':f.stat().st_size,'mode':f.stat().st_mode&0o777})
 r={'schemaVersion':1,'runId':run,'classification':plan['classification'],'sourceCommit':BASE,'exitCode':p.returncode,'timedOut':timeout,'elapsedSeconds':elapsed,'rusage':{'maxRssKiB':usage.ru_maxrss,'userSeconds':usage.ru_utime,'systemSeconds':usage.ru_stime},'sourceBytesUnchanged':before==after,'actual':actual,'parseError':error,'privateArchive':{'rootToken':'<private-root>','localOnly':True,'files':privateFiles},'businessGroupsAttempted':1,'automaticRetries':0,'newMarketComputations':0,'realProviderRequests':0,'newFees':0};write(files[1],r)
 with md.open('x',encoding='utf8') as f:f.write(render(plan,r))
 receipt={'operation':'original-source-fault-cycle-one-group','sourceCommit':BASE,'runId':run,'artifacts':[identity(f) for f in [*files[:2],stdout,stderr,md,Path(__file__),CHILD,DENY,H/'source-fault-cycle-preflight.json']],'businessGroupsAttempted':1,'automaticRetries':0,'newBusinessGroupsDuringVerification':0};write(files[2],receipt)
 print(json.dumps({'runId':run,'exitCode':p.returncode,'timedOut':timeout,'actualState':(actual or {}).get('state'),'actualCompletedPhases':len((actual or {}).get('phases',[])),'privateRoot':str(private),'sourceBytesUnchanged':r['sourceBytesUnchanged']},ensure_ascii=False));return p.returncode

def check(run,private):
 plan,r,receipt=[json.loads(name(run,k).read_text()) for k in ['plan','result','run-receipt']]
 for f in receipt['artifacts']:
  b=(R/f['path']).read_bytes();assert len(b)==f['bytes'] and sha(b)==f['sha256'],f['path']
 byPath={f['path']:f for f in plan['sourceFiles']}
 for f in plan['sourceFiles']:
  b=git('show',BASE+':'+f['path']);assert sha(b)==f['sha256'] and len(b)==f['bytes'];assert git('rev-parse',BASE+':'+f['path']).decode().strip()==f['gitBlob']
 a=r['actual'];assert (json.loads((H/f'source-fault-cycle-{run}.stdout.log').read_text()) if a else None)==a
 if a:
  for f in a.get('moduleSources',[]):assert byPath[f['path']]['sha256']==f['sha256'] and byPath[f['path']]['bytes']==f['bytes']
  if a['state']=='passed-limited-original-source-failure-cycle':
   assert r['exitCode']==0 and not r['timedOut'] and r['sourceBytesUnchanged'];assert len(a['phases'])==7 and len(a['calls'])==10 and len(a['signalEvents'])==2
   expected=['primary','fallback','cached-degraded','cached-degraded','cached-degraded','cached-degraded','primary'];ids=[['main'],['main','backup'],['main','backup'],['main','backup'],[],['main','backup'],['main']]
   for i,p in enumerate(a['phases']):
    q=p['response'];assert p['id']==i and q['mode']==expected[i] and [x['id'] for x in p['injectedCalls']]==ids[i];assert q['canTrade'] is False and q['verifiedLive'] is False
    assert p['virtualAtBefore']==p['virtualAtAfter']
    if 2<=i<=5:assert p['cacheBefore']==p['cacheAfter']
   assert len(a['mtimeAlignments'])==2 and [x['phase'] for x in a['mtimeAlignments']]==[0,1]
   for c in a['phases'][2]['injectedCalls']:assert c['abortObserved'] is True and c['abortReason']=='TimeoutError' and int(c['endedNs'])>=int(c['startedNs'])
   for p in a['phases'][3:5]:assert all(x['status']=='restricted' for x in p['response']['attempts'])
   for s in ['main','backup']:
    assert a['phases'][5]['archives'][s]['events'][-1]['status']=='quarantined'
    assert a['phases'][5]['virtualAtBefore']>=a['phases'][3]['governorAfter'][s]['state']['cooldownUntil']
    assert a['phases'][6]['governorAfter'][s]['state']['active']==a['phases'][6]['governorAfter'][s]['state']['queued']==0
   k=a['firstKnowledgePreserved'];assert k['original']==k['recovered'] and k['recoveryReceipt']>=k['original'] and k['decisionBeforeGroupStatus']=='unavailable-at-decision'
 assert (H/f'source-fault-cycle-{run}.md').read_text()==render(plan,r)
 if private:
  assert private.stat().st_mode&0o777==0o700
  for f in r['privateArchive']['files']:
   p=private/f['name'];b=p.read_bytes();assert sha(b)==f['sha256'] and len(b)==f['bytes']
  d=json.loads((private/'SYNTHETIC_SOURCE_DECLARATION.json').read_text());assert d['realMarketData'] is False and d['realVendorResponse'] is False
  for s in ['main','backup']:
   d=json.loads((private/f'synthetic-{s}.raw').read_text());assert d['fixtureDeclaration']['realMarketData'] is False and d['fixtureDeclaration']['productionReuseAllowed'] is False and d['provider'].startswith('dtl-synthetic-')
 print(json.dumps({'verified':True,'runId':run,'actualState':(a or {}).get('state'),'sourceFiles':len(plan['sourceFiles']),'privateBytesChecked':bool(private),'newNodeOrBusinessRuns':0,'wholeOriginal63Or24Accepted':False},ensure_ascii=False))
if __name__=='__main__':
 p=argparse.ArgumentParser(description=__doc__);g=p.add_mutually_exclusive_group(required=True);g.add_argument('--run-id');g.add_argument('--check');p.add_argument('--private-root',type=Path);a=p.parse_args();n=a.run_id or a.check;assert n and len(n)<=40 and all(c in 'abcdefghijklmnopqrstuvwxyz0123456789-' for c in n)
 if a.run_id:raise SystemExit(run(n,a.private_root))
 check(n,a.private_root)
