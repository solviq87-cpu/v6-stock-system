"""Copy-only projection of existing volume-reference results; no new statistics."""
from pathlib import Path
import argparse,copy,datetime,hashlib,json,os,stat
HERE=Path(__file__).resolve().parent
CODES=['600276','600519','601012'];ALL=['600050',*CODES]
sha=lambda b:hashlib.sha256(b).hexdigest()
def encoded(x):return (json.dumps(x,ensure_ascii=False,indent=2,allow_nan=False)+'\n').encode()
def read_pin(f,pin):
 f=Path(f);assert f.is_absolute()
 for at in [*reversed(f.parents),f]:assert not at.is_symlink()
 a=f.stat();assert stat.S_ISREG(a.st_mode) and stat.S_IMODE(a.st_mode)==0o600 and a.st_size==pin['bytes'] and 0<a.st_size<=8*1024*1024
 raw=f.read_bytes();b=f.stat();assert (a.st_dev,a.st_ino,a.st_size,a.st_mtime_ns,a.st_ctime_ns)==(b.st_dev,b.st_ino,b.st_size,b.st_mtime_ns,b.st_ctime_ns)
 assert len(raw)==pin['bytes'] and sha(raw)==pin['sha256'];return json.loads(raw),raw

def write_new(name,raw):
 assert Path(name).name==name
 fd=os.open(HERE/name,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
 try:
  with os.fdopen(fd,'wb',closefd=False) as f:f.write(raw);f.flush();os.fsync(fd)
 finally:os.close(fd)
 return {'name':name,'bytes':len(raw),'sha256':sha(raw)}

def project(stock,result,ind,plan,writer_sha,stamp):
 symbol=stock['symbol'];assert symbol in CODES
 assert not any(d['at'].split('/')[0]==symbol for d in ind['differences'])
 source={**copy.deepcopy(stock['source']),'status':'observed-unverified','symbol':symbol,'volumeUnit':'shares','independentUniverseCoverage':False,'supplierFinalityConfirmed':False}
 source['usagePermission']='private-research permission-pending; no source activation or certification'
 source.update({k:plan['stockInputs'][symbol][v] for k,v in [('inputReceiptSha256','inputReceiptSha256'),('providerRawSha256','rawSha256'),('originalLabelResultSha256','labelResultSha256')]})
 # Only stored relations/dates, never the private price atoms or volume numerators.
 mechanism=[{'date':r['date'],'transition':r['transition'],**{k:r['mechanism'][k] for k in ['meanAboveMedian','meanEqualsMedian','medianZero']}} for r in stock['rows'] if r['transition'] in ['new-match','removed-match','retained-match']]
 summary={'id':plan['methodId'],'originalPattern':'pattern/support-stabilization','transitions':copy.deepcopy(stock['transitions']),'groups':copy.deepcopy(stock['groups']),'mechanismRelationsForAllOriginalOrCandidateMatches':mechanism,'privateFullMechanismPreserved':{'originalResultSha256':plan['inputs']['primary']['sha256'],'scope':'all 2000 original saved rows/fractions/atoms stay private; no new calculations or row deletion'}}
 aggregate={'bars':500,'securities':1,'transitions':copy.deepcopy(stock['transitions']),'qualifiedRealMarketEffectSamples':0,'comparison':{'symbolDifferences':0,'globalComparisonCount':ind['comparisonCount'],'globalDifferences':len(ind['differences']),'globalExit':1,'perSymbolExactComparisonCount':None},'labelReuse':{'newLabelsComputed':0,'originalLabelSourceCommit':plan['labelSourceCommit'],'semantics':'later H-th provided observation, not certified exchange T+H'}}
 fields=[]
 def f(n,name,state,value):fields.append({'field':n,'name':name,'state':state,'value':value})
 f(1,'名称','observed',symbol+' · 缩量支撑均量换中位量的有限研究')
 f(2,'目的','observed','检查前20根极端量是否影响原均量基准；不要求替换改善，不改原因子')
 f(3,'研究对象','observed',symbol+'原500根便利样本；仅单一替换，四股固定不择优')
 f(4,'数据来源','observed',source)
 f(5,'统计期间','observed',{'from':stock['rows'][0]['date'],'through':stock['rows'][-1]['date']})
 f(6,'更新时间','missing',{'publishedAt':stamp,'actualCalculationAt':None,'meaning':'原运行回执未记录UTC计算时刻，不以出版时刻或首次收件补造'})
 f(7,'样本范围','observed','原四股固定归档中本股500根未复权日线；收件后数学描述，非历史当时决策')
 f(8,'应有样本数','missing',None)
 f(9,'实际样本数','observed',{'bars':500,'securities':1,'newLabelCalculations':0})
 f(10,'有效样本数','observed','各组/各期限n及超窗null逐字见summaries.groups；未知20根继续未知，不把0/null混为失败')
 f(11,'排除样本','observed','600050的1个原子独验分歧保留隔离，全部四股概要和私有原结果保留；原三态门禁不扩张')
 f(12,'缺失数据','missing','交易日连续覆盖、历史证券状态/公司行为、资金、盘口/分钟路径、可成交净收益与源用途许可未认证')
 f(13,'研究方法','observed','只把当日量≤前20根均量×0.7替换为≤同20根中位量×0.7；不含当前；其他support原子与资格不变，旧基线状态与旧标签直接复用')
 f(14,'计算口径','observed','H1/3/5/10/20均是原已供后H根未复权收盘价变；严格状态/迁移比较、数值绝对1e-10，非收益/因果或OOS')
 f(15,'对照基准','observed','同股同日原均量基准support状态；保留new/removed/retained/unchanged/unknown及候选总匹配组')
 f(16,'公式及版本','observed',{'methodId':plan['methodId'],'originalPrimarySourceHead':plan['primarySourceHead'],'correctedVerifierSourceHead':plan['verifierSourceHead'],'originalPlanSha256':plan['originalPlanSha256'],'primaryResultSha256':plan['inputs']['primary']['sha256'],'independentSha256':plan['inputs']['independent']['sha256'],'originalBaselineSourceCommit':plan['baselineSourceCommit'],'labelSourceCommit':plan['labelSourceCommit']})
 f(17,'当前结果','observed',aggregate)
 f(18,'历史分布','observed','正文groups完整复制五期限×全部六组n/涨跌平/均中/范围/null；全部原机制分数在原私有结果按SHA保存，公共仅原关系布尔值和日期')
 f(19,'统计不确定性','insufficient-samples','结果已看过后提出探索假设；仅四股，同日/重叠期限相关，不独立、不称样本外或统计优势')
 f(20,'支持证据','observed',{'scope':'仅本symbol原保存结果与修正独验，无该symbol差异项；无新计算','symbolDifferences':0,'globalComparisonCount':22724,'globalDifferenceCount':1,'perSymbolExactComparisonCount':None})
 f(21,'反对证据','observed',{'originalGroupExit':1,'reason':'旧独验argv入口失败，未算独验行','correctedVerificationExit':1,'differences':copy.deepcopy(ind['differences']),'meaning':'600050单原子分歧未定位，不能称全组通过；替换后仍有反向价格结果'})
 f(22,'未知部分','missing','原子分歧根因、真实PIT可知、源许可/最终性、可成交性、独立未来效果均未知')
 f(23,'成功案例','not-applicable','未研究真实选股成功或成交盈利，不把正价变自动认证成功')
 f(24,'失败案例','observed','固定各组所有负价变与独验分歧照原值保留，非真实交易亏损/生产因子故障')
 h5=next(h for h in stock['groups'] if h['horizon']==5)['byGroup']['candidate-matched']
 t=stock['transitions']
 f(25,'通俗结论','observed',symbol+'：新增'+str(t['new-match'])+'、移除'+str(t['removed-match'])+'、保留'+str(t['retained-match'])+'、未知'+str(t['unknown-preserved'])+'。候选后5根原可用标签'+str(h5['n'])+'，上涨'+str(h5['up'])+'、下跌'+str(h5['down'])+'、平'+str(h5['flat'])+'，其均值'+str(h5['meanPct'])+'%；移除组同期限均值'+str(next(h for h in stock['groups'] if h['horizon']==5)['byGroup']['removed-match']['meanPct'])+'%。替换并不等于优化；仍有不利结果，不能因过滤了一些匹配就称策略变好。')
 f(26,'适用场景','observed','解释单个成交量基准替换如何改变样本；形成待验证研究假设，全部结果保留')
 f(27,'不适用场景','not-applicable','自动晋级、因果/OOS证明、正式权重/阈值调整、真实交易/通知或全市场外推')
 f(28,'已知局限','observed','前20中位数也可能大于均量，资格沿原mask；本次已有数据选择偏差、未复权、用途permission-pending，不重跑/清标强通过')
 f(29,'后续验证','unrun','保留600050原分歧并交对应研究owner；合格独立数据到达后沿原隔离机制补验。不因本出版重跑旧研究或修阈值')
 f(30,'修订记录','observed',{'operation':'copy-only-existing-values-projection','writerSha256':writer_sha,'publicationPlanSha256':plan['_sha'],'primaryReruns':0,'newStatistics':0,'newLabels':0,'originalFailurePreserved':True})
 body={'schemaVersion':1,'researchId':'DTL80-volume-reference-'+symbol+'-20261213','classification':'exploratory-one-factor-reference-replacement-not-adopted','source':source,'aggregate':aggregate,'summaries':[summary],'calculatedAt':None,'publishedAt':stamp,'sourceCommit':plan['primarySourceHead'],'displayContract':{'version':'qs-research-result-contract-v1','fields':fields},'independentMatureFormalEffectSamples':0,**{k:False for k in ['canTrade','canNotify','canTrain','rankingAuthorized','executionCertified','verifiedLive','productionWeightsChanged']}}
 body['resultFingerprint']=sha(json.dumps(body,ensure_ascii=False,sort_keys=True,separators=(',',':'),allow_nan=False).encode());raw=encoded(body)
 assert len(fields)==30 and [x['field'] for x in fields]==list(range(1,31));assert len(raw.decode())<131072
 assert json.loads(raw)['summaries'][0]['groups']==stock['groups']
 assert all(x not in raw.decode() for x in ['/workspace/','meanVolumeFraction','medianVolumeFraction','maximumShareFraction','"distanceAtLeast2ATR":','"open"','"high"','"low"','"close"'])
 receipt={'schemaVersion':1,'researchId':body['researchId'],'status':'matched','resultSha256':sha(raw),'resultBytes':len(raw),'resultFingerprint':body['resultFingerprint'],'matchedScope':'this symbol existing corrected-verifier comparison has no diff; direct-copy projection only, not whole group/supplier/market certification','symbolDifferences':0,'globalComparisonCount':22724,'globalDifferences':1,'globalEffectiveExit':1,'perSymbolExactComparisonCount':None,'independentResultSha256':plan['inputs']['independent']['sha256'],'correctedVerificationReceiptSha256':plan['inputs']['correctedReceipt']['sha256'],'primaryResultSha256':plan['inputs']['primary']['sha256'],'originalFailedGroupReceiptSha256':plan['inputs']['originalReceipt']['sha256'],'writerSha256':writer_sha,'publicationPlanSha256':plan['_sha'],'newPredicates':0,'newStatistics':0,'newLabels':0,'newMarketRequests':0,'canTrain':False,'canTrade':False,'canNotify':False,'executionCertified':False,'sourceAuthentication':False}
 return raw,encoded(receipt)

def main():
 ap=argparse.ArgumentParser();ap.add_argument('--publish',action='store_true');ap.add_argument('--review-approval',type=Path);ap.add_argument('--original-run-dir',type=Path);ap.add_argument('--verification-run-dir',type=Path);a=ap.parse_args()
 if not a.publish:print('Static projection preparation only; no action.');return 0
 assert all([a.review_approval,a.original_run_dir,a.verification_run_dir])
 planraw=(HERE/'publication-plan.json').read_bytes();p=json.loads(planraw);p['_sha']=sha(planraw);writer_sha=sha(Path(__file__).read_bytes());assert writer_sha==p['writerSha256']
 approval=json.loads(a.review_approval.read_bytes());assert approval['approvedByRoot'] is True and approval['approvedByIndependentReviewer'] is True
 assert approval['planSha256']==p['_sha'] and approval['writerSha256']==writer_sha and approval['authorizedRunId']==p['runId'] and approval['maximumGroups']==1
 for name in p['outputNames']:assert not (HERE/name).exists()
 written=[write_new('publication-claim.json',encoded({'runId':p['runId'],'planSha256':p['_sha'],'writerSha256':writer_sha,'automaticRetries':0}))];error=None
 try:
  original,_=read_pin(a.original_run_dir/'receipt.json',p['inputs']['originalReceipt']);result,rr=read_pin(a.original_run_dir/'result.json',p['inputs']['primary']);corrected,_=read_pin(a.verification_run_dir/'receipt.json',p['inputs']['correctedReceipt']);ind,_=read_pin(a.verification_run_dir/'independent.json',p['inputs']['independent'])
  copied,cr=read_pin(a.verification_run_dir/'result.json',p['inputs']['primary']);assert rr==cr
  assert original['effectiveExit']==corrected['effectiveExit']==corrected['businessExit']==1
  assert original['actualExecutionHead']==p['primarySourceHead'] and corrected['actualExecutionHead']==p['verifierSourceHead'] and original['runs'][0]['exit']==0 and original['runs'][1]['exit']==1
  assert original['sourceChanges']==original['inputChanges']==corrected['sourceChanges']==corrected['originalChanges']==[]
  assert ind['resultSha256']==sha(rr) and ind['planSha256']==p['originalPlanSha256'] and ind['status']=='differences-preserved' and ind['comparisonCount']==22724 and ind['differences']==p['expectedDifferences']
  assert [x['symbol'] for x in result['results']]==ALL
  timestamp=datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='milliseconds').replace('+00:00','Z');prepared=[]
  for symbol in CODES:
   stock=next(x for x in result['results'] if x['symbol']==symbol);assert len(stock['rows'])==500 and stock['inputAndLabelsMemoryUnchanged'] is True
   assert stock['transitions']==p['transitions'][symbol];assert len(stock['groups'])==5
   h5=next(h for h in stock['groups'] if h['horizon']==5)['byGroup'];assert {k:h5[k] for k in ['candidate-matched','removed-match']}==p['expectedH5'][symbol]
   raw,receipt=project(stock,result,ind,p,writer_sha,timestamp);prepared.extend([(symbol+'-result.json',raw),(symbol+'-independent.json',receipt)])
  overview={'schemaVersion':1,'scope':'all-four-original-primary-overview-not-whole-group-passed','allFourOriginalTransitions':copy.deepcopy(p['transitions']),'originalGroupExit':1,'correctedVerificationExit':1,'globalComparisonCount':22724,'globalDifferences':copy.deepcopy(ind['differences']),'publicSymbolCards':CODES,'isolatedSymbol':'600050','primaryResultSha256':sha(rr),'fourthAllGroupsAndMechanismsRemainInOriginalPrivateResult':True,'newCalculations':0,'conditionAcceptedByPublication':False}
  prepared.append(('all-four-summary.json',encoded(overview)))
  lines=['# 原48.b：均量替换中位量的有限实际研究','', '**原全组退出1、修正独验仍退出1。** 原JS完成，原独验先在argv guard失败；更正后22724次比较只有600050/432/atoms/distanceAtLeast2ATR一处差异，根因未定位，不称已证明浮点原因或对其它输入无害。所有state/transition/count/group未被原报告列为差异，不因此改称600050通过。','', '|证券|新增|移除|保留|未变不匹配|未知|公开范围|','|---|---:|---:|---:|---:|---:|---|']
  for symbol in ALL:
   t=p['transitions'][symbol];lines.append('|'+symbol+'|'+'|'.join(str(t[k]) for k in ['new-match','removed-match','retained-match','unchanged-nonmatch','unknown-preserved'])+'|'+('原分歧保留隔离，不出matched卡片' if symbol=='600050' else '仅本股无差异的原值投影')+'|')
  lines+=['','## 全部固定期限与组别','', '|证券|后续已供根数|组别|原标签n|涨/跌/平|均值%|中位数%|最小/最大%|超窗null|','|---|---:|---|---:|---|---:|---:|---|---:|']
  def number(x):return '—' if x is None else format(x,'.9g')
  for symbol in CODES:
   stock=next(x for x in result['results'] if x['symbol']==symbol)
   for h in stock['groups']:
    for g,x in h['byGroup'].items():lines.append('|'+symbol+'|'+str(h['horizon'])+'|'+g+'|'+str(x['n'])+'|'+str(x['up'])+'/'+str(x['down'])+'/'+str(x['flat'])+'|'+number(x['meanPct'])+'|'+number(x['medianPct'])+'|'+number(x['minPct'])+'/'+number(x['maxPct'])+'|'+str(x['labelStates'].get('beyond-provided-window',0))+'|')
  lines+=['','600276候选后5根13个原标签为8涨5跌；600519为10个、3涨7跌；601012为21个、9涨12跌。替换不等优化，仍有不利结果；不挑最好期限，不因删去匹配便称策略变好。','', '三股完整五期限六组与原机制关系照抄，未计算任何新统计/标签/谓词。600050全部五期限和2000行原机制分数/原子仍在b17c原私有结果保存，不删第四股。公开不复制OHLCV、原量分数或私有路径。','', '仅前20根量基准替换，原0.7/其他门禁不改；原基线9815、标签93bb及既有9844标签复用。数据已看过后提出，四股便利样本、窗口重叠，非OOS/因果/净收益/正式升级，源仍observed-unverified/private-research permission-pending。','', 'matched仅该股原报告无差异和公共投影身份，不代表全部研究、供应商认证或实际生产。本文新增签认0，不改原策略、权重、账户、通知、UI/registry/调度。']
  lines+=['','## 固定H5的反对证据（原值，不新计算）','']
  for symbol in CODES:
   h=p['expectedH5'][symbol];lines.append(symbol+'：候选组均值'+str(h['candidate-matched']['meanPct'])+'%，移除组均值'+str(h['removed-match']['meanPct'])+'%。')
  lines+=['','600519与601012的保留候选均值为负、移除组为正，本样本不支持“过滤后更好”；600276的正值不能被挑出来代表整体优化。上述均为未复权原价变描述、非独立样本，不是净收益或因果。']
  prepared.append(('PUBLIC_READOUT.md',('\n'.join(lines)+'\n').encode()))
  for name,raw in prepared:written.append(write_new(name,raw))
  assert sha((HERE/'publication-plan.json').read_bytes())==p['_sha'] and sha(Path(__file__).read_bytes())==writer_sha
  # Recheck existing original identities after projection; no writer touches them.
  for f,pin in [(a.original_run_dir/'receipt.json',p['inputs']['originalReceipt']),(a.original_run_dir/'result.json',p['inputs']['primary']),(a.verification_run_dir/'receipt.json',p['inputs']['correctedReceipt']),(a.verification_run_dir/'independent.json',p['inputs']['independent'])]:read_pin(f,pin)
 except Exception as exc:error={'type':type(exc).__name__,'message':'出版身份或合同校验失败；不改原结果，原受限运行日志另保。'}
 receipt={'schemaVersion':1,'operation':'copy-only-existing-volume-reference-projection','runId':p['runId'],'publicationPlanSha256':p['_sha'],'writerSha256':writer_sha,'files':written,'error':error,'exitCode':1 if error else 0,'newPredicateOrLabelOrStatisticalOrMarketComputations':0,'originalGroupExit':1,'correctedVerificationExit':1,'globalComparisonCount':22724,'globalDifferences':1,'automaticRetries':0,'canTrain':False,'canTrade':False,'canNotify':False}
 write_new('publication-execution-receipt.json',encoded(receipt));print(json.dumps({'exitCode':receipt['exitCode'],'files':written,'error':error},ensure_ascii=False));return receipt['exitCode']
if __name__=='__main__':raise SystemExit(main())
