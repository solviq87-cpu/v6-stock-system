"""COPY ONLY saved chronic-underwater results into a safe Chinese readout.
No original API, trace, predicate, statistics function, labels or oracle execute.
"""
from pathlib import Path
import hashlib,json,sys
HERE=Path(__file__).resolve().parent
EXPECTED={
 'result.json':{'bytes':1602868,'sha256':'85c718934b438453dad31fda9cdc07a03f6d1ab22920eb1039b7cdeb3001b24a'},
 'independent.json':{'bytes':1072,'sha256':'01dd47a438a7eaaa4825c5914655c2acfb516a89a692cae13e254aab4c17a1c6'},
 'receipt.json':{'bytes':2744,'sha256':'6e1796d78b702e8e1caf5b7ca0e4cad07c0fdc6ce650de17667e990351b04686'}}
HEAD='e3f574f93d89daac4e6b1b5c36caf055364fb58e'
PLAN='9bf0d7daa1bb3dd49ab7c73c91768644c77f534ad7772a100dffb1f70a004249'
sha=lambda b:hashlib.sha256(b).hexdigest()
def load(p,pin=None):
 b=p.read_bytes()
 if pin:assert len(b)==pin['bytes'] and sha(b)==pin['sha256']
 return json.loads(b),b
def safe_row(row):return None if row is None else {k:v for k,v in row.items() if k!='volumeReference'}
def group_name(g):
 if g=='insufficient-prior20-or-volume':return '前20量或量资格不足'
 a,b=g.split('-volume-')
 return {'underwater-up':'水下且当根回升','underwater-flat':'水下且当根平收','underwater-down':'水下且当根下跌','at-window-peak':'窗口峰值处/已恢复'}[a]+'；量'+{'below':'低于','equal':'等于','above':'高于'}[b]+'前20均量'
