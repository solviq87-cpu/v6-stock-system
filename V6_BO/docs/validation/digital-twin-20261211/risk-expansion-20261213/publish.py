"""One reviewed projection of existing results. No predicates, labels or market calls."""
from pathlib import Path
import argparse,copy,datetime,hashlib,json,os,stat
HERE=Path(__file__).resolve().parent
PLAN=HERE/'publication-plan.json'
CODES=['600276','600519']
NAMES=['乌云盖顶','上涨后射击之星','放量上影试盘','20日低点放量破位','放量长阴','缩量支撑企稳']
EXPECTED_SOURCE='9815f6dc691ff7929aa14b94c76806ee0267c079'
sha=lambda b:hashlib.sha256(b).hexdigest()
def encoded(x):return (json.dumps(x,ensure_ascii=False,indent=2,allow_nan=False)+'\n').encode()
def read_pin(path,pin,private=False):
 assert path.is_absolute()
 for at in [*reversed(path.parents),path]:assert not at.is_symlink()
 a=path.stat();assert stat.S_ISREG(a.st_mode) and a.st_size==pin['bytes'] and 0<a.st_size<=30*1024*1024
 if private:assert stat.S_IMODE(a.st_mode)==0o600
 raw=path.read_bytes();b=path.stat()
 assert (a.st_dev,a.st_ino,a.st_size,a.st_mtime_ns,a.st_ctime_ns)==(b.st_dev,b.st_ino,b.st_size,b.st_mtime_ns,b.st_ctime_ns)
 assert len(raw)==pin['bytes'] and sha(raw)==pin['sha256']
 return json.loads(raw),raw

