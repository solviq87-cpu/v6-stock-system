#!/usr/bin/env python3
"""只读复核原63/24已存7轮；承认旧checker缺配置，不回填运行时证据。"""
from pathlib import Path
import argparse,gzip,hashlib,importlib.util,json,subprocess
H=Path(__file__).resolve().parent;R=H.parents[3]
def sha(b):return hashlib.sha256(b).hexdigest()
def load(n):return json.loads((H/n).read_text())
def identity(p):
 b=p.read_bytes();return {'path':str(p.relative_to(R)),'sha256':sha(b),'bytes':len(b)}
def git(*args):return subprocess.check_output(['git',*args],cwd=R,timeout=20)
def inspect(private):
 plan=load('source-fault-cycle-baseline-plan.json');r=load('source-fault-cycle-baseline-result.json');receipt=load('source-fault-cycle-baseline-run-receipt.json');rev=load('source-fault-cycle-review-revision.json');a=r['actual'];base=plan['sourceCommit']
 assert base=='1344938b2e37995aa253e7753a52552a081aab59'
 assert rev['originalReadOnlyCheckState']=='failed' and rev['missingConfigurationBeforeRunFingerprint'] is False and rev['runtimeConfigurationExportSemanticFingerprintRecorded'] is False
 for f in receipt['artifacts']:
  b=(R/f['path']).read_bytes();assert len(b)==f['bytes'] and sha(b)==f['sha256']
 raw=(H/'source-fault-cycle.py').read_bytes();archive=(H/'source-fault-cycle-v1.py.gz').read_bytes();assert gzip.decompress(archive)==raw and sha(raw)==rev['originalToolSha256'] and sha(archive)==rev['oldToolGzipSha256']
 assert json.loads((H/'source-fault-cycle-baseline.stdout.log').read_text())==a
 byPath={f['path']:f for f in plan['sourceFiles']}
 for f in plan['sourceFiles']:
  b=git('show',base+':'+f['path']);assert sha(b)==f['sha256'] and len(b)==f['bytes'] and git('rev-parse',base+':'+f['path']).decode().strip()==f['gitBlob']
 post=[]
 for f in a['moduleSources']:
  if f['path'] in byPath:assert f['sha256']==byPath[f['path']]['sha256'] and f['bytes']==byPath[f['path']]['bytes']
  else:
   assert f['path']=='V6_BO/config/data-source-registry-2026.json';b=git('show',base+':'+f['path']);assert sha(b)==f['sha256'] and len(b)==f['bytes'];post.append({**f,'gitBlob':git('rev-parse',base+':'+f['path']).decode().strip(),'endOfRunFileBytesMatchFixedGit':True,'preExecutionFingerprint':False,'loadTimeOrExportSemanticsCaptured':False,'duringExecutionBytesIndependentlyCertified':False})
 assert len(post)==1 and len(a['moduleSources'])==71
 assert a['state']=='passed-limited-original-source-failure-cycle' and r['exitCode']==0 and not r['timedOut'] and r['sourceBytesUnchanged']
 assert len(a['phases'])==7 and len(a['calls'])==10 and len(a['signalEvents'])==2
 expected=['primary','fallback','cached-degraded','cached-degraded','cached-degraded','cached-degraded','primary'];ids=[['main'],['main','backup'],['main','backup'],['main','backup'],[],['main','backup'],['main']];ticks=[1739174400000,1739174401000,1739174402000,1739174403000,1739174404000,1739174463000,1739174464000]
 for i,p in enumerate(a['phases']):
  q=p['response'];assert p['id']==i and q['mode']==expected[i] and [c['id'] for c in p['injectedCalls']]==ids[i]
  assert p['virtualAtBefore']==p['virtualAtAfter']==ticks[i]
  assert q['canTrade'] is False and q['verifiedLive'] is False and p['status']['dataNotInStatus'] is True and p['status']['running'] is False
  assert q['stale'] is (2<=i<=5)
  if i>=2:assert p['cacheBefore']==p['cacheAfter']
 assert len(a['mtimeAlignments'])==2 and [x['phase'] for x in a['mtimeAlignments']]==[0,1]
 durations=[]
 for c in a['phases'][2]['injectedCalls']:
  assert c['kind']=='timeout' and c['abortObserved'] is True and c['abortReason']=='TimeoutError' and int(c['endedNs'])>int(c['startedNs']);durations.append({'id':c['id'],'measuredMilliseconds':(int(c['endedNs'])-int(c['startedNs']))/1e6,'originalTimeoutMs':12000,'sourceClockAdvancedDuringTimeout':False})
 assert int(a['phases'][2]['injectedCalls'][1]['startedNs'])>=int(a['phases'][2]['injectedCalls'][0]['endedNs'])
 for s in ['main','backup']:
  g=a['phases'][3]['governorAfter'][s]['state'];assert g['responses429']==1 and g['cooldownLeftMs']==60000 and g['cooldownUntil']==ticks[3]+60000
  assert a['phases'][4]['governorAfter'][s]['measure']['cooldownRejected']==1
  assert all(x['status']=='restricted' for p in a['phases'][3:5] for x in p['response']['attempts'])
  assert a['phases'][5]['archives'][s]['events'][-1]['status']=='quarantined'
  assert a['phases'][5]['archives'][s]['asOf']['archiveHash']==a['phases'][1]['archives'][s]['asOf']['archiveHash']
  assert a['phases'][6]['governorAfter'][s]['state']['active']==a['phases'][6]['governorAfter'][s]['state']['queued']==0
 p6=a['phases'][6];p0=a['phases'][0];assert p6['response']['updated'] is False and p6['response']['archiveEvidence']['dataVersion']==p0['response']['archiveEvidence']['dataVersion'];assert p6['response']['archiveEvidence']['archiveHash']!=p0['response']['archiveEvidence']['archiveHash']
 k=a['firstKnowledgePreserved'];assert k['original']==k['recovered']==ticks[0] and k['recoveryReceipt']==ticks[6] and k['decisionBeforeGroupStatus']=='unavailable-at-decision'
 spec=importlib.util.spec_from_file_location('frozen_wrapper_for_render_only',H/'source-fault-cycle.py');m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);assert m.render(plan,r)==(H/'source-fault-cycle-baseline.md').read_text()
 if private:
  assert private.stat().st_mode&0o777==0o700
  for f in r['privateArchive']['files']:
   b=(private/f['name']).read_bytes();assert len(b)==f['bytes'] and sha(b)==f['sha256']
  assert (private/'orchestrator.stdout.raw').read_bytes()==(H/'source-fault-cycle-baseline.stdout.log').read_bytes();assert (private/'orchestrator.stderr.raw').read_bytes()==(H/'source-fault-cycle-baseline.stderr.log').read_bytes()
  declaration=json.loads((private/'SYNTHETIC_SOURCE_DECLARATION.json').read_text());assert declaration['realMarketData'] is False and declaration['realVendorResponse'] is False
  assert json.loads((private/'complete-transport-trace.private.json').read_text())==a['calls']
  for s in ['main','backup']:
   d=json.loads((private/f'synthetic-{s}.raw').read_text());assert d['fixtureDeclaration']['realMarketData'] is False and d['fixtureDeclaration']['productionReuseAllowed'] is False and d['provider'].startswith('dtl-synthetic-')
 return {'schemaVersion':1,'operation':'read-only-saved-result-verification-not-repeat-of-seven-pass-group','sourceCommit':base,'businessGroupsExecuted':1,'additionalBusinessGroupsByThisReview':0,'actualExitCode':r['exitCode'],'actualState':a['state'],'originalCheckerPassed':False,'originalCheckerFailurePreserved':True,'preExecutionBoundCodeAndSelectedStaticAssets':len(plan['sourceFiles']),'endOfRunRequireCacheFileHashes':71,'preExecutionBoundAmongEndOfRunFiles':70,'postRunOnlyConfigurationMatches':post,'missingConfigurationDuringExecutionIndependentProof':'not-recorded; no load-time byte hash or module.exports semantic fingerprint','limitedBehaviorReview':'saved original seven passes/actual timeouts/archives/counters verified, not a full configuration attestation','phaseModes':expected,'injectedCallsByPhase':[len(p['injectedCalls']) for p in a['phases']],'totalInjectedFetchInvocations':10,'realProviderHttpCalls':0,'cooldownPhaseInjectedFetchInvocations':0,'timeoutMeasurements':durations,'defaultThresholdsChanged':False,'retriesExplicitOriginalConfig':0,'failedPassCachesUnchanged':True,'invalidByteQuarantines':2,'quarantinePreservedPriorAdmittedSelection':True,'recoverySameInputDataVersion':True,'recoveryUpdated':False,'newRecoveryReceiptNotNewMarketSnapshot':True,'firstKnowledge':k,'wholeChildSeconds':r['elapsedSeconds'],'postExitWait4Rusage':r['rusage'],'privateArchiveFiles':len(r['privateArchive']['files']),'wholeOriginal63Or24Accepted':False,'originalOwnersUnchanged':True,'artifacts':[identity(H/n) for n in ['source-fault-cycle-baseline-plan.json','source-fault-cycle-baseline-result.json','source-fault-cycle-baseline-run-receipt.json','source-fault-cycle-baseline.md','source-fault-cycle-review-revision.json','source-fault-cycle-v1.py.gz',Path(__file__).name]]}
