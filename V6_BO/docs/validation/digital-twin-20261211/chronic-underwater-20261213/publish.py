"""Copy only already measured aggregates into the existing 30-field contract.
Node is used only for native JSON serialization; no research API, labels,
statistics, generator, registry or UI execution.
"""
from pathlib import Path
import argparse,copy,datetime,hashlib,json,os,stat,subprocess
HERE=Path(__file__).resolve().parent;ROOT=HERE.parents[4]
SYMBOLS=['600050','600276','600519','601012']
FIELD_STATES={'observed','zero','missing','insufficient-samples','sample-insufficient','immature','not-run','unrun','failed','not-applicable'}
TERMINAL_KEYS=['date','prefixLength','windowPeakDate','underwater','underwaterObservedBars','drawdownPct','closeDirection','recoveredAtThisClose','volumeRelation','group','scope']
FORBIDDEN_KEYS={'rows','episodes','recentRows','volumeReference','totalPriorShares','meanPriorShares','open','high','low','close','volume','amount','rawEvidence','requestUrl','raw-response-body'}
SERIALIZATION_NODE=None;SERIALIZER_CALLS=0
SERIALIZER_PROGRAM='const fs=require("node:fs");const value=JSON.parse(fs.readFileSync(0,"utf8"));process.stdout.write(JSON.stringify(value,null,2)+"\\n");'
sha=lambda b:hashlib.sha256(b).hexdigest()
def encoded(x):return (json.dumps(x,ensure_ascii=False,indent=2,allow_nan=False)+'\n').encode()
def binary_identity(file,pin):
 file=Path(file);assert file.is_absolute() and not file.is_symlink();s=file.stat();assert stat.S_ISREG(s.st_mode) and s.st_size==pin['bytes'] and s.st_size<=256*1024*1024
 h=hashlib.sha256()
 with file.open('rb') as f:
  while True:
   b=f.read(1024*1024)
   if not b:break
   h.update(b)
 assert h.hexdigest()==pin['sha256']

def js_encoded(value):
 global SERIALIZER_CALLS
 assert SERIALIZATION_NODE is not None
 SERIALIZER_CALLS+=1
 data=encoded(value);assert len(data)<=2*1024*1024
 p=subprocess.run([str(SERIALIZATION_NODE),'--max-old-space-size=128','-e',SERIALIZER_PROGRAM],input=data,capture_output=True,timeout=3,cwd=ROOT,env={'PATH':'/usr/bin:/bin','LANG':'C.UTF-8'})
 assert p.returncode==0 and p.stderr==b'', 'native JSON serializer failed'
 assert len(p.stdout)<=2*1024*1024 and json.loads(p.stdout)==value, 'JSON serialization changed projected value'
 return p.stdout

def read_pin(file,pin,private=False):
 file=Path(file);assert file.is_absolute()
 for at in [*reversed(file.parents),file]:assert not at.is_symlink()
 a=file.stat();assert stat.S_ISREG(a.st_mode) and 0<a.st_size<=8*1024*1024 and a.st_size==pin['bytes']
 if private:assert stat.S_IMODE(a.st_mode)==0o600
 raw=file.read_bytes();b=file.stat();assert (a.st_dev,a.st_ino,a.st_size,a.st_mtime_ns,a.st_ctime_ns)==(b.st_dev,b.st_ino,b.st_size,b.st_mtime_ns,b.st_ctime_ns)
 assert len(raw)==pin['bytes'] and sha(raw)==pin['sha256'];return raw