def number(v):return '未知' if v is None else str(v)
def main():
 if len(sys.argv)!=2:raise ValueError('one existing completed owner-result directory required')
 source=Path(sys.argv[1]);original={};before={}
 for n,pin in EXPECTED.items():original[n],b=load(source/n,pin);before[n]=sha(b)
 result=original['result.json'];ind=original['independent.json'];receipt=original['receipt.json']
 assert result['sourceCommit']==ind['sourceCommit']==receipt['sourceCommit']==HEAD
 assert result['planSha256']==ind['planSha256']==receipt['planSha256']==PLAN
 assert ind['actualResultSha256']==EXPECTED['result.json']['sha256'] and ind['status']=='verified' and ind['comparisonCount']==37296 and ind['differences']==[] and ind['sourceChanges']==[]
 assert receipt['effectiveExit']==0 and receipt['sourceOrInputChanges']==[] and receipt['attempts']==1 and receipt['automaticRetries']==0
 assert len(receipt['runs'])==2 and all(r['exit']==0 and r['timedOut'] is False for r in receipt['runs'])
 assert result['priceLabelsRecomputed']==result['old600000Calls']==result['originalFivePatternCalls']==result['originalSixRiskCalls']==result['evaluateOneCalls']==result['newMarketRequests']==0
 frozen_files={}
 for name in ['consumer.cjs','independent.py','plan.json','README.md']:
  b=(HERE/name).read_bytes();frozen_files[name]={'bytes':len(b),'sha256':sha(b)}
 assert frozen_files['plan.json']['sha256']==PLAN
 groups=result['groups'];assert len(groups)==13 and 'all' not in groups and result['horizons']==[1,3,5,10,20]
 cases=[]
 for c in result['cases']:
  assert c['labelReuse']['states']=={'available-provided-observation':2461,'beyond-provided-window':39}
  assert len(c['horizons'])==5 and all(list(h['byGroup'])==groups for h in c['horizons'])
  recent={k:v for k,v in c['recentSlice'].items() if k!='terminalState'};recent['terminalState']=safe_row(c['recentSlice']['terminalState'])
  cases.append({'symbol':c['symbol'],'source':c['source'],'pathSummary':c['pathSummary'],'episodes':c['episodes'],'leftBoundary':c['leftBoundary'],'rightBoundary':c['rightBoundary'],'originalWholeWindowCheck':c['originalWholeWindowCheck'],'recentSlice':recent,'recentRows':[safe_row(row)for row in c['rows'] if row['date']>=c['recentSlice']['requestedFrom']],'horizons':c['horizons'],'labelReuse':c['labelReuse'],'inputAndLabelMemoryUnchanged':c['inputAndLabelMemoryUnchanged']})
 public={'schemaVersion':1,'title':'四股窗口水下路径、未恢复回升与量关系：实际有限观察','classification':result['classification'],'methodId':result['methodId'],'calculationSourceCommit':HEAD,'calculationPlanSha256':PLAN,'originalInputBindings':[{'role':n,**pin}for n,pin in EXPECTED.items()],'frozenSourceBindings':frozen_files,'readoutGenerator':{'basename':Path(__file__).name,'sha256':sha(Path(__file__).read_bytes())},'copyRules':{'source':'exact completed result bytes, all 13 groups x 5 horizons x 4 symbols copied unchanged','removed':['raw OHLC rows not copied','volumeReference specific share totals/means removed from recent row projections','private paths and approval contents not copied'],'newStatistics':0,'newTraceCalls':0,'newLabels':0,'newModels':0,'newTestsOrExperiments':0},'execution':{k:receipt[k] for k in ['runId','sourceCommit','startedAt','finishedAt','runs','effectiveExit','sourceOrInputChanges','wholeSeconds','attempts','automaticRetries','newPriceLabels','old600000Calls','newMarketRequests','resourceScope']},'independent':ind,'originalPrimaryIndependentVerifiedFlag':result['independentVerified'],'primaryFlagMeaning':'Original primary wrote pending false before independent phase; later independent is preserved separately, never rewriting that original file.','groups':groups,'groupChineseLabels':{g:group_name(g)for g in groups},'horizons':result['horizons'],'cases':cases,'limitations':result['limitations'],'labelMeaning':result['labelMeaning'],'flags':result['flags'],'globalLabelContext':{'oldAvailableLabels':9844,'oldBeyondProvidedNulls':156,'source':'inherited four x 2461/39 frozen label contract; not a newly calculated label set','priceLabelsRecomputed':0},'interpretation':['本组观测报价相对窗口内已见高点的位置与量关系；水下不是已认证经济亏损或市场状态。','水下回升与量低于前20均量之后仍有上涨、下跌和负尾，不能认回升已恢复、缩量必涨或必跌。','600519该组H5均值虽正，中位数略负且57涨57跌；不能只看平均值选赢家。','当前四股便利样本、多个重叠期限及复用标签不是独立样本，不作因果、OOS或统计优势推断。'],'condition14aAccepted':False,'condition14bAccepted':False,'acceptanceDelta':0}
 # Static privacy boundary: reject forbidden DATA KEYS, not explanatory prose.
 def inspect(x):
  if isinstance(x,dict):
   assert not set(x).intersection({'open','high','low','close','volume','volumeReference','totalPriorShares','meanPriorShares','inputPath','labelPath','outputRoot','approval'})
   for v in x.values():inspect(v)
  elif isinstance(x,list):
   for v in x:inspect(v)
 inspect(public);encoded=json.dumps(public,ensure_ascii=False,indent=2,allow_nan=False)+'\n';assert '/workspace/' not in encoded and '/tmp/' not in encoded
 lines=['# 四股窗口水下路径、未恢复回升与量关系：实际有限观察','',
 '本次唯一组已完成，主程序与独验均exit0，37,296项独立比较0差异、来源0变化。UTC '+receipt['startedAt']+' 至 '+receipt['finishedAt']+'；原总耗时'+str(receipt['wholeSeconds'])+'秒。下文只复制已有结果，没有重跑原API、状态追踪、统计、标签或测试。','',
 '**科学范围：**这是不复权报价相对“窗口内已见收盘高点”的水下路径。公司行为未知，潜在除权价差不能当经济亏损、真实慢跌或策略退化；水下状态不是市场状态。时长只称已提供观察条数，后H价变不是已认证T+H或可成交净收益。','',
 '## 窗口内事实','',
 '|证券|原范围|末端仍水下的提供条数|最长水下条数|窗口最大报价回撤%|','|---|---|---:|---:|---:|']
 for c in cases:
  s=c['pathSummary'];lines.append('|'+c['symbol']+'|'+c['source']['from']+'至'+c['source']['through']+'|'+str(s['ongoingUnderwaterObservedBars'])+'|'+str(s['maxUnderwaterObservedBars'])+'|'+str(s['maxDrawdownPct'])+'|')
 lines+=['','四股均到原窗口末根仍未恢复，但这不是已实现损失或永久不恢复。窗口起点只是锚：更早真实高点未知，不能补窗口前时长；未结束的末段为右截断，不能填未来恢复日期。完整已完成/未完成episode与原整窗核对保存在[readout.json](readout.json)。','',
 '## 回升仍在水下、且量低于前20均量：H5观察','',
 '这里只选这一预先冻结问题说明结果含义，不作为排名；**全部13组、全部H1/3/5/10/20原值在后表及JSON中保留，没有all组**。均量排除当根；等量不算萎缩，平收不算回升。H5是后5个已提供观察值，非认证交易日T+5。','',
 '|证券|组行数|标签n|涨/跌/平|超窗null|原均值%|原中位数%|原最小/最大%|','|---|---:|---:|---|---:|---:|---:|---|']
 for c in cases:
  g=next(h for h in c['horizons'] if h['horizon']==5)['byGroup']['underwater-up-volume-below'];lines.append('|'+c['symbol']+'|'+str(g['formationRows'])+'|'+str(g['n'])+'|'+str(g['up'])+'/'+str(g['down'])+'/'+str(g['flat'])+'|'+str(g['labelStates'].get('beyond-provided-window',0))+'|'+number(g['meanPct'])+'|'+number(g['medianPct'])+'|'+number(g['minPct'])+'/'+number(g['maxPct'])+'|')
 lines+=['','该条件后没有统一方向：600050、600276、601012的原H5均值为负；600519虽均值为正，中位数-0.011523121784851043%，且57涨57跌。四股都有明显负尾，不能把“当根回升”认作已恢复，也不能据此说量萎缩有独立预测力或策略优势。不是从有利期限挑选结论。','',
 '## 近期有限事实：2026年12月1日至原末根','',
 '|证券|实际起止日|提供条数|末行方向|末行量关系|末行仍水下|末行水下条数|','|---|---|---:|---|---|---|---:|']
 for c in cases:
  q=c['recentSlice'];t=q['terminalState'];lines.append('|'+c['symbol']+'|'+str(q['actualFrom'])+'至'+str(q['actualThrough'])+'|'+str(q['providedRows'])+'|'+({'up':'回升','down':'下跌','flat':'平收','unknown':'未知'}[t['closeDirection']] if t else '未知')+'|'+({'below':'低于前20均量','equal':'等于前20均量','above':'高于前20均量','unknown':'未知'}[t['volumeRelation']] if t else '未知')+'|'+('是' if t and t['underwater'] else '否' if t else '未知')+'|'+str(t['underwaterObservedBars'] if t else None)+'|')
 lines+=['','每股这一切片均为原提供的9根，来自同一次trace的已冻结分类，不另扫描、不重算后效。下表保留近期全部组计数，包括0；JSON另保9根安全状态（不含价格或具体股份量）。这是四股近期事实，不是近期A股健康或全市场赚钱效应。','',
 '|近期组|600050|600276|600519|601012|','|---|---:|---:|---:|---:|']
 for group in groups:lines.append('|'+group_name(group)+'|'+'|'.join(str(c['recentSlice']['groupCounts'][group])for c in cases)+'|')
 lines+=['','## 全部五期限、全部分组原值','',
 'n只计原后效已存在的标签；资格不足也保留标签观察，不因此变成策略信号。空组n=0及统计未知保留，窗口外null不补0。各组沿同一归档和重叠后效多次描述，不能相加当独立样本。','',
 '|证券|后H提供根数|组|组行数|n|涨/跌/平|超窗null|均值%|中位数%|最小/最大%|','|---|---:|---|---:|---:|---|---:|---:|---:|---|']
 for c in cases:
  for h in c['horizons']:
   for group,g in h['byGroup'].items():lines.append('|'+c['symbol']+'|'+str(h['horizon'])+'|'+group_name(group)+'|'+str(g['formationRows'])+'|'+str(g['n'])+'|'+str(g['up'])+'/'+str(g['down'])+'/'+str(g['flat'])+'|'+str(g['labelStates'].get('beyond-provided-window',0))+'|'+number(g['meanPct'])+'|'+number(g['medianPct'])+'|'+number(g['minPct'])+'/'+number(g['maxPct'])+'|')
 lines+=['','## 证据、用途与未完成部分','',
 '原计算源码 `'+HEAD+'`，plan SHA `'+PLAN+'`。原result SHA `'+EXPECTED['result.json']['sha256']+'`；独验SHA `'+EXPECTED['independent.json']['sha256']+'`；实际receipt SHA `'+EXPECTED['receipt.json']['sha256']+'`。每股原runtime/raw/labels身份、收件时钟和全部来源绑定见JSON。原primary写出时independentVerified=false只表示当时尚未独验，原文件不改；本报告另保随后实际独验verified及原37,296比较。','',
 '本组只新做四股报价路径/量关系的有限问题：原OHLC整窗4次核对，旧五形态/六风险/evaluateOne/旧600000均0调用；9844个已存可用标签与156个原超窗null复用，0标签重算、0采集、0训练、0费用。原失败研究及原件均未改。','',
 '可以用于解释：回升未必恢复、量萎缩与负尾能够共存、什么仍未知。不能用于订单、仓位、正式策略权重、自动学习或生产晋级。许可permission-pending、历史首次可知/供应商最终性、公司行为/复权及完整日历未知保持原样，不将迟收到件倒填为历史当时已知。','',
 '没有群体市场赚钱效应的连续证据，也没有正式重复推荐的冻结身份/时点与失效归因。14.a全句和14.b仍不签；更不能从单股观察推出市场普遍结论、因果、样本外或统计优势。成果可沿既有30字段卡另作copy-only消费接线，本生成器未改消费者、索引或台账。','',
 '本次出版只是原值复制和中文解释，所有canTrade/canNotify/canTrain/autoPromotion/productionApproved均false。未运行任何新研究/统计/测试。']
 text='\n'.join(lines)+'\n';assert '/workspace/' not in text
 for n,h in before.items():assert sha((source/n).read_bytes())==h
 for n,pin in frozen_files.items():assert sha((HERE/n).read_bytes())==pin['sha256']
 for name,body in [('readout.json',encoded),('READOUT.md',text)]:
  with (HERE/name).open('x',encoding='utf-8') as f:f.write(body)
 print(json.dumps({'copyOnly':True,'files':[{'basename':n,'bytes':(HERE/n).stat().st_size,'sha256':sha((HERE/n).read_bytes())}for n in ['readout.json','READOUT.md']],'newStudyRuns':0,'newStatisticCalculations':0}))
if __name__=='__main__':main()
