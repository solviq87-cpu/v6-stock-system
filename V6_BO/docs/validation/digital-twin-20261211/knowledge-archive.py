#!/usr/bin/env python3
"""原DTL55：一次真实封存analysis的隔离知识编辑控制；--check只读。"""
from pathlib import Path
import argparse
import datetime
import gzip
import hashlib
import json
import os
import resource
import signal
import subprocess
import sys
import time

HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[3]
BASE='04dbd481561cb0ea68fd33f5f521d1aeeed95f98'
CHILD=HERE/'knowledge-archive-child.cjs'
WRAPPER=ROOT/'V6_BO/tests/helpers/deny-network-connect.py'
SOURCE='docs/validation/fayo-intelligence-quality-20261130/live-intake/archive/000001.json.gz'
STEPS=['import-exact-original-bytes','register-original-unknown','same-request-idempotency','index-current-retains-unknown','decision-cutoff-and-current-scope','second-process-persistence','natural-expiry-current-and-historical','withdraw-retains-archive']
SOURCE_DIRS=['V6_BO/src','V6_BO/strategies','V6_BO/analysis.js','V6_BO/myrules.js','V6_BO/bazi.js']


def sha(b): return hashlib.sha256(b).hexdigest()
def git(*args): return subprocess.check_output(['git',*args],cwd=ROOT,timeout=20)
def ident(p):
 b=p.read_bytes();return {'path':p.relative_to(ROOT).as_posix(),'bytes':len(b),'sha256':sha(b)}
def store(p,d):
 with p.open('x',encoding='utf8') as f:json.dump(d,f,ensure_ascii=False,indent=2);f.write('\n')
def blob(b):return hashlib.sha1(b'blob '+str(len(b)).encode()+b'\0'+b).hexdigest()
def sources():
 out=[]
 for line in git('ls-tree','-rz',BASE,'--',*SOURCE_DIRS).split(b'\0'):
  if not line:continue
  meta,p=line.split(b'\t',1);mode,kind,oid=meta.decode().split();p=p.decode()
  if kind!='blob' or Path(p).suffix not in ['.js','.cjs','.mjs','.json']:continue
  b=(ROOT/p).read_bytes();assert blob(b)==oid,p
  out.append({'path':p,'gitBlob':oid,'bytes':len(b),'sha256':sha(b)})
 return sorted(out,key=lambda x:x['path'])
def limits():
 resource.setrlimit(resource.RLIMIT_CPU,(5,5));resource.setrlimit(resource.RLIMIT_CORE,(0,0))
def paths(run):return [HERE/f'knowledge-archive-{run}-{x}.json' for x in ['plan','result','run-receipt']]


