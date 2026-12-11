#!/usr/bin/env python3
"""原46/48/49：四个固定反事实变体，原baseline/600标签只读复用。"""
from pathlib import Path
from fractions import Fraction as F
import argparse,ast,datetime,gzip,hashlib,importlib.util,json,os,subprocess,sys
HERE=Path(__file__).resolve().parent;ROOT=HERE.parents[3];BASE='35d289dbe65d01bbe082d6e9d2a1dcce553aa0b9';OLD='e257e79d525850870e95394773878f25aa30858e';LABEL_COMMIT='4b720cbb05ad31382294d5c7184acb12a43e3665'
CHILD=HERE/'native-subcondition-ablation.cjs';WRAPPER=ROOT/'V6_BO/tests/helpers/deny-network-connect.py';HELPER=HERE/'risk-pattern-window.py';SOURCE=ROOT/'docs/validation/fayo-intelligence-quality-20261130/live-intake/archive/000001.json.gz'
IDS=['research/drop-volume-gate','research/drop-peak-gate','research/glue-drop-close-gate','research/glue-drop-spread-gate'];PARENTS=['fourteen/volume-left-peak']*2+['fourteen/ma-glue-break']*2;NAMES=['移除量比门槛，只保留过峰','移除过峰条件，只保留量比','移除均线上方条件，只保留粘合','移除粘合门槛，只保留均线上方'];HS=[1,3,5,10,20];ABS_TOL=1e-10
spec=importlib.util.spec_from_file_location('dtl_reused_bounded_runner',HELPER);bounded=importlib.util.module_from_spec(spec);spec.loader.exec_module(bounded)
def sha(b):return hashlib.sha256(b).hexdigest()
def ident(p):
 b=p.read_bytes();return {'path':str(p.relative_to(ROOT)),'sha256':sha(b),'bytes':len(b)}
def dump(p,d):
 with p.open('x',encoding='utf8') as f:json.dump(d,f,ensure_ascii=False,indent=2);f.write('\n')
def target(run,s):return HERE/f'native-subcondition-ablation-{run}-{s}.json'
def baseline():return json.loads((HERE/'native-pattern-window-baseline-result.json').read_text())
def labels():return json.loads((HERE/'pattern-window-baseline-public.json').read_text())
def files():
 return [HERE/n for n in ['native-pattern-window-baseline-result.json','native-pattern-window-baseline-plan.json','native-pattern-window-baseline-independent.json','native-pattern-window-baseline-run-receipt.json','pattern-window-baseline-public.json']]+[SOURCE,ROOT/'V6_BO/myrules.js',ROOT/'V6_BO/analysis.js',ROOT/'V6_BO/src/core/native-pattern-receipt.js',HELPER,WRAPPER,CHILD,Path(__file__)]