def new_file(name,raw):
 assert Path(name).name==name
 fd=os.open(HERE/name,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
 try:
  with os.fdopen(fd,'wb',closefd=False) as f:f.write(raw);f.flush();os.fsync(fd)
 finally:os.close(fd)
 return {'name':name,'bytes':len(raw),'sha256':sha(raw)}

def iso(ms):return datetime.datetime.fromtimestamp(ms/1000,datetime.timezone.utc).isoformat(timespec='milliseconds').replace('+00:00','Z')

def project(symbol,result,case,manifestcase,ind,outer,plan,writer_sha,publication_time):
 source={**copy.deepcopy(result['source']),'status':'observed-unverified','volumeUnit':'shares','independentUniverseCoverage':False}
 assert source['symbol']==symbol and source['supplierFinalityConfirmed'] is False
 source['usagePermission']='private-research permission-pending; source purpose itself unconfirmed, no source activation or commercial certification'
 aggregate={'input':copy.deepcopy(result['input']),'sixDefinitionCounts':[{'id':s['id'],'counts':copy.deepcopy(s['counts'])} for s in result['summaries']],
  'labelReuse':copy.deepcopy(result['labelReuse']),'independentScope':{'predicateStateComparisons':case['predicateStateComparisons'],'groupComparisons':case['groupComparisons'],'differences':0,'absoluteNumericTolerance':ind['numericTolerance']['absolute']}}
 summaries=copy.deepcopy(result['summaries'])
 fields=[]
 def f(n,name,state,value):fields.append({'field':n,'name':name,'state':state,'value':value})
 f(1,'名称','observed',symbol+' · 原六种风险/支撑形态首次500根扩样')
 f(2,'目的','observed','复用原六项OHLCV定义研究有限风险/支撑条件与已存后续价变，不重算标签、不调阈值')
 f(3,'研究对象','observed',symbol+'；本份仅一只证券，不外推全市场')
 f(4,'数据来源','observed',source)
 f(5,'统计期间','observed',{'from':source['from'],'through':source['through']})
 f(6,'更新时间','observed',{'actualCalculatedAt':iso(result['observedAt']),'projectedAt':publication_time})
 f(7,'样本范围','observed','已有回执500根未复权日线；实际收到后逐前缀数学描述，非历史当时决策')
 f(8,'应有样本数','missing',None)
 f(9,'实际样本数','observed',{'bars':result['input']['bars'],'securities':result['input']['securities'],'predicateStatesCompared':case['predicateStateComparisons'],'stateHorizonGroupsCompared':case['groupComparisons']})
 f(10,'有效样本数','observed',result['labelReuse']['uniqueLabelStateCounts'])
 f(11,'排除样本','observed','本份不删原零值/null；原四股中的600050、601012因独验有差异继续隔离，不纳本次公开卡片')
 f(12,'缺失数据','missing','历史名册/状态、完整交易日覆盖、公司行为、原成交额、分钟路径、资金与用途许可未认证')
 f(13,'研究方法','observed','原三个聚合入口逐前缀各一次，仅消费六项原输出；内部其他原checks照常。独立Fraction从原回执核六条件和已存分组；本次出版只摘录原值')
 f(14,'计算口径','observed','直接复用原H=1/3/5/10/20后续第H个已提供观察的收盘价变；0重算标签。未复权价格变化，不是正式T+H、成交收益、总回报或含费用收益')
 f(15,'对照基准','observed','同股同窗matched/not_matched/insufficient_data的既存价变分布；非随机或独立市场基准')
 f(16,'公式及版本','observed',{'actualSourceCommit':result['sourceCommit'],'riskDriverSha256':plan['riskDriverSha256'],'originalPrivateResultSha256':manifestcase['actualResult']['sha256'],'inputReceiptSha256':source['inputReceiptSha256'],'independentVerifierSha256':ind['verifierSha256'],'independentReferenceSha256':ind['referenceSha256'],'originalLabelSourceCommit':result['labelReuse']['sourceCommit']})
 f(17,'当前结果','observed',aggregate)
 f(18,'历史分布','observed','正文summaries完整拷贝六项原定义×五期限×三态的原数值/日期/null及有限反方向观察；不重算、不择优')
 f(19,'统计不确定性','insufficient-samples','单股同窗、邻接及重叠样本相关；同一2461个已有可观察价变被六项条件复用，不是新增独立样本，不做因果、上涨概率或排名')
 f(20,'支持证据','observed',{'scope':'仅本股既存JS输出与独立Fraction的有限核对','predicateStateComparisons':case['predicateStateComparisons'],'groupComparisons':case['groupComparisons'],'differences':0,'independentResultSha256':plan['inputs']['independent']['sha256'],'independentOuterReceiptSha256':plan['inputs']['outer']['sha256']})
 f(21,'反对证据','observed',{'globalIndependentExit':ind['exitCode'],'globalDifferences':ind['totalDifferences'],'isolatedSecurities':['600050','601012'],'meaning':'原四股整体独验失败保留；本股零差异不能改称整体通过。各条件的零命中/负价变/小样本仍原样保存'})
 f(22,'未知部分','missing','供应商最终性/来源认证、真实PIT可知、全市场适配、可成交性、净成本和正式效果均未证明')
 f(23,'成功案例','not-applicable','未定义真实选股成功，不能把风险满足后的下跌或支撑满足后的上涨称为交易成功')
 f(24,'失败案例','not-applicable','正文保留反方向价格观察，不认证预测错误、实际失败交易或原四类正式样本')
 support5=next(s for s in summaries if s['id']=='pattern/support-stabilization')['horizons'][2]['byState']['matched']
 f(25,'通俗结论','observed','证券'+symbol+'：'+'；'.join(name+str(s['counts']['matched'])+'次' for name,s in zip(NAMES,summaries))+'。支撑候选后5个已提供观察中，可观察'+str(support5['n'])+'次：上涨'+str(support5['up'])+'次、下跌'+str(support5['down'])+'次、持平'+str(support5['flat'])+'次。仅为同窗价量条件与后续价变描述，不是上涨概率、风险预测或可成交收益。')
 f(26,'适用场景','observed','用于历史形态解释、比较同窗量价观察及回看反方向案例；保留来源、数值核验范围和不确定性')
 f(27,'不适用场景','not-applicable','正式策略/权重/门禁修改、实时交易通知、风险自动退出、生产认证、全市场行情分类或收益承诺')
 f(28,'已知局限','observed','firstKnownAt仍为原2026-12-12实际收到时间；没有补历史名称/ST。未复权且未检分红/公司行为；用途自身permission-pending，未认证许可')
 f(29,'后续验证','unrun','保留另外两股全部差异并交原owner研究边界；不得修阈值找绿。本次不自动重跑、优化或采用')
 f(30,'修订记录','observed',{'operation':'仅存量原值摘录与公共身份绑定，新增标签/谓词/市场/测试计算0','sourceResultSha256':manifestcase['actualResult']['sha256'],'projectionWriterSha256':writer_sha,'publicationPlanSha256':plan['_actualPlanSha256'],'globalIndependentStatus':ind['status']})
 body={'schemaVersion':1,'researchId':'DTL80-risk-'+symbol+'-20261213','classification':'post-receipt-six-existing-risk-definitions-reused-labels-single-stock-descriptive',
  'source':source,'aggregate':aggregate,'summaries':summaries,'calculatedAt':iso(result['observedAt']),'publishedAt':publication_time,'sourceCommit':result['sourceCommit'],
  'independentComparison':{'scope':'this-security-only-qualified-provided-OHLCV-and-stored-labels','predicateStateComparisons':case['predicateStateComparisons'],'groupComparisons':case['groupComparisons'],'differences':0,'globalIndependentExit':ind['exitCode'],'globalDifferences':ind['totalDifferences']},
  'displayContract':{'version':'qs-research-result-contract-v1','fields':fields},'independentMatureFormalEffectSamples':0,
  **{k:False for k in ['canTrade','canNotify','canTrain','rankingAuthorized','executionCertified','verifiedLive','productionWeightsChanged']}}
 body['resultFingerprint']=sha(json.dumps(body,ensure_ascii=False,sort_keys=True,separators=(',',':'),allow_nan=False).encode())
 raw=encoded(body);assert len(raw.decode())<131072
 # Direct-copy assertions are projection checks only, not statistical re-execution.
 reread=json.loads(raw);assert reread['summaries']==result['summaries'] and reread['aggregate']['labelReuse']==result['labelReuse']
 assert len(fields)==30 and [v['field'] for v in fields]==list(range(1,31))
 assert all(key not in raw.decode() for key in ['/workspace/','rawEvidence','requestUrl','raw-response-body'])
 receipt={'schemaVersion':1,'researchId':body['researchId'],'status':'matched','resultSha256':sha(raw),'resultBytes':len(raw),'resultFingerprint':body['resultFingerprint'],
  'sourceAuthentication':False,'executionCertified':False,'canTrade':False,'canNotify':False,'canTrain':False,
  'matchedScope':'only this stock stored JS/Fraction comparison and direct-copy public projection identity; not all four stocks or supplier authentication',
  'predicateStateComparisons':case['predicateStateComparisons'],'groupComparisons':case['groupComparisons'],'mismatchCount':0,
  'absoluteNumericTolerance':ind['numericTolerance']['absolute'],'independentPredicateComparisonScope':'fixed qualified supplied data only; not arbitrary invalid inputs or all versions',
  'globalIndependentExit':ind['exitCode'],'globalIndependentDifferences':ind['totalDifferences'],'independentResultSha256':plan['inputs']['independent']['sha256'],
  'independentManifestSha256':plan['inputs']['manifest']['sha256'],'independentOuterReceiptSha256':plan['inputs']['outer']['sha256'],
  'independentVerifierSha256':ind['verifierSha256'],'independentReferenceSha256':ind['referenceSha256'],'originalPrivateResultSha256':manifestcase['actualResult']['sha256'],
  'inputReceiptSha256':source['inputReceiptSha256'],'inputRawSha256':source['rawSha256'],'scriptSha256':writer_sha,'publicationPlanSha256':plan['_actualPlanSha256'],
  'projectedAt':publication_time,'newLabels':0,'newPredicateRuns':0,'newMarketAcquisitions':0,'newTests':0}
 return raw,encoded(receipt)

def main():
 ap=argparse.ArgumentParser();ap.add_argument('--publish',action='store_true');ap.add_argument('--review-approval',type=Path);ap.add_argument('--risk-root',type=Path);ap.add_argument('--independent-root',type=Path);ap.add_argument('--invocation-root',type=Path);ap.add_argument('--runtime-root',type=Path);args=ap.parse_args()
 if not args.publish:return print('Prepared projection tool only; new exact approval required. No action.')
 assert all([args.review_approval,args.risk_root,args.independent_root,args.invocation_root,args.runtime_root])
 planraw=PLAN.read_bytes();plan=json.loads(planraw);plan['_actualPlanSha256']=sha(planraw);writer_sha=sha(Path(__file__).read_bytes());assert writer_sha==plan['writerSha256']
 approval=json.loads(args.review_approval.read_bytes());assert approval['approvedByRoot'] is True and approval['approvedByIndependentReviewer'] is True
 assert approval['planSha256']==sha(planraw) and approval['writerSha256']==writer_sha and approval['authorizedRunId']==plan['runId'] and approval['maximumGroups']==1
 for n in plan['outputNames']:assert not (HERE/n).exists(),'O_EXCL publication output already exists'
 claim=new_file('publication-claim.json',encoded({'runId':plan['runId'],'planSha256':sha(planraw),'writerSha256':writer_sha,'attempts':1,'automaticRetries':0}))
 written=[claim];error=None
 try:
  ind,ir=read_pin(args.independent_root/'independent.json',plan['inputs']['independent'],True)
  manifest,mr=read_pin(args.independent_root/'manifest.json',plan['inputs']['manifest'],True)
  outer,_=read_pin(args.invocation_root/'receipt.json',plan['inputs']['outer'],True)
  group,_=read_pin(args.risk_root/'execution-receipt.json',plan['inputs']['nodeGroup'],True)
  assert ind['exitCode']==outer['effectiveExit']==outer['businessExit']==1 and ind['totalDifferences']==178 and not ind['error'] and not ind['sourceChanges']
  assert outer['resultSha256']==sha(ir) and ind['manifestSha256']==sha(mr) and ind['verifierSha256']==plan['independentVerifierSha256']
  assert group['sourceCommit']==manifest['actualNodeSourceCommit']==EXPECTED_SOURCE and group['automaticRetries']==0
  timestamp=datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='milliseconds').replace('+00:00','Z')
  projected=[]
  for symbol in CODES:
   pin=plan['inputs']['stocks'][symbol];result,_=read_pin(args.risk_root/symbol/'result.json',pin['result'],True);runtime,_=read_pin(args.runtime_root/(symbol+'.json'),pin['runtime'],True)
   case=next(x for x in ind['cases'] if x['symbol']==symbol);mc=next(x for x in manifest['cases'] if x['symbol']==symbol)
   assert case['differences']==[] and case['predicateStateComparisons']==3000 and case['groupComparisons']==90
   assert result['sourceCommit']==EXPECTED_SOURCE and result['source']['symbol']==runtime['stock']['symbol']==symbol
   assert mc['actualResult']['sha256']==pin['result']['sha256'] and case['originalInputSha256']==result['source']['inputReceiptSha256']==pin['runtime']['sha256']
   assert runtime['retrievedAt']==result['source']['firstKnownAt'] and runtime['rawHash']==result['source']['rawSha256'] and runtime['status']=='observed-unverified' and runtime['researchOnly'] is True
   assert case['originalLabelSha256']==result['labelReuse']['sourceResultSha256'] and result['newPriceLabelCalculations']==0
   assert len(result['summaries'])==6 and all(len(s['horizons'])==5 for s in result['summaries'])
   body,receipt=project(symbol,result,case,mc,ind,outer,plan,writer_sha,timestamp)
   projected.extend([(symbol+'-result.json',body),(symbol+'-independent.json',receipt)])
  lines=['# 原六种风险形态四股扩样：限定出版','', '仅600276、600519进入本次公开结果；每股3000个三态、90个状态期限组与原独立Fraction核对为0差异。','', '**四股整体独验仍exit1，共178条差异**：600050原123条（其中6个状态）、601012原55条（其中1个状态）。全部失败保留并隔离；未用本两股零差异改写整体结果，也未判定这些差异是生产策略故障。','', '|证券|原六形态满足次数（依次）|独验状态/组|本次处理|','|---|---|---|---|']
  for symbol in CODES:
   body=json.loads(next(raw for name,raw in projected if name==symbol+'-result.json'))
   lines.append('|'+symbol+'|'+' / '.join(str(s['counts']['matched']) for s in body['summaries'])+'|3000 / 90，0差异|有限公共原值投影|')
  lines+=['','六定义依次：'+ '、'.join(NAMES)+'。正文保留六项完整三态×五期限分布、零/null/负值、原满足日期与有限反方向价变观察。','', '仅摘录已保存结果及身份；本次新增谓词、标签、市场、训练、测试计算均0。首次可知仍为2026-12-12实际收件，计算版本9815f6dc；原价变标签源93bb，未重算。500行是已提供观察，不认证连续交易日；同标签跨条件/期限重叠，不是独立样本。','', '所有价格变化未复权、未含费用或分红、公司行为未认证，不能称可成交收益、真实失败交易或历史当时判断。Tencent原用途private-research permission-pending保持，来源未独立认证；不提供分钟路径/全市场/正式策略/通知/账户权限。','', '本份matched回执仅指该股原JS/Fraction有限比较与公共正文身份，绝非四股全绿、供应商认证或政策准入。未改registry/UI/core/原实验文件；已有阅读器是否接线由主线另做。','', '独验结果SHA：'+plan['inputs']['independent']['sha256']+'；独验脚本SHA：'+ind['verifierSha256']+'；独验外层回执SHA：'+plan['inputs']['outer']['sha256']+'。','']
  projected.append(('READOUT.md','\n'.join(lines).encode()))
  for name,raw in projected:written.append(new_file(name,raw))
  assert sha(PLAN.read_bytes())==plan['_actualPlanSha256'] and sha(Path(__file__).read_bytes())==writer_sha
 except Exception as exc:error={'type':type(exc).__name__,'message':str(exc)[:500]}
 receipt={'schemaVersion':1,'operation':'existing-values-public-projection-only','runId':plan['runId'],'publicationPlanSha256':plan['_actualPlanSha256'],'writerSha256':writer_sha,'files':written,'error':error,'exitCode':1 if error else 0,'automaticRetries':0,'newMarketOrPredicateOrLabelOrTestCalculations':0,'globalIndependentExit':1,'globalDifferences':178,'canTrade':False,'canNotify':False}
 new_file('publication-execution-receipt.json',encoded(receipt));print(json.dumps({'exitCode':receipt['exitCode'],'files':written,'error':error},ensure_ascii=False));return receipt['exitCode']
if __name__=='__main__':raise SystemExit(main() or 0)