def render(plan,r):
 a=r.get('actual') or {};steps={x['id']:x for x in a.get('steps',[])};obs=lambda key:steps.get(key,{}).get('actual',{})
 out=['# 原55：真实封存的未知结论能否保留并复用？','',
  '本组沿[原DTL55/共享#168]('+plan['ledger']+')。原知识索引是已有私有workspace的索引，没有新建知识库或训练引擎；仅新增离线控制和派生证据，不改核心、正式策略/UI、账户或生产。','',
  '原来源是2026-11-30单股600000/腾讯未复权的完整analysis事件。220957个原字节直接解压复制到全新0700隔离目录，文件0600；没有重新构造analysis、收件时间或首次可知时间。原四体系均unknown，综合判断insufficient-evidence（证据不足）保持不变；不是成熟forecast或五形态汇总报告。','',
  '## 先查重，再用原合同','',
  '定向核查原knowledge-index/store/storage-review/decision及L34/L35测试和live-intake/replay：旧知识生命周期为合成fixture；Nov30旧真实回放只读workspaceView/16 attempts，没有登记知识。本次未定位同一完整真实档案的知识生命周期实测；这不是对全部间接路径的穷尽声明。QS的成熟效果缺证继续保留，不能以一条可登记记录补齐。','',
  '原saveKnowledge只接受合格analysis或成熟problem。它允许保留未知结论，仍检查原完整性链、版本、来源引用/收件时间、身份、时点及后续修订；beforeCommit只授予本新私有工作区的实验编辑，不是生产授权。任何拒绝/意外错误保留原输出并停止依赖后续，不补字段绕门禁。','',
  '编辑validUntil预先固定为本组真实登记时刻+3000ms；**仅为本合成知识编辑期限，不能作为行情时效规则或生产默认值。** 不修改系统、父进程、child Date或Date.now；最多等约3秒自然到期。','',
  '|实际控制|状态|','|---|---|']
 labels=['原字节导入并由原store验证链','原未知结论登记','同请求幂等、无新增重复事件','当前知识索引保留未知/证据不足','原历史截点拒晚登记及当前证券/来源/复权范围','另一个Node进程重新读取持久记录','自然到期后失效、登记时历史仍保留','撤回保留事件和登记时历史']
 for id,label in zip(STEPS,labels):out.append('|'+label+'|'+steps.get(id,{}).get('state','未执行（前置依赖失败则不继续）')+'|')
 out+=['','实际组状态：`'+a.get('state','无可解析业务结果')+'`。真实外层退出码 `'+str(r['exitCode'])+'`，wholechild '+str(round(r['elapsedSecondsWholeChild'],6))+'秒，退出后wait4 maxRSS '+str(r['postExitRusage']['maxRssKiB'])+' KiB。不是整个主机上限；该值是本wrapper/Node及其已等待后代的退出后rusage，非各进程同时内存之和。','']
 if a.get('error'):out+=['原错误：`'+json.dumps(a['error'],ensure_ascii=False)+'`。未执行步骤不得计为成功。','']
 s=obs('decision-cutoff-and-current-scope');expiry=obs('natural-expiry-current-and-historical');w=obs('withdraw-retains-archive')
 if s:
  out+=['原Nov30决策截点可用知识 '+str(s['historical']['available'])+' 条，晚登记排除 '+str(s['historical']['excludedAfterDecision'])+' 条；登记后同身份可用 '+str(s['current']['available'])+' 条。异证券/异来源/异复权可用分别为 '+ '/'.join(str(s[k]['available']) for k in ['wrongSymbol','wrongProvider','wrongBasis'])+'。知识在12月实验登记，不能倒填11月历史判断。','']
 if expiry:out+=['自然到期状态 `'+expiry['current']['rows'][0]['status']+'`，当前可用 '+str(expiry['current']['current'])+' 条；原登记时投影仍为 `'+expiry['historicalAtRegistration']['rows'][0]['status']+'`。','']
 if w:out+=['随后撤回状态 `'+w['current']['rows'][0]['status']+'`，当前可用 '+str(w['current']['current'])+' 条；私有事件 '+str(w['eventCount'])+' 条（原analysis + 一次登记 + 一次撤回），没有删除失败或原事件。','']
 out+=['原来源字节保持：`'+str(a.get('originalSourcePreserved','未核实'))+'`。独立重新读取进程只读已保存journal，没有重新计算模型或市场；其原stdout/stderr、真实退出/信号在结果保留。若重读失败不能称持久化通过。','',
  '## 真正证明与未证明','',
  '本组是**真实原封存判断 + 合成编辑生命周期控制**，不是新的真实市场样本或训练。原档案120根历史日线不等于120个独立策略样本；训练次数0、独立成熟效果样本0，canTrain/canTrade/canNotify/autoPromotion均false。原sourceAuthenticityVerified=false不被登记操作变成true。','',
  '若全部控制通过，只证明这一个原档案可由原API持久登记、检索和按范围/时点失效；不证明知识提高收益、策略有效、全部知识种类/失败实验完整、真实学习闭环、当前生产消费、永久免费运行或长期主机可用。四类成熟样本、样本外、环境/策略完整研究及C/QS/D/OPS原责任不因此收口。','',
  '单控制组先经原kernel seccomp禁网和负控制，再exec Node；256MiB old-space/15秒外层/CPU5秒/core0，研究可选文件变量移除。第二个Node重读进程继承禁网和限制；没有行情/模型采集、真实通知/交易、生产操作或新增费用。该内核禁网探针只是本地拒绝负控制，不是市场请求。','',
  '## 原身份、版本与恢复入口','',
  '源码基线 `'+plan['sourceCommit']+'`。预声明源码集合明确包括src、strategies及根analysis.js/myrules.js/bazi.js；运行实际require.cache列出的源码必须落在集合内，前后SHA/Git blob一致。工具执行时未提交，后续Git保存不改变当时源码身份。','',
  '原压缩SHA `'+plan['sourceArchive']['sha256']+'`；原解压字节SHA `'+plan['sourceIdentity']['originalByteSha256']+'`；原event hash `'+plan['sourceIdentity']['eventHash']+'`。seq1/rev1/recordedAt '+str(plan['sourceIdentity']['recordedAt'])+'，未按本次时间重造。','',
  '私有journal保留在运行时新建的0700父目录内；公开只保存其文件身份、计数和哈希，不复制原事件、知识journal或完整结论内容。确切私有位置和恢复元数据留在该私有父目录的recovery.json；本地临时环境保存不等于远端永久备份。原唯一来源仍在原live-intake/archive，不重复公开资料。','',
  '```bash','python V6_BO/docs/validation/digital-twin-20261211/knowledge-archive.py --check '+plan['runId'],
  '# 若原私有目录仍保留，纯哈希核对已保存journal（不执行知识API）：',
  'python V6_BO/docs/validation/digital-twin-20261211/knowledge-archive.py --check '+plan['runId']+' --private-parent /实际私有父目录','```','',
  '`--check`只核原字节/哈希、固定Git源码、stdout解析一致性、派生断言与中文渲染，不重跑JS、知识编辑、等待、市场或网络。新执行只能显式新run-id且源码仍为原基线；O_EXCL拒绝覆盖旧结果，失败不自动重试。','']
 return '\n'.join(out)


