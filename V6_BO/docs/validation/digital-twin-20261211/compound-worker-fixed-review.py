#!/usr/bin/env python3
"""只读核验原24/65/66/70已存fixed组；不启动Node/服务/故障/HTTP。"""
from pathlib import Path
import argparse,datetime,difflib,gzip,hashlib,json,subprocess
H=Path(__file__).resolve().parent; R=H.parents[3]
def sha(b):return hashlib.sha256(b).hexdigest()
def load(n):return json.loads((H/n).read_text())
def identity(p):
 b=p.read_bytes();return {'path':str(p.relative_to(R)),'sha256':sha(b),'bytes':len(b)}
def inspect(private=None):
 rev=load('compound-worker-tool-revision.json');plan=load('compound-worker-fixed-plan.json');r=load('compound-worker-fixed-result.json');receipt=load('compound-worker-fixed-run-receipt.json');pre=load('compound-worker-fixed-preflight.json');a=r['actual']
 assert rev['newRunId']==plan['runId']==r['runId']=='fixed'
 for entry in rev['oldToolArchives']:
  original=(R/entry['originalPath']).read_bytes();arch=(R/entry['archivePath']).read_bytes()
  assert sha(original)==entry['originalSha256']==sha(gzip.decompress(arch));assert sha(arch)==entry['compressedSha256']
  fixedgit=subprocess.check_output(['git','show',rev['originalFailureCommit']+':'+entry['originalPath']],cwd=R);assert fixedgit==original
 for entry in rev['fixedTools']+receipt['artifacts']+pre['boundFiles']+[plan['revisionManifest']]:
  b=(R/entry['path']).read_bytes();assert sha(b)==entry['sha256'] and len(b)==entry['bytes'],entry['path']
 old=(H/'compound-worker-child.cjs').read_text();new=(H/'compound-worker-child-fixed.cjs').read_text();before=rev['businessCodeChange']['before'];after=rev['businessCodeChange']['after'];assert old.count(before)==1 and old.replace(before,after,1)==new
 assert ''.join(difflib.unified_diff(old.splitlines(True),new.splitlines(True),fromfile='frozen-v1-child.cjs',tofile='explicit-cjs-v2-child.cjs'))==(H/'compound-worker-fixed-tool.diff').read_text()
 assert json.loads((H/'compound-worker-fixed.stdout.log').read_text())==a
 assert a['serverSpawns']==a['factorWorkGroups']==a['concurrentDiskAttempts']==a['riskHttpRequests']==a['preparationDiskJobs']==1
 cpu=a['work']['results'][0];trace=[x for x in a['disk']['trace'] if x['event']=='synthetic-target-file-fsync-EIO'];assert len(trace)==1;fault=trace[0]
 c=[int(cpu['cpuStartNs']),int(cpu['cpuEndNs'])];d=[int(a['disk']['startNs']),int(a['disk']['endNs'])];q=[int(a['risk']['startNs']),int(a['risk']['endNs'])];f=int(fault['atNs']);assert c[0]<=c[1] and d[0]<=d[1] and q[0]<=q[1] and d[0]<=f<=d[1]
 def overlaps(x,y):return x[0]<y[1] and y[0]<x[1]
 ov={'cpuAndDisk':overlaps(c,d),'cpuAndRisk':overlaps(c,q),'diskAndRisk':overlaps(d,q),'threeOperationWindow':max(c[0],d[0],q[0])<min(c[1],d[1],q[1]),'faultInsideCpu':c[0]<=f<=c[1],'faultInsideRiskRequest':q[0]<=f<=q[1],'strictFaultDuringCpuAndRisk':c[0]<=f<=c[1] and q[0]<=f<=q[1]};assert ov==a['overlap']
 def jobs(b,kind):return next(x for x in b['jobs'] if x['type']==kind)
 b0=a['budget']['before'];b1=a['budget']['after'];admitted=jobs(b1,'advanced-account-risk')['admitted']-jobs(b0,'advanced-account-risk')['admitted'];assert admitted==a['budget']['riskWorkersActuallyAdmitted']
 criteria={'oneCpuRealFactorJob':a['work']['complete'] is True and not a['work']['errors'] and len(a['work']['results'])==1 and cpu['available']==128 and cpu['userCpuTicks']+cpu['systemCpuTicks']>0,'oneDiskTargetEio':len(trace)==1 and fault['scopeVerified'] is True,'originalDiskBatchDistinguished':a['disk']['originalOk'] is True and a['disk']['savedCount']==0 and a['disk']['skippedCount']==1,'oldCacheBytesAndInode':a['retainedCacheBefore']==a['retainedCacheAfter']==a['disk']['cacheAfter'],'noCacheTempRemains':a['cacheNamesAfter']==['600000.json'],'riskHttpValidWithoutTrading':a['risk']['httpStatus']==200 and a['risk']['bodyOk'] is True and a['risk']['canTrade'] is False and a['risk']['writesAccount'] is False and a['risk']['advancedStatus'] not in ['busy','invalid-context'],'oneActualReservedRiskWorker':admitted==1,'allLeasesReleased':b1['background']['active']==0 and b1['risk']['active']==0,'strictSimultaneousFault':ov['strictFaultDuringCpuAndRisk'] and not a['rss']['triggered']};assert criteria==a['criteria'] and all(criteria.values())
 assert r['exitCode']==0 and r['timedOut'] is False and r['sourceFilesUnchanged'] is True and a['privateExecutableBytesUnchanged'] is True and a['originalHelperCleanupAndSourceInventoryPassed'] is True
 assert a['state']=='passed-limited-same-window-combination' and r['newBusinessGroupRetries']==0
 oldr=load('compound-worker-baseline-result.json');assert oldr['exitCode']==1 and oldr['actual'] is None
 for n in ['compound-worker-baseline-plan.json','compound-worker-baseline-result.json','compound-worker-baseline-run-receipt.json','compound-worker-baseline.md','compound-worker-baseline.stdout.log','compound-worker-baseline.stderr.log']:
  saved=subprocess.check_output(['git','show',rev['originalFailureCommit']+':'+str((H/n).relative_to(R))],cwd=R);assert saved==(H/n).read_bytes()
 if private:
  assert private.stat().st_mode&0o777==0o700
  for entry in r['privateArchive']['files']:
   p=private/entry['name'];assert sha(p.read_bytes())==entry['sha256'] and p.stat().st_size==entry['bytes']
  assert (private/'cache.before.raw').read_bytes()==(private/'cache.after.raw').read_bytes()
  assert (private/'isolation-violations.raw').read_bytes()==b''
  samples=json.loads((private/'rss.samples.private.json').read_text());assert len(samples)==a['rss']['sampleCount'] and max(x['rssKiB'] for x in samples)==a['rss']['maximumSampledKiB']
  assert json.loads((private/'disk.attempt.private.json').read_text())['result']['saved']==[]
 names=['compound-worker-tool-revision.json','compound-worker-fixed-preflight.json','compound-worker-fixed-plan.json','compound-worker-fixed-result.json','compound-worker-fixed-run-receipt.json','compound-worker-fixed.md','compound-worker-fixed-preload.diff','compound-worker-fixed-tool.diff','compound-worker-child-v1.cjs.gz','compound-worker-preload-v1.cjs.gz','compound-worker-v1.py.gz','compound-worker-fixed-review-v0.py.gz','compound-worker-fixed-review-development.json',Path(__file__).name]
 return {'operation':'independent-integer-time-and-saved-state-review-not-new-business-experiment','originalItems':[24,65,66,70],'sourceCommit':plan['sourceCommit'],'originalFailureFrozenCommit':rev['originalFailureCommit'],'ledger':rev['newClaim'],'status':'limited-combination-evidence-verified','originalPreServiceFailurePreserved':True,'newRunId':'fixed','actualBusinessGroups':1,'automaticRetries':0,'criteriaRecomputed':criteria,'intervalsRecomputed':ov,'timingMs':{'cpu':(c[1]-c[0])/1e6,'diskOperation':(d[1]-d[0])/1e6,'riskRequestResponse':(q[1]-q[0])/1e6,'faultAfterCpuStart':(f-c[0])/1e6,'faultAfterRiskStart':(f-q[0])/1e6,'riskEndAfterFault':(q[1]-f)/1e6},'wholeChildSeconds':r['elapsedSecondsWholeChild'],'serverSampledMaximumKiB':a['rss']['maximumSampledKiB'],'mainChildWait4MaximumKiB':r['postExitRusage']['maxRssKiB'],'sampledNotHardPeak':True,'sourceFilesBound':len(plan['sourceFiles']),'clonedCodeFilesBound':sum(x['clonedByOriginalHelper'] for x in plan['sourceFiles']),'allSourceAndPrivateExecutableBytesUnchanged':True,'diskBatchOkNotSaveSuccess':True,'originalActualRiskAdmissionsDelta':admitted,'workSamplerMaxRisk':a['work']['maxRisk'],'workSamplerNote':'work.maxRisk是原采样观察0，不能拿它否认另有原准入计数差1；本组不据它推导并行峰值。','fullServerLogBytes':{x['stream']:x['bytes'] for x in a['fullPrivateLogs']},'privateRawLogRetention':'only local0700 archive; not publicly published or guaranteed beyond Cloud','wholeOriginalItemsAccepted':False,'newMarketComputations':0,'newServicesDuringReview':0,'originalOwnersUnchanged':True,'artifacts':[identity(H/n) for n in names]}