def fstats(v):
 v=sorted(F(str(x)) for x in v);n=len(v);return {'n':n,'up':sum(x>0 for x in v),'down':sum(x<0 for x in v),'flat':sum(x==0 for x in v),'meanPct':sum(v,F(0))/n if n else None,'medianPct':(v[n//2] if n%2 else (v[n//2-1]+v[n//2])/2) if n else None,'minPct':v[0] if n else None,'maxPct':v[-1] if n else None}
def independent(run):
 out=target(run,'independent');assert not out.exists(),'independent calculation already exists; no rerun'
 p=json.loads(target(run,'plan').read_text());r=json.loads(target(run,'result').read_text());a=r['actual'];old=baseline();labs=labels();bars=json.loads(gzip.decompress(SOURCE.read_bytes()),parse_float=F)['data']['bars'];diffs=[];expect=[]
 for i,b in enumerate(bars):
  states=[];row=a['rows'][i];assert row['date']==b['date'] and row['sourceFirstKnownAt']==1796043917596
  for j,(id,parent) in enumerate(zip(IDS,PARENTS)):
   bs=next(x for x in old['rows'][i]['patterns'] if x['id']==parent)['status'];state='unknown'
   if bs!='unknown':
    if j==0:ok=F(b['close'])>max(F(x['high']) for x in bars[i-60:i])
    if j==1:ok=F(b['volume'])/F(bars[i-1]['volume'])>=F('1.8')
    if j in [2,3]:
     means=[sum((F(x['close']) for x in bars[i-n+1:i+1]),F(0))/n for n in [5,10,20]];mx=max(means);mn=min(means);ok=(mx-mn)/mn*100<5 if j==2 else F(b['close'])>mx
    state='pass' if ok else 'fail'
   transition='unknown-preserved' if state=='unknown' else ('retained-match' if state=='pass' else 'lost-match') if bs=='pass' else ('new-match' if state=='pass' else 'unchanged-fail')
   states.append({'status':state,'transition':transition});v=row['variants'][j]
   if v['id']!=id or v['baselineId']!=parent or v['baselineStatus']!=bs or v['status']!=state or v['transition']!=transition:diffs.append({'type':'variant-state-or-transition','date':b['date'],'id':id,'expected':states[-1],'actual':{k:v[k] for k in ['status','transition']}})
  expect.append(states)
 selectors={'pass':lambda v:v['status']=='pass','fail':lambda v:v['status']=='fail','unknown':lambda v:v['status']=='unknown','newMatch':lambda v:v['transition']=='new-match','notNewKnown':lambda v:v['status']!='unknown' and v['transition']!='new-match'}
 for j,s in enumerate(a['summaries']):
  for state in ['pass','fail','unknown']:
   n=sum(x[j]['status']==state for x in expect)
   if s['counts'][state]!=n:diffs.append({'type':'count','id':IDS[j],'state':state,'expected':n,'actual':s['counts'][state]})
  for tr in ['new-match','retained-match','unchanged-fail','unknown-preserved','lost-match']:
   n=sum(x[j]['transition']==tr for x in expect)
   if s['transitions'][tr]!=n:diffs.append({'type':'transition-count','id':IDS[j],'transition':tr,'expected':n,'actual':s['transitions'][tr]})
  for hg in s['groups']:
   h=hg['horizon']
   for key,pred in selectors.items():
    ls=[labs['rows'][i]['labels'][HS.index(h)] for i,x in enumerate(expect) if pred(x[j])];counts={}
    for l in ls:counts[l['state']]=counts.get(l['state'],0)+1
    g=hg['byGroup'][key]
    if g['formationRows']!=len(ls) or g['labelStates']!=counts:diffs.append({'type':'group-label-count','id':IDS[j],'horizon':h,'group':key})
    for field,value in fstats([l['priceChangePct'] for l in ls if l['state']=='available-price-change']).items():
     got=g[field];ok=got is None if value is None else (got==value if field in ['n','up','down','flat'] else isinstance(got,(int,float)) and abs(float(value)-got)<=ABS_TOL)
     if not ok:diffs.append({'type':'descriptive-statistic','id':IDS[j],'horizon':h,'group':key,'field':field,'expected':str(value),'actual':got})
 result={'schemaVersion':1,'operation':'one-independent-Fraction-variant-verification-not-baseline-replay','methodId':p['methodId'],'runId':run,'state':'matched' if not diffs else 'differences-preserved','resultSha256':sha(target(run,'result').read_bytes()),'planSha256':sha(target(run,'plan').read_bytes()),'variantStateComparisons':480,'eligibleVariantComparisons':238,'unknownMaskComparisons':242,'descriptiveGroupsCompared':100,'differences':diffs,'absoluteNumericTolerancePercentagePoints':ABS_TOL,'relativeToleranceUsed':False,'predicatesAndCountsExact':True,'baselineEvaluationsRerun':0,'newPriceLabelsComputed':0,'newIndependentFormalEffectSamples':0};dump(out,result);print(json.dumps({'state':result['state'],'differences':len(diffs),'variantStateComparisons':480,'baselineEvaluationsRerun':0,'newPriceLabelsComputed':0},ensure_ascii=False))
 if diffs:sys.exit(1)
def render(p,r,ind,old):
 a=r.get('actual') or {};out=['# 原46/48/49：去掉一个条件，会改变哪些日线判断？','','本组是4个固定研究反事实，不是原策略判断、参数升级或收益排名。独立复核状态：**'+(ind or {}).get('state','未运行')+'**；差异'+str(len((ind or {}).get('differences',[])))+'条。失败与零增量均保留，没有调阈值、容差或重跑。沿[原共享#168]('+p['ledger']+')，不新增专项。','','原120根600000腾讯未复权归档，2026-06-05至11-30；原收件时间1796043917596保留。所有判断为收件后数学重建，不能把当时尚未取得的资料当成历史信号。原baseline来自e257结果：倍量过左峰0/59/61、均线粘合32/28/60（通过/未通过/未知）。原baseline及旧5目标函数没有再次调用，统计按原JSON引用。','','## 四个变体与资格','','|研究变体|原通过|新通过|新增匹配|保留匹配|未变失败|保留未知|失去原匹配|','|---|---:|---:|---:|---:|---:|---:|---:|']
 for name,s in zip(NAMES,a.get('summaries',[])):
  base=next(x for x in old['summaries'] if x['id']==s['baselineId']);t=s['transitions'];out.append('|%s|%s|%s|%s|%s|%s|%s|%s|'%(name,base['counts']['pass'],s['counts']['pass'],t['new-match'],t['retained-match'],t['unchanged-fail'],t['unknown-preserved'],t['lost-match']))
 out+=['','V1：去量比门槛，仅close严格高于不含当日的前60根high最大值。V2：去价格过峰，仅当日volume/前日volume≥1.8。G1：去均线上方，仅MA5/10/20离散百分比严格<5。G2：去离散门槛，仅close严格高于三均线最大值。两项同时全去掉、不同比例/均线窗口搜索都未执行。','','V变体只沿原59个可判日期、61未知；G变体只沿原60个可判日期、60未知。没有用较短内层均线窗口解除原60/61输入和首根pct缺失门禁。资格未知继续未知，不因去条件而扩张暖启动或补资料。保留子条件优先用原observed快照；原档仅补被旧公开投影省略的close/前60high数值，不重新调用正式规则。','','## 五期限完整描述','','下表全部4×5期都报告。正负只表示原未复权收盘价变化，非成交收益。新增群体、未新增可判群体、未知的完整数量及上下平/分布在result；本表给变体通过群体及新增群体的成熟数量与均值。原通过均值为旧结果原样引用，不重新计算；原样本0时不填0或计算虚假改善率。','','|变体|期限|原通过成熟n/均值%|新通过成熟n/均值%/中位数%|新增成熟n/均值%|新通过未成熟标签|','|---|---:|---|---|---|---:|']
 def number(x):return '无可用样本' if x is None else '%.6f'%x
 for name,s in zip(NAMES,a.get('summaries',[])):
  base=next(x for x in old['summaries'] if x['id']==s['baselineId'])
  for g in s['groups']:
   h=g['horizon'];b=next(x for x in base['groups'] if x['horizon']==h)['byPatternState']['pass'];v=g['byGroup']['pass'];new=g['byGroup']['newMatch'];out.append('|%s|T+%s|%s/%s|%s/%s/%s|%s/%s|%s|'%(name,h,b['n'],number(b['meanPct']),v['n'],number(v['meanPct']),number(v['medianPct']),new['n'],number(new['meanPct']),v['labelStates'].get('immature-at-archive-cutoff',0)))
 out+=['','不能把去条件后新增的日期与原不同日期群体的均值差称“改善”或独立因果价值。无新增/零通过是这个原单股后验窗口的结果，不证明因子无效。全部4个相关试验预先固定，没有筛选最好者；同股票/相邻标签和同OHLCV是共同证据族，不是4份独立研究或新增600个成熟样本。','','## 数据范围与未完成边界','','只涉及原价量子条件（原46/48局部、原49价量有限覆盖）。资金、板块、新闻、基本面、技术形态外资料与历史经验的独立增量缺证，标不可评，不用0冒充。没有市场状态分层、完整四类正式样本、时间外/样本外、滚动验证或多重试验校正，不能把本组作为正式优化、因果、策略生存或统计优势验收。','','[QS1017量价计划](https://github.com/solviq87-cpu/v6-stock-system/blob/b69d00802ce7bd4252337aaf272c0163e774e1da/docs/research/qs-price-volume-20261211/plan.json)固定最后21根20对price_volume_corr20同期相关，本组不计算其相关/分布，也不将其结果当独立证据；该PR仍按open/draft原身份引用。','','原Node组退出%s/%.6f秒/退出后wait4 RSS %s KiB；独立Fraction组按原计划只执行一次。精确谓词/计数严格比较；数值统计容差仅绝对1e-10个百分点，无相对容差。内核禁网、Node old-space256MiB/Python地址空间256MiB、各15秒外层/CPU5秒/core0。'%(r['exitCode'],r['elapsedSecondsWholeChild'],r['postExitRusage']['maxRssKiB']),'','原baseline/输入/标签/源码Git和SHA、工具、原stdout/stderr/退出及独立差异存plan/result/receipt。公开无原价或私密资料；正式训练/交易/通知/独立成熟效果样本均0，未改formal/core/UI/registry/rootdocs或生产。原C/QS/D/A/OPS责任保持；本地Git不代远端持久化或永久免费运行。','','```bash','python V6_BO/docs/validation/digital-twin-20261211/native-subcondition-ablation.py --check '+p['runId'],'```','','此check只核已保存哈希、Git、stdout、原baseline/标签引用、独立回执和中文，不执行Node、Fraction核算、旧形态、baseline或新标签。','']
 return '\n'.join(out)
def run(run):
 assert subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip()==BASE
 outputs=[target(run,s) for s in ['plan','result','independent','independent-run','run-receipt']];doc=HERE/f'native-subcondition-ablation-{run}.md';assert not any(x.exists() for x in outputs+[doc]),'run-id exists; do not overwrite/retry'
 bindings=[ident(p) for p in files()];old=baseline();assert [s['counts'] for s in old['summaries']]==[{'pass':0,'fail':59,'unknown':61},{'pass':32,'fail':28,'unknown':60}]
 for name,commit in [('native-pattern-window-baseline-result.json',OLD),('native-pattern-window-baseline-plan.json',OLD),('native-pattern-window-baseline-independent.json',OLD),('native-pattern-window-baseline-run-receipt.json',OLD),('pattern-window-baseline-public.json',LABEL_COMMIT)]:
  b=subprocess.check_output(['git','show',commit+':'+str((HERE/name).relative_to(ROOT))],cwd=ROOT);assert sha(b)==sha((HERE/name).read_bytes())
 plan={'schemaVersion':1,'methodId':'DTL46-48-49-subcondition-ablation-v1','runId':run,'originalItems':[46,48,49],'executionGitCommit':BASE,'baselineArtifactCommit':OLD,'labelArtifactCommit':LABEL_COMMIT,'ledger':'https://github.com/solviq87-cpu/v6-stock-system/issues/168#issuecomment-7618864177','createdAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'bindings':bindings,'variants':[{'id':id,'parent':parent,'name':name} for id,parent,name in zip(IDS,PARENTS,NAMES)],'originalQualification':{'volumeKnown':59,'volumeUnknown':61,'glueKnown':60,'glueUnknown':60,'masksNotRecomputedOrRelaxed':True},'retainedThresholds':{'volumeRatioToPreviousDayAtLeast':1.8,'priorHighWindowExcludingCurrent':60,'glueMeans':[5,10,20],'glueSpreadPctStrictBelow':5,'closeAboveMeans':'strict > max; not >='},'numericTolerance':{'absolutePercentagePoints':ABS_TOL,'relativeToleranceUsed':False,'predicatesAndCounts':'exact; original mismatch retained'},'counterfactualOnly':True,'formalFactorChanged':False,'baselineAndOldFiveFunctionCalls':0,'newPriceLabelsComputed':0,'labelsReused':600,'fourVariantsFullyReported':True,'noVariantSelectionOrParameterSearch':True,'sourceClock':{'firstKnownAt':1796043917596,'policy':'preserved; post-receipt reconstruction, never backfill original historical decision'},'multipleTesting':'4 related variants, same single retrospective OHLCV/security and overlapping horizons; no inferential/OOS/causal certification','scope49':'price/volume subconditions only; other data contributions not-evaluable, never zero-filled','qs1017':{'head':'b69d00802ce7bd4252337aaf272c0163e774e1da','state':'open/draft per original check','reviewedSource':'docs/research/qs-price-volume-20261211/plan.json','method':'last21 bars/20pairs price_volume_corr20; different question, not recomputed or used as independent factor evidence'},'resources':{'nodeOldSpaceMiB':256,'pythonAddressSpaceMiB':256,'outerSecondsEach':15,'cpuSecondsEach':5,'coreBytes':0},'declaredRuns':{'mainNode':1,'independentPython':1},'failurePolicy':'preserve all unexpected errors/mismatches and stop dependent stages; no auto-retry, tolerance/threshold changes or best-picking'};dump(outputs[0],plan)
 r=bounded.childrun([sys.executable,str(WRAPPER),'node','--max-old-space-size=256',str(CHILD)],HERE/f'native-subcondition-ablation-{run}.stdout.log',HERE/f'native-subcondition-ablation-{run}.stderr.log');r['runId']=run;dump(outputs[1],r);ir=None
 if r['exitCode']==0 and r['actual'] is not None:
  ir=bounded.childrun([sys.executable,str(WRAPPER),sys.executable,str(Path(__file__)),'--independent',run],HERE/f'native-subcondition-ablation-{run}-independent.stdout.log',HERE/f'native-subcondition-ablation-{run}-independent.stderr.log',True);dump(outputs[3],ir)
 ind=json.loads(outputs[2].read_text()) if outputs[2].exists() else None
 with doc.open('x',encoding='utf8') as f:f.write(render(plan,r,ind,old))
 assert bindings==[ident(p) for p in files()],'bound sources/tools/results modified during execution'
 artifacts=[*outputs[:2],doc,*files(),ROOT/r['stdout']['path'],ROOT/r['stderr']['path']]
 if ind:artifacts.append(outputs[2])
 if ir:artifacts.extend([outputs[3],ROOT/ir['stdout']['path'],ROOT/ir['stderr']['path']])
 receipt={'schemaVersion':1,'runId':run,'executionGitCommit':BASE,'artifacts':[ident(p) for p in artifacts],'mainNodeRuns':1,'independentPythonRuns':1 if ir else 0,'oldBaselineCalls':0,'oldFiveTargetFunctionCalls':0,'newPriceLabelCalculations':0,'marketAcquisitions':0,'formalTrainingRuns':0,'independentMatureFormalEffectSamples':0,'canTrade':False,'canNotify':False,'rawPricesOrPrivateDataRepublished':False};dump(outputs[4],receipt)
 print(json.dumps({'runId':run,'nodeExitCode':r['exitCode'],'independentExitCode':ir['exitCode'] if ir else None,'independentState':(ind or {}).get('state'),'variantsDeclared':4,'baselineCalls':0,'newPriceLabelCalculations':0},ensure_ascii=False))
def check(run):
 p,r,receipt=[json.loads(target(run,s).read_text()) for s in ['plan','result','run-receipt']];ind=json.loads(target(run,'independent').read_text()) if target(run,'independent').exists() else None
 for x in receipt['artifacts']:
  b=(ROOT/x['path']).read_bytes();assert sha(b)==x['sha256'] and len(b)==x['bytes'],x['path']
 assert json.loads((ROOT/r['stdout']['path']).read_text())==r['actual']
 for n,commit in [('native-pattern-window-baseline-result.json',OLD),('native-pattern-window-baseline-plan.json',OLD),('native-pattern-window-baseline-independent.json',OLD),('native-pattern-window-baseline-run-receipt.json',OLD),('pattern-window-baseline-public.json',LABEL_COMMIT)]:
  assert subprocess.check_output(['git','show',commit+':'+str((HERE/n).relative_to(ROOT))],cwd=ROOT)==(HERE/n).read_bytes()
 if ind:
  assert ind['resultSha256']==sha(target(run,'result').read_bytes()) and ind['planSha256']==sha(target(run,'plan').read_bytes())
  ir=json.loads(target(run,'independent-run').read_text());assert json.loads((ROOT/ir['stdout']['path']).read_text())==ir['actual']
 assert (HERE/f'native-subcondition-ablation-{run}.md').read_text()==render(p,r,ind,baseline())
 assert p['numericTolerance']=={'absolutePercentagePoints':ABS_TOL,'relativeToleranceUsed':False,'predicatesAndCounts':'exact; original mismatch retained'}
 print(json.dumps({'verified':True,'runId':run,'nodeExitCode':r['exitCode'],'independentState':(ind or {}).get('state'),'newBusinessRunsByCheck':0,'newFractionGroupsByCheck':0,'oldBaselineCallsByCheck':0,'newPriceLabelsByCheck':0},ensure_ascii=False))

if __name__=='__main__':
 p=argparse.ArgumentParser(description=__doc__);g=p.add_mutually_exclusive_group(required=True);g.add_argument('--run-id');g.add_argument('--independent');g.add_argument('--check');a=p.parse_args();name=a.run_id or a.independent or a.check;assert name and len(name)<=40 and all(c in 'abcdefghijklmnopqrstuvwxyz0123456789-' for c in name)
 if a.run_id:run(name)
 elif a.independent:independent(name)
 else:check(name)