def render(d):
 t=d['timeoutMeasurements'];return '\n'.join(['# 原63/24：7轮实际结果的补充只读核验','','**唯一业务组成功；原只读checker没有通过。** 业务child exit0，7轮已真实执行；原checker在间接公开配置清单处KeyError，失败、原工具、plan/result/receipt及主中文报告原字节全部保留。不要继续使用主报告中旧check命令作通过依据，改用本页的另名只读入口。','','原1689项事前/事后指纹范围是代码及选定静态资源，不包括间接加载的data-source-registry-2026.json。child末尾记录的71个require.cache路径哈希，是退出前从磁盘读取的文件字节哈希，**不是require时字节、导出对象语义指纹或运行全过程认证**。其中70项属于原事前清单；遗漏配置48039字节，退出前文件SHA与固定Git源事后比较相符，但该配置当时加载内容的独立证明未记录，不追认为旧checker成功。','','## 实际行为','','|原链阶段|mode|注入fetch次数|','|---|---|---|','|主正常准备|primary|1|','|主503、备正常准备|fallback|2|','|同轮主备顺序超时|cached-degraded|2|','|同轮双429|cached-degraded|2|','|冷却内停发|cached-degraded|0|','|到期后主坏JSON、备来源不符|cached-degraded|2|','|相同合法主包恢复|primary，updated=false|1|','',f"两个原AbortSignal默认12s超时，实际单调耗时分别{t[0]['measuredMilliseconds']:.6f}、{t[1]['measuredMilliseconds']:.6f}毫秒。超时期间原now参数没有推进；冷却到期才按原now接口推进60秒，二者不混称。整组{d['wholeChildSeconds']:.6f}秒，无重试；退出后wait4最大RSS {d['postExitWait4Rusage']['maxRssKiB']}KiB。",'','第4轮（冷却内）两家原restricted回执仍保留，注入fetch实际0次。这是原governor拒绝启动，不是供应商返回空数据，也不是已经联网恢复。第5轮两个坏包分别进入原quarantined，原旧缓存及其准入选择保持，stale=true、canTrade=false、verifiedLive=false。失败期间两份缓存SHA、inode、mode、mtime均不变。','','第6轮恢复使用的是与首次相同的合成原始包：dataVersion相同、updated=false，没有新行情或新增bar；有新的合法接收回执和独立receivedAt，但firstKnownAt仍1739174400000，没有续期成更早已知。组前decisionAt仍不可读。所有包都含fixtureDeclaration、dtl-synthetic provider，原archive也只是这次合成方法档案，禁止并入真实行情/正式成熟样本。','','原503和单429等旧控制只继承，这7轮共1组，不累加为7个新独立实验。0真实供应商请求、0市场/策略/paper/训练/通知账户/生产/费用；只覆盖本次链和坏格式类型，原63/24整项不签。完整38个私有成员仍0700本地留存，未宣称远端永久保全。','','只读核验：','','```bash','python V6_BO/docs/validation/digital-twin-20261211/source-fault-cycle-review.py --check','# 私有原档存在时：加 --private-root /原私有目录','```','','该命令核保存hash/Git、原始输出解析、原计数、纳秒区间和可选私有原字节，不调用Node、消费者、原checker或任何新故障/HTTP。',''])