def run(run_id,private_parent):
 assert git('rev-parse','HEAD').decode().strip()==BASE,'new execution requires fixed original Git source'
 plan_p,result_p,receipt_p=paths(run_id);stdout_p=HERE/f'knowledge-archive-{run_id}.stdout.log';stderr_p=HERE/f'knowledge-archive-{run_id}.stderr.log';doc_p=HERE/f'knowledge-archive-{run_id}.md'
 assert not any(p.exists() for p in [plan_p,result_p,receipt_p,stdout_p,stderr_p,doc_p]),'run-id already used; no overwrite'
 private_parent=private_parent or Path('/workspace/scratch')/('fayo-dtl55-'+run_id+'-private')
 assert private_parent.is_absolute() and 'public' not in [x.lower() for x in private_parent.parts]
 private_parent.mkdir(mode=0o700);assert private_parent.stat().st_mode&0o777==0o700
 private_root=private_parent/'journal'
 source=(ROOT/SOURCE).read_bytes();raw=gzip.decompress(source);e=json.loads(raw)
 assert sha(source)=='5466fe090d9829b892fc4a9078f7d003e50319618133cce2bfdebd0187a243f8'
 assert sha(raw)=='2ce5cfad9814314fd90645e54a722dc262308bfabff2c734720a6702b1e40d67'
 source_files=sources()
 plan={'schemaVersion':1,'runId':run_id,'originalItems':[55],'sourceCommit':BASE,'ledger':'https://github.com/solviq87-cpu/v6-stock-system/issues/168#issuecomment-7618144130','createdAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'sourceArchive':ident(ROOT/SOURCE),'sourceIdentity':{'originalByteSha256':sha(raw),'originalBytes':len(raw),'eventHash':e['hash'],'inputHash':e['inputHash'],'sequence':e['sequence'],'revision':e['revision'],'recordedAt':e['recordedAt'],'asOf':e['data']['asOf']},'sourceFiles':source_files,'sourceScope':'src + strategies + analysis.js/myrules.js/bazi.js; check actual loaded closure is a subset','tools':[ident(x) for x in [Path(__file__),CHILD,WRAPPER]],'controls':STEPS,'limits':{'oldSpaceMiB':256,'outerSeconds':15,'cpuSeconds':5,'coreBytes':0,'editorialTtlMs':3000},'classification':'one-real-archived-analysis-with-synthetic-editorial-lifecycle-not-training-or-effect-sample','clockMutationAllowed':False,'toolsUncommittedAtExecution':True,'privateArchiveRepublished':False,'dedup':{'sameRealArchiveKnowledgeExperimentLocated':False,'scope':'direct archive-reference programs and knowledge-call documentation; bounded source review, not exhaustive indirect call analysis','reuseNoRerun':['research-knowledge-index.test.js','research-knowledge-consumption.test.js','automatic-research-knowledge.test.js','live-intake/replay.cjs'],'sourceGate':'only full supported analysis or mature forecast-problem; reject untouched if original gate refuses'},'failurePolicy':'no automatic retry, preserve original rejection/error and do not execute dependent steps','formalTrainingRuns':0,'matureIndependentEffectSamples':0,'marketComputations':0}
 store(plan_p,plan)
 recovery={'runId':run_id,'journal':str(private_root),'sourceCommit':BASE,'sourceIdentity':plan['sourceIdentity'],'originalArchive':SOURCE,'meaning':'private local recovery metadata; not a backup certificate'}
 with (private_parent/'recovery.json').open('x',encoding='utf8') as f:json.dump(recovery,f,ensure_ascii=False,indent=2);f.write('\n')
 os.chmod(private_parent/'recovery.json',0o600)
 env=dict(os.environ,DTL55_PRIVATE_ROOT=str(private_root),DTL55_RUN_ID=run_id)
 env.pop('V6_OPTIONAL_RESEARCH_FILE',None)
 command=[sys.executable,str(WRAPPER),'node','--max-old-space-size=256',str(CHILD)]
 start=time.monotonic();timed_out=False
 with stdout_p.open('xb') as stdout,stderr_p.open('xb') as stderr:
  proc=subprocess.Popen(command,cwd=ROOT,env=env,stdout=stdout,stderr=stderr,start_new_session=True,preexec_fn=limits)
  while True:
   pid,status,usage=os.wait4(proc.pid,os.WNOHANG)
   if pid:proc.returncode=os.waitstatus_to_exitcode(status);break
   if time.monotonic()-start>=15:
    timed_out=True;os.killpg(proc.pid,signal.SIGKILL);_,status,usage=os.wait4(proc.pid,0);proc.returncode=os.waitstatus_to_exitcode(status);break
   time.sleep(.01)
 actual,parse_error=None,None
 try:actual=json.loads(stdout_p.read_text())
 except (ValueError,UnicodeError) as ex:parse_error=str(ex)
 private_files=[]
 if private_root.exists():
  for p in sorted(private_root.iterdir()):
   if p.is_file():private_files.append({'name':p.name,'bytes':p.stat().st_size,'sha256':sha(p.read_bytes()),'mode':p.stat().st_mode&0o777})
 stable=source_files==sources()
 result={'schemaVersion':1,'runId':run_id,'exitCode':proc.returncode,'signal':-proc.returncode if proc.returncode<0 else None,'timedOut':timed_out,'elapsedSecondsWholeChild':time.monotonic()-start,'postExitRusage':{'maxRssKiB':usage.ru_maxrss,'userSeconds':usage.ru_utime,'systemSeconds':usage.ru_stime},'stdout':ident(stdout_p),'stderr':ident(stderr_p),'actual':actual,'parseError':parse_error,'sourceFilesUnchanged':stable,'sourceArchiveUnchanged':sha((ROOT/SOURCE).read_bytes())==plan['sourceArchive']['sha256'],'privateJournal':{'published':False,'localOnly':True,'rootToken':'<private-parent>/journal','files':private_files,'recoveryMetadataSha256':sha((private_parent/'recovery.json').read_bytes())},'newMarketComputations':0,'formalTrainingRuns':0,'matureIndependentEffectSamples':0,'noAutomaticRetry':True}
 store(result_p,result)
 with doc_p.open('x',encoding='utf8') as f:f.write(render(plan,result))
 receipt={'schemaVersion':1,'sourceCommit':BASE,'runId':run_id,'operation':'one-bounded-original-knowledge-api-control-group','kernelNetworkIsolation':'original seccomp wrapper negative control before Node exec; descendants inherit','resources':'exact wait4 returned rusage after main wrapper/Node exit; not host capacity or aggregate simultaneous RSS','artifacts':[ident(p) for p in [Path(__file__),CHILD,WRAPPER,plan_p,result_p,stdout_p,stderr_p,doc_p]],'privateJournalRepublished':False,'sourceFilesUnchanged':stable,'sourceArchiveUnchanged':result['sourceArchiveUnchanged'],'marketCalls':0,'modelCalls':0,'trainingRuns':0,'matureIndependentEffectSamples':0,'canTrade':False,'canNotify':False}
 store(receipt_p,receipt)
 print(json.dumps({'runId':run_id,'exitCode':proc.returncode,'state':(actual or {}).get('state'),'stepsObserved':sum(x['state']=='observed' for x in (actual or {}).get('steps',[])),'privateParent':str(private_parent),'newMarketComputations':0},ensure_ascii=False))


def check(run_id,private_parent):
 plan_p,result_p,receipt_p=paths(run_id);plan,r,receipt=[json.loads(p.read_text()) for p in [plan_p,result_p,receipt_p]]
 assert plan['sourceCommit']==BASE==receipt['sourceCommit'] and plan['controls']==STEPS
 assert plan['limits']=={'oldSpaceMiB':256,'outerSeconds':15,'cpuSeconds':5,'coreBytes':0,'editorialTtlMs':3000}
 for x in receipt['artifacts']+plan['tools']+[plan['sourceArchive']]:
  b=(ROOT/x['path']).read_bytes();assert len(b)==x['bytes'] and sha(b)==x['sha256'],x['path']
 for x in plan['sourceFiles']:
  b=git('show',BASE+':'+x['path']);assert len(b)==x['bytes'] and sha(b)==x['sha256'] and blob(b)==x['gitBlob'],x['path']
 assert len({x['path'] for x in plan['sourceFiles']})==len(plan['sourceFiles'])
 stdout=json.loads((ROOT/r['stdout']['path']).read_text()) if r['actual'] else None
 assert stdout==r['actual'],'saved parsed business output differs from actual stdout'
 if stdout:
  a=stdout;expected={x['path']:x for x in plan['sourceFiles']}
  for x in a['loadedSources']+(a.get('secondProcess',{}).get('parsed',{}).get('loadedSources',[])):
   assert x['path'] in expected,x['path']
   assert x['sha256']==expected[x['path']]['sha256'] and x['bytes']==expected[x['path']]['bytes']
  assert a['clockChanged'] is False and all(a[k]==0 for k in ['marketCalls','modelCalls','trainingRuns','matureIndependentEffectSamples'])
  ids=[x['id'] for x in a['steps']];assert ids==STEPS[:len(ids)]
  if a['state']=='observed-all-declared-controls':
   assert r['exitCode']==0 and r['timedOut'] is False and r['stderr']['bytes']==0 and len(ids)==8 and all(x['state']=='observed' for x in a['steps'])
   steps={x['id']:x['actual'] for x in a['steps']}
   assert a['editorialDeadline']['validUntil']-a['editorialDeadline']['registeredAt']==3000
   assert a['naturalWait']['changedClock'] is False and a['naturalWait']['endedAt']>=a['editorialDeadline']['validUntil']
   assert a['originalSourcePreserved'] is True and a['sourceBytesAfter']['sha256']==plan['sourceIdentity']['originalByteSha256']
   assert steps['same-request-idempotency']['reused'] is True and steps['same-request-idempotency']['eventCount']==2
   assert steps['index-current-retains-unknown']['rows'][0]['assessment']=='insufficient-evidence'
   assert all(x['verdict']=='unknown' for x in steps['index-current-retains-unknown']['rows'][0]['systems'])
   q=steps['decision-cutoff-and-current-scope'];assert q['historical']['available']==0 and q['historical']['excludedAfterDecision']==1 and q['current']['available']==1
   assert all(q[k]['available']==0 for k in ['wrongSymbol','wrongProvider','wrongBasis'])
   assert a['secondProcess']['exitCode']==0 and a['secondProcess']['parsed']==json.loads(a['secondProcess']['stdout'])
   assert steps['natural-expiry-current-and-historical']['current']['rows'][0]['status']=='expired'
   assert steps['withdraw-retains-archive']['current']['rows'][0]['status']=='withdrawn' and steps['withdraw-retains-archive']['eventCount']==3
 assert (HERE/f'knowledge-archive-{run_id}.md').read_text()==render(plan,r)
 assert r['privateJournal']['published'] is False and receipt['privateJournalRepublished'] is False
 if private_parent:
  assert sha((private_parent/'recovery.json').read_bytes())==r['privateJournal']['recoveryMetadataSha256']
  for x in r['privateJournal']['files']:
   p=private_parent/'journal'/x['name'];b=p.read_bytes();assert sha(b)==x['sha256'] and len(b)==x['bytes'] and p.stat().st_mode&0o777==x['mode']
  assert sha((private_parent/'journal/000001.json').read_bytes())==plan['sourceIdentity']['originalByteSha256']
 print(json.dumps({'verified':True,'runId':run_id,'declaredControlSteps':8,'observedSteps':sum(x['state']=='observed' for x in (stdout or {}).get('steps',[])),'actualState':(stdout or {}).get('state'),'privateByteIdentitiesChecked':bool(private_parent),'sourceBindings':len(plan['sourceFiles']),'newBusinessRunsByThisCheck':0,'newMarketComputationsByThisCheck':0},ensure_ascii=False))


if __name__=='__main__':
 p=argparse.ArgumentParser(description=__doc__);g=p.add_mutually_exclusive_group(required=True);g.add_argument('--run-id');g.add_argument('--check');p.add_argument('--private-parent',type=Path);a=p.parse_args();run_id=a.run_id or a.check
 assert run_id and len(run_id)<=40 and all(c in 'abcdefghijklmnopqrstuvwxyz0123456789-' for c in run_id)
 if a.run_id:run(run_id,a.private_parent)
 else:check(run_id,a.private_parent)