def doc(d):
 t=d['timingMs'];return '\n'.join(['# 原24/65/66/70：fixed组复核与旧失败保留','','本次唯一修复版实际完成：CPU真实因子计算期间，指定私有缓存临时文件fd出现人工fsync EIO；同一瞬间，原风险HTTP请求尚未结束。9个限定控制及7个时间重叠关系，已从保存结果独立用Python整数纳秒重算一致；复核不启动任何服务或故障。','','旧baseline前置MODULE_NOT_FOUND及原12文件完整保留于16df，不是业务实验；3份旧工具原字节另有确定性gzip。新collector唯一业务代码变化为显式`.cjs`解析，不改变API、128×100工作量、40根合成缓存、risk1或资源预算。新plan/revision/receipt分别绑定身份，工具不覆盖原结果。','','|实际观测|结果|','|---|---|',f"|CPU实算窗口|{t['cpu']:.6f}毫秒|",f"|单次disk操作窗口|{t['diskOperation']:.6f}毫秒|",f"|risk请求至响应|{t['riskRequestResponse']:.6f}毫秒|",f"|CPU开始至EIO|{t['faultAfterCpuStart']:.6f}毫秒|",f"|risk响应晚于EIO|{t['riskEndAfterFault']:.6f}毫秒|",f"|whole child|{d['wholeChildSeconds']:.6f}秒|",f"|服务RSS采样最大值|{d['serverSampledMaximumKiB']}KiB|",f"|退出后wait4最大RSS|{d['mainChildWait4MaximumKiB']}KiB|",'','补充只读复核工具初版因diff头部标签名写错而AssertionError；原失败原因和旧工具gzip另存。修正仅对齐原diff标签，无服务、故障或业务重跑，原结果/receipt不改。','','原磁盘API批次ok=true，但保存0、跳过1；旧缓存3305字节及SHA、inode和权限不变，目录仅保留原缓存，无临时残留。风险HTTP200/ok=true，canTrade=false、writesAccount=false，原risk准入计数增加1，结束时两条lane的租约归零。work.maxRisk原采样为0，不能据该离散观察宣称不存在风险worker，或外推真实并行峰值。','','原1688源码与其中1684隔离副本代码身份绑定；原helper/core/test磁盘字节不改。服务完整stdout340字节、stderr230字节保私有原档，原helper16KiB尾部不是证据来源。私有目录与recovery在受限交接记录，未上传完整HTTP、token/账户或日志正文；私有Cloud原档尚非长期远端备份。','','本组是合成输入方法验证：无真实市场/交易收益、零生产/真实通知账户/新增费用；没有市场极端波动、限流、资金缺失、洪峰、全部后台崩溃或全系统恢复同轮。原24/65/66/70整项均不签，SIGKILL只为关闭本fixture，不冒生产故障根因。','','只读复核：','','```bash','python V6_BO/docs/validation/digital-twin-20261211/compound-worker-fixed.py --check fixed','python V6_BO/docs/validation/digital-twin-20261211/compound-worker-fixed-review.py --check','# 私有原档存在时，可在两命令后加 --private-parent /原私有目录','```','','后续若需要扩大复合覆盖，先在原条款登记尚缺的具体场景和现成入口；不重跑本已完成组，不将缺分钟数据作为合成故障研究的外部阻塞。',''])
if __name__=='__main__':
 p=argparse.ArgumentParser(description=__doc__);g=p.add_mutually_exclusive_group(required=True);g.add_argument('--write',action='store_true');g.add_argument('--check',action='store_true');p.add_argument('--private-parent',type=Path);a=p.parse_args();d=inspect(a.private_parent);j=H/'compound-worker-fixed-review.json';md=H/'compound-worker-fixed-review.md'
 if a.write:
  with j.open('x') as f:json.dump(d,f,ensure_ascii=False,indent=2);f.write('\n')
  with md.open('x') as f:f.write(doc(d))
 else:assert json.loads(j.read_text())==d and md.read_text()==doc(d)
 print(json.dumps({'reviewVerified':True,'fixedSavedBusinessGroup':1,'newServicesOrBusinessExperimentsDuringReview':0,'recomputedCriteria':len(d['criteriaRecomputed']),'integerTimeRelations':len(d['intervalsRecomputed']),'privateArchiveBytesChecked':bool(a.private_parent),'wholeOriginalItemsAccepted':False},ensure_ascii=False))