if __name__=='__main__':
 p=argparse.ArgumentParser(description=__doc__);g=p.add_mutually_exclusive_group(required=True);g.add_argument('--write',action='store_true');g.add_argument('--check',action='store_true');p.add_argument('--private-root',type=Path);a=p.parse_args();d=inspect(a.private_root);j=H/'source-fault-cycle-review.json';md=H/'source-fault-cycle-review.md';receipt=H/'source-fault-cycle-review-receipt.json'
 if a.write:
  with j.open('x') as f:json.dump(d,f,ensure_ascii=False,indent=2);f.write('\n')
  with md.open('x') as f:f.write(render(d))
  with receipt.open('x') as f:json.dump({'operation':'read-only-review-receipt','originalCheckerPassed':False,'newBusinessRuns':0,'artifacts':[identity(x) for x in [j,md,Path(__file__),H/'source-fault-cycle-review-revision.json',H/'source-fault-cycle-v1.py.gz']]},f,ensure_ascii=False,indent=2);f.write('\n')
 else:
  assert json.loads(j.read_text())==d and md.read_text()==render(d)
  for f in json.loads(receipt.read_text())['artifacts']:assert identity(R/f['path'])==f
 print(json.dumps({'readOnlyReviewVerified':True,'originalCheckerPassed':False,'actualBusinessGroupExit':d['actualExitCode'],'actualPhases':7,'newGroupsOrNodeRunsDuringReview':0,'privateBytesChecked':bool(a.private_root),'missingConfigurationPreRunProof':'not-recorded','wholeOriginal63Or24Accepted':False},ensure_ascii=False))