def write_new(name,raw):
 assert Path(name).name==name
 fd=os.open(HERE/name,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
 try:
  with os.fdopen(fd,'wb',closefd=False) as f:f.write(raw);f.flush();os.fsync(fd)
 finally:os.close(fd)
 return {'name':name,'bytes':len(raw),'sha256':sha(raw)}

def privacy(value):
 if isinstance(value,dict):
  assert not FORBIDDEN_KEYS.intersection(value)
  for x in value.values():privacy(x)
 elif isinstance(value,list):
  for x in value:privacy(x)
 elif isinstance(value,str):assert '/workspace/' not in value and 'LibRef' not in value

def project(case,primary,independent,receipt,plan,writer_sha,publisher_head,stamp):
 symbol=case['symbol'];assert symbol in SYMBOLS
 source={**copy.deepcopy(case['source']),'symbol':symbol,'status':'observed-unverified','volumeUnit':'shares','supplierFinalityConfirmed':False,'independentUniverseCoverage':False,
  'sourceAuthenticated':False,'pointInTimeCertified':False,'corporateActionsCertified':False,'calendarCoverageCertified':False}
 source['usagePermission']='private-research permission-pending; no source activation or certification'
 # Only endpoint status; never copy the trace or absolute prior volume values.
 original_recent=case['recentSlice'];terminal=original_recent['terminalState']
 safe_terminal=None if terminal is None else {k:copy.deepcopy(terminal[k]) for k in TERMINAL_KEYS}
 recent={k:copy.deepcopy(v) for k,v in original_recent.items() if k!='terminalState'};recent['terminalState']=safe_terminal
 path_summary=copy.deepcopy(case['pathSummary']);horizons=copy.deepcopy(case['horizons']);group_counts={k:copy.deepcopy(v['formationRows']) for k,v in horizons[0]['byGroup'].items()}
 interval={'startedAt':receipt['startedAt'],'finishedAt':receipt['finishedAt'],'wholeSeconds':receipt['wholeSeconds'],'scope':'actual entire primary-plus-independent group, not a per-stock exact calculation timestamp'}
 comparison={'status':'numerically-matched-on-frozen-supplied-inputs','globalScope':'all four supplied stock traces and stored-label groups together','globalComparisonCount':independent['comparisonCount'],'globalDifferences':len(independent['differences']),'perSymbolComparisonCount':None,'actualIndependentSha256':plan['inputs']['independent']['sha256'],'actualReceiptSha256':plan['inputs']['receipt']['sha256'],'numericAbsoluteTolerance':independent['numericAbsoluteTolerance'],'stateCountDateAndGroupTolerance':'none','sourceAuthentication':False,'pointInTimeCertified':False}
 summary={'id':primary['methodId'],'groupDefinitions':copy.deepcopy(primary['groups']),'groupFormationCounts':group_counts,'horizons':horizons,'pathSummary':path_summary,'leftBoundary':case['leftBoundary'],'rightBoundary':case['rightBoundary'],'recentSlice':recent,'labelReuse':copy.deepcopy(case['labelReuse'])}
 aggregate={'providedObservations':case['rows'][-1]['prefixLength'],'securities':1,'groupFormationCounts':copy.deepcopy(group_counts),'pathSummary':copy.deepcopy(path_summary),'recentSlice':copy.deepcopy(recent),'labelReuse':copy.deepcopy(case['labelReuse']),'independentComparison':comparison,'independentMatureFormalEffectSamples':0}
 fields=[]
 def f(n,name,state,value):assert state in FIELD_STATES;fields.append({'field':n,'name':name,'state':state,'value':value})
 f(1,'名称','observed',symbol+' · 窗口报价水下、未恢复回升与前20量关系')
 f(2,'目的','observed','描述报价仍低于窗口内已见高点时的回升及量关系；不是新策略、真实慢跌/经济亏损或重复推荐失效证明')
 f(3,'研究对象','observed',symbol+'；四股固定便利样本中的一股，不外推近期A股全市场')
 f(4,'数据来源','observed',source)
 f(5,'统计期间','observed',{'from':source['from'],'through':source['through'],'recentSlice':{'requestedFrom':recent['requestedFrom'],'actualFrom':recent['actualFrom'],'actualThrough':recent['actualThrough'],'providedRows':recent['providedRows']}})
 f(6,'更新时间','observed',{'actualCalculationInterval':interval,'publishedAt':stamp,'firstKnownAt':source['firstKnownAt'],'perStockExactCalculatedAt':None,'meaning':'计算只继承实际组起止区间，出版/首次收件不回填成精确逐股计算时刻'})
 f(7,'样本范围','observed','原500根未复权日线收到后按前缀描述；窗口首根只是锚，缺窗口前历史，不认历史当时判断')
 f(8,'应有样本数','missing',None)
 f(9,'实际样本数','observed',{'providedObservations':aggregate['providedObservations'],'securities':1,'labelSlots':case['labelReuse']['uniqueSlots']})
 f(10,'有效样本数','observed',{'originalLabelStates':copy.deepcopy(case['labelReuse']['states']),'groupFormationCounts':copy.deepcopy(group_counts),'meaning':'各组各期限n/null完整见正文，不是独立样本或正式成熟效果'})
 f(11,'排除样本','observed','insufficient-prior20-or-volume独立保留；等量与平价各自单列，不转为缩量/回升，不删除空组、0或null')
 f(12,'缺失数据','missing','公司行为/复权、窗口前高点与时长、完整交易日、历史证券状态、资金/分钟路径、可成交成本及来源用途未认证；不输出原量或逐行行情')
 f(13,'研究方法','observed','分类只见当前前缀：相对窗口已见收盘锚的水下/回升、严格前20根量均值关系；冻结分类后只读join旧标签，整窗API校验不回填早期行')
 f(14,'计算口径','observed',primary['labelMeaning']+'；13组×H1/3/5/10/20完整复制，收益/经济亏损/真实交易日T+H均未认证')
 f(15,'对照基准','observed','同股同窗四路径状态×三量关系及资格不足共13组；窗口锚并非历史最高价或市场/策略基准')
 f(16,'公式及版本','observed',{'methodId':primary['methodId'],'calculationSourceCommit':primary['sourceCommit'],'calculationPlanSha256':primary['planSha256'],'primaryResultSha256':plan['inputs']['primary']['sha256'],'originalPrimaryIndependentVerified':primary['independentVerified'],'independentResultSha256':plan['inputs']['independent']['sha256'],'actualGroupReceiptSha256':plan['inputs']['receipt']['sha256'],'projectionSourceCommit':publisher_head,'projectionWriterSha256':writer_sha})
 f(17,'当前结果','observed',aggregate)
 f(18,'历史分布','observed','summaries保原13组×5期限全部n/涨跌平/均中/范围及null，路径summary/近期9条组计数和单末状态；不复制逐行trace、episode或绝对量')
 f(19,'统计不确定性','insufficient-samples','已看过四股数据后冻结问题，窗口/期限与既有研究重叠；报价未复权且公司行为未知，不是四份独立证据、OOS、因果或统计优势')
 f(20,'支持证据','observed',comparison)
 f(21,'反对证据','observed','本组数值核对一致不等源/经济含义认证；原风险178差异、量替换1原子差异及其它旧失败不被本组改绿，未恢复/负价变/空组照原值保留')
 f(22,'未知部分','missing','真实慢性风险、市场普遍赚钱效应、正式重复推荐失效、真实当时可知、公司行为、来源用途及净收益仍未知')
 f(23,'成功案例','not-applicable','窗口报价回到锚不自动成为选股或交易成功，本组没有定义真实成功股/账户盈利')
 f(24,'失败案例','not-applicable','未恢复段右截断/负价变只作报价观察，不等真实失败交易/经济亏损；所有不利值保留于完整分组')
 terminal_text='近期末状态缺失' if safe_terminal is None else ('末根仍在窗口锚下' if safe_terminal['underwater'] else '末根到达本窗口锚')+'，连续'+str(safe_terminal['underwaterObservedBars'])+'个已提供观察条；当根量关系'+safe_terminal['volumeRelation']
 f(25,'通俗结论','observed',symbol+'：'+terminal_text+'。近期实际提供'+str(recent['providedRows'])+'条，窗口最长水下'+str(path_summary['maxUnderwaterObservedBars'])+'条。这里只说明报价路径；未复权/公司行为未知，不能称实际亏损、完整慢跌或策略退化，更不能作交易指令。')
 f(26,'适用场景','observed','有限历史报价解释、对照回升与前量关系，选择后续证据；近期切片只该股同一分类，不是一次新扫描或市场健康结论')
 f(27,'不适用场景','not-applicable','真实收益/仓位/买卖、策略评分权重修改、自动晋级/训练、正式通知或全市场结论')
 f(28,'已知局限','observed',copy.deepcopy(primary['limitations']))
 f(29,'后续验证','unrun','合格新资料到达后沿原隔离入口/预算补验；14.a/b本组不验，不降低原正式策略标准，不新增后台或自动调整')
 f(30,'修订记录','observed',{'operation':'copy-only-actual-aggregates-publication','publicationPlanSha256':plan['_actualSha256'],'writerSha256':writer_sha,'publicationSourceCommit':publisher_head,'originalPrimaryUnmodified':True,'newStatisticsOrPredicatesOrLabelsOrMarket':0,'legacyPublicationsUnmodified':12})
 body={'schemaVersion':1,'researchId':'DTL80-chronic-underwater-'+symbol+'-20261213','classification':primary['classification'],'source':source,'aggregate':aggregate,'summaries':[summary],'calculatedAt':None,'calculationInterval':interval,'publishedAt':stamp,'sourceCommit':primary['sourceCommit'],'independentComparison':comparison,'displayContract':{'version':'qs-research-result-contract-v1','fields':fields},'scientificBoundary':{'quotePathNotEconomicLoss':True,'originalPrimaryIndependentVerified':False,'condition14aAccepted':False,'condition14bAccepted':False},'independentMatureFormalEffectSamples':0,
  **{k:False for k in ['canTrade','canNotify','canTrain','autoPromotion','productionApproved','rankingAuthorized','executionCertified','verifiedLive','productionWeightsChanged','sourceAuthenticated','pointInTimeCertified','corporateActionsCertified','calendarCoverageCertified','outOfSample']}}
 body['resultFingerprint']=sha(json.dumps(body,ensure_ascii=False,sort_keys=True,separators=(',',':'),allow_nan=False).encode());privacy(body);raw=js_encoded(body)
 assert len(fields)==30 and [x['field'] for x in fields]==list(range(1,31));assert len(raw.decode())<131072
 decoded=json.loads(raw);assert decoded['summaries'][0]['horizons']==case['horizons'];assert decoded['aggregate']['pathSummary']==case['pathSummary'];assert decoded['summaries'][0]['labelReuse']==case['labelReuse']
 assert decoded['summaries'][0]['recentSlice']['groupCounts']==case['recentSlice']['groupCounts']
 receipt_public={'schemaVersion':1,'researchId':body['researchId'],'status':'matched','resultSha256':sha(raw),'resultBytes':len(raw),'resultFingerprint':body['resultFingerprint'],'matchedScope':'numerical comparison of the four fixed supplied stock traces and existing labels, plus direct-copy public projection identity; no source/economic/trading certification','globalComparisonCount':independent['comparisonCount'],'globalDifferences':0,'globalScope':'four stocks together','perSymbolComparisonCount':None,'numericAbsoluteTolerance':independent['numericAbsoluteTolerance'],'strictStateCountDateAndGroupComparison':True,'independentResultSha256':plan['inputs']['independent']['sha256'],'originalPrivatePrimaryResultSha256':plan['inputs']['primary']['sha256'],'originalPrimaryIndependentVerified':False,'actualGroupReceiptSha256':plan['inputs']['receipt']['sha256'],'calculationSourceCommit':primary['sourceCommit'],'publicationSourceCommit':publisher_head,'publicationPlanSha256':plan['_actualSha256'],'writerSha256':writer_sha,'sourceAuthentication':False,'pointInTimeCertified':False,'corporateActionsCertified':False,'calendarCoverageCertified':False,'executionCertified':False,'canTrain':False,'canTrade':False,'canNotify':False,'autoPromotion':False,'productionApproved':False,'newStatisticalOrLabelOrPredicateOrMarketComputations':0,'condition14aAccepted':False,'condition14bAccepted':False}
 privacy(receipt_public);return raw,js_encoded(receipt_public)

def main():
 global SERIALIZATION_NODE
 parser=argparse.ArgumentParser();parser.add_argument('--publish',action='store_true');parser.add_argument('--review-approval',type=Path);parser.add_argument('--actual-run-dir',type=Path);parser.add_argument('--serialization-node',type=Path);args=parser.parse_args()
 if not args.publish:print('Static copy-only preparation. No action.');return 0
 assert args.review_approval and args.actual_run_dir and args.serialization_node
 planfile=HERE/'publication-plan.json';planraw=planfile.read_bytes();plan=json.loads(planraw);plan['_actualSha256']=sha(planraw);writer_sha=sha(Path(__file__).read_bytes());assert writer_sha==plan['writerSha256']
 approval=json.loads(args.review_approval.read_bytes());assert approval['approvedByRoot'] is True and approval['approvedByIndependentReviewer'] is True
 assert approval['planSha256']==plan['_actualSha256'] and approval['writerSha256']==writer_sha and approval['authorizedRunId']==plan['runId'] and approval['maximumGroups']==1
 head=subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip();assert approval['sourceExecutionHead']==head
 assert not subprocess.check_output(['git','status','--porcelain'],cwd=ROOT,text=True).strip(),'freeze clean publisher source first'
 subprocess.run(['git','merge-base','--is-ancestor',plan['calculationSourceCommit'],head],cwd=ROOT,check=True)
 for name in plan['outputNames']:assert not (HERE/name).exists(),'O_EXCL publication already exists'
 binary_identity(args.serialization_node,plan['serializationNode']);SERIALIZATION_NODE=args.serialization_node
 # All original consumer/registry/source/receipt bytes are read-only; no loaders.
 for pin in plan['preservedPublicFiles']:read_pin(ROOT/pin['path'],pin)
 written=[write_new('publication-claim.json',encoded({'runId':plan['runId'],'planSha256':plan['_actualSha256'],'writerSha256':writer_sha,'sourceExecutionHead':head,'automaticRetries':0}))];error=None
 try:
  captured={k:read_pin(args.actual_run_dir/pin['name'],pin,True) for k,pin in plan['inputs'].items()};primary=json.loads(captured['primary']);independent=json.loads(captured['independent']);receipt=json.loads(captured['receipt'])
  assert sha(captured['primary'])==independent['actualResultSha256'];assert primary['sourceCommit']==independent['sourceCommit']==receipt['sourceCommit']==plan['calculationSourceCommit']
  assert primary['planSha256']==independent['planSha256']==receipt['planSha256']==plan['calculationPlanSha256']
  assert receipt['effectiveExit']==0 and receipt['error'] is None and receipt['sourceOrInputChanges']==[] and receipt['attempts']==1 and receipt['automaticRetries']==0
  assert [r['phase'] for r in receipt['runs']]==['primary','independent'] and all(r['exit']==0 and r['timedOut'] is False for r in receipt['runs'])
  assert {'startedAt':receipt['startedAt'],'finishedAt':receipt['finishedAt']}==plan['actualCalculationInterval']
  assert independent['status']=='verified' and independent['comparisonCount']==37296 and independent['differences']==[] and independent['sourceChanges']==[]
  assert primary['independentVerified'] is False and primary['primaryTraceComplete'] is True
  for k in ['canTrade','canNotify','canTrain','autoPromotion','productionApproved','sourceAuthenticated','pointInTimeCertified','corporateActionsCertified','calendarCoverageCertified','executionCertified','outOfSample']:assert primary['flags'][k] is False
  assert primary['condition14aAccepted'] is False and primary['condition14bAccepted'] is False
  assert primary['old600000Calls']==primary['originalFivePatternCalls']==primary['originalSixRiskCalls']==primary['priceLabelsRecomputed']==primary['newMarketRequests']==0
  assert [c['symbol'] for c in primary['cases']]==SYMBOLS and primary['horizons']==[1,3,5,10,20] and len(primary['groups'])==13
  stamp=datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='milliseconds').replace('+00:00','Z');ready=[]
  for case in primary['cases']:
   assert len(case['rows'])==500 and case['inputAndLabelMemoryUnchanged'] is True and case['recentSlice']['providedRows']==9
   assert [h['horizon'] for h in case['horizons']]==primary['horizons']
   for h in case['horizons']:assert list(h['byGroup'])==primary['groups']
   raw,proof=project(case,primary,independent,receipt,plan,writer_sha,head,stamp);ready.extend([(case['symbol']+'-result.json',raw),(case['symbol']+'-independent.json',proof)])
  for name,raw in ready:written.append(write_new(name,raw))
  for key,pin in plan['inputs'].items():assert read_pin(args.actual_run_dir/pin['name'],pin,True)==captured[key]
  for pin in plan['preservedPublicFiles']:read_pin(ROOT/pin['path'],pin)
  assert sha(planfile.read_bytes())==plan['_actualSha256'] and sha(Path(__file__).read_bytes())==writer_sha
  binary_identity(args.serialization_node,plan['serializationNode'])
 except Exception as exc:error={'type':type(exc).__name__,'message':'出版身份/合同校验失败；原研究未改，完整受限运行日志另保。'}
 public_receipt={'schemaVersion':1,'operation':'copy-only-chronic-underwater-publication','runId':plan['runId'],'publicationPlanSha256':plan['_actualSha256'],'writerSha256':writer_sha,'publicationSourceCommit':head,'calculationSourceCommit':plan['calculationSourceCommit'],'actualCalculationInterval':plan['actualCalculationInterval'],'inputPins':plan['inputs'],'files':written,'error':error,'exitCode':1 if error else 0,'automaticRetries':0,'newStatisticsOrPredicatesOrLabelsOrMarketOrTests':0,'originalPrimaryIndependentVerified':False,'originalPrimaryFileUnmodified':True,'numericalVerification':{'globalScope':'inherited four supplied stock cases together','comparisons':37296,'differences':0,'perSymbolComparisonCount':None,'newVerificationExecuted':False,'allProjectionChecksPassed':error is None},'serializationOnlyNodeInvocations':SERIALIZER_CALLS,'serializationMethod':'pinned Node22 native JSON.stringify(value,null,2)+newline; no research modules','preservedOriginalPublications':12,'registryModifiedByThisPublisher':False,'condition14aAccepted':False,'condition14bAccepted':False,'sourceAuthentication':False,'pointInTimeCertified':False,'corporateActionsCertified':False,'calendarCoverageCertified':False,'canTrain':False,'canTrade':False,'canNotify':False,'autoPromotion':False,'productionApproved':False,'newFees':0}
 privacy(public_receipt);write_new('publication-execution-receipt.json',encoded(public_receipt));print(json.dumps({'exitCode':public_receipt['exitCode'],'files':written,'error':error},ensure_ascii=False));return public_receipt['exitCode']
if __name__=='__main__':raise SystemExit(main())
