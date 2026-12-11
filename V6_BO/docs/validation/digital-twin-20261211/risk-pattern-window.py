#!/usr/bin/env python3
"""原16/17/22：原6谓词一次Node + 一次独立Fraction核验；--check只读。"""
from pathlib import Path
from fractions import Fraction as F
import argparse,datetime,gzip,hashlib,json,math,os,resource,signal,subprocess,sys,time
HERE=Path(__file__).resolve().parent;ROOT=HERE.parents[3]
BASE='d2afd7be7fc3ced8de541139ffb60e73bf49e268';SOURCE='docs/validation/fayo-intelligence-quality-20261130/live-intake/archive/000001.json.gz';CHILD=HERE/'risk-pattern-window.cjs';WRAPPER=ROOT/'V6_BO/tests/helpers/deny-network-connect.py';LABELS=HERE/'pattern-window-baseline-public.json'
IDS=['candle/dark-cloud','pattern/shooting-star','volume/upper-shadow','pattern/breakdown20-volume','pattern/heavy-distribution','pattern/support-stabilization'];STATES=['matched','not_matched','insufficient_data'];HS=[1,3,5,10,20]
NAMES=['乌云盖顶','上涨后射击之星','原试盘标签：上影放量','20日低点放量破位','放量长阴','缩量支撑企稳候选']
def sha(b):return hashlib.sha256(b).hexdigest()
def ident(p):
 b=p.read_bytes();return {'path':str(p.relative_to(ROOT)),'sha256':sha(b),'bytes':len(b)}
def dump(p,d):
 with p.open('x',encoding='utf8') as f:json.dump(d,f,ensure_ascii=False,indent=2);f.write('\n')
def average(a):return sum(a,F(0))/len(a)
def state(x):return 'matched' if x else 'not_matched'
def independent_states(b):
 n=len(b);last=b[-1];prev=b[-2] if n>=2 else None;O=lambda r:r['open'];C=lambda r:r['close'];H=lambda r:r['high'];L=lambda r:r['low'];V=lambda r:r['volume'];body=lambda r:abs(C(r)-O(r));ran=lambda r:H(r)-L(r);frac=lambda r:body(r)/ran(r) if ran(r)>0 else F(0);upper=lambda r:H(r)-max(O(r),C(r));lower=lambda r:min(O(r),C(r))-L(r)
 cloud='insufficient_data' if n<5 else state(C(prev)>O(prev) and frac(prev)>F('0.5') and O(last)>C(prev) and C(last)<O(last) and frac(last)>F('0.5') and C(last)<(O(prev)+C(prev))/2)
 shooting='insufficient_data' if n<7 else state(ran(last)>0 and frac(last)<=F('.35') and upper(last)>=max(body(last)*2,F('.001')) and lower(last)<=max(body(last),F('.001')) and C(prev)>C(b[n-7]))
 test='insufficient_data' if n<20 else state(V(last)/average([V(x) for x in b[-20:]])>=F('1.5') and upper(last)/H(last)*100>=2 and C(last)<H(last)*F('.995'))
 if n<21:return [cloud,shooting,test,*(['insufficient_data']*3)]
 volume=average([V(x) for x in b[-21:-1]]);atr=average([max(H(b[i])-L(b[i]),abs(H(b[i])-C(b[i-1])),abs(L(b[i])-C(b[i-1]))) for i in range(n-14,n)])
 gains=sum((max(F(0),C(b[i])-C(b[i-1])) for i in range(n-14,n)),F(0));losses=sum((max(F(0),C(b[i-1])-C(b[i])) for i in range(n-14,n)),F(0));rsi=(F(50) if gains==0 else F(100)) if losses==0 else 100-100/(1+gains/losses)
 breakdown=state(C(last)<min(L(x) for x in b[-21:-1]) and V(last)>=F('1.5')*volume) if volume>0 else 'insufficient_data'
 heavy=state(C(last)<=C(prev)*F('.97') and C(last)<O(last) and V(last)>=2*volume) if volume>0 else 'insufficient_data'
 support=state(max(H(x) for x in b[-20:])-C(last)>=2*atr and 30<=rsi<=55 and V(last)<=volume*F('.7') and L(last)>=min(L(x) for x in b[-10:])*F('.96') and C(last)>O(last)) if atr>0 and volume>0 else 'insufficient_data'
 return [cloud,shooting,test,breakdown,heavy,support]
def fstats(v):
 v=sorted(F(str(x)) for x in v);n=len(v);return {'n':n,'up':sum(x>0 for x in v),'down':sum(x<0 for x in v),'flat':sum(x==0 for x in v),'meanPct':sum(v,F(0))/n if n else None,'medianPct':(v[n//2] if n%2 else (v[n//2-1]+v[n//2])/2) if n else None,'minPct':v[0] if n else None,'maxPct':v[-1] if n else None}
def independent(run):
 plan=json.loads((HERE/f'risk-pattern-window-{run}-plan.json').read_text());result=json.loads((HERE/f'risk-pattern-window-{run}-result.json').read_text());actual=result['actual'];assert actual is not None
 raw=gzip.decompress((ROOT/SOURCE).read_bytes());d=json.loads(raw,parse_float=F,parse_int=F)['data'];bars=[{k:(F(v) if k in ['open','high','low','close','volume'] else v) for k,v in b.items()} for b in d['bars']];prior=json.loads(LABELS.read_text());diffs=[]
 for i,b in enumerate(bars):
  expected=independent_states(bars[:i+1]);observed=actual['rows'][i];assert observed['date']==b['date'] and observed['sourceFirstKnownAt']==1796043917596 and observed['prefixLength']==i+1
  for j,id in enumerate(IDS):
   if observed['predicateStates'][j]['id']!=id or observed['predicateStates'][j]['state']!=expected[j]:diffs.append({'type':'predicate-state','date':b['date'],'id':id,'expected':expected[j],'actual':observed['predicateStates'][j]['state']})
 expected_all=[independent_states(bars[:i+1]) for i in range(len(bars))]
 for j,s in enumerate(actual['summaries']):
  assert s['id']==IDS[j]
  for st in STATES:
   n=sum(x[j]==st for x in expected_all)
   if s['counts'][st]!=n:diffs.append({'type':'state-count','id':IDS[j],'state':st,'expected':n,'actual':s['counts'][st]})
  for hgroup in s['horizons']:
   h=hgroup['horizon']
   for st in STATES:
    labs=[prior['rows'][i]['labels'][HS.index(h)] for i,x in enumerate(expected_all) if x[j]==st];available=[l['priceChangePct'] for l in labs if l['state']=='available-price-change'];states={}
    for l in labs:states[l['state']]=states.get(l['state'],0)+1
    group=hgroup['byState'][st]
    if group['labelStates']!=states or group['formationRows']!=len(labs):diffs.append({'type':'label-counts','id':s['id'],'horizon':h,'state':st})
    for k,v in fstats(available).items():
     got=group[k];match=got is None if v is None else isinstance(got,(int,float)) and abs(float(v)-got)<=plan['numericTolerance']['absolute']+plan['numericTolerance']['relative']*max(abs(float(v)),abs(got))
     if not match:diffs.append({'type':'descriptive-statistic','id':s['id'],'horizon':h,'state':st,'field':k,'expected':str(v),'actual':got})
  cases=[(prior['rows'][i]['date'],prior['rows'][i]['labels'][2]) for i,x in enumerate(expected_all) if x[j]=='matched'];cases=[{'date':date,'horizon':5,'priceChangePct':l['priceChangePct'],'labelState':l['state']} for date,l in cases if l['state']=='available-price-change' and (l['priceChangePct']>0 if j<5 else l['priceChangePct']<0)][:3]
  if [{k:x[k] for k in ['date','horizon','priceChangePct','labelState']} for x in s['oppositeDirectionT5Examples']]!=cases:diffs.append({'type':'case-selection','id':s['id']})
 out={'schemaVersion':1,'operation':'one-independent-Fraction-verification-of-six-existing-predicates-and-reused-label-descriptions','runId':run,'resultSha256':sha((HERE/f'risk-pattern-window-{run}-result.json').read_bytes()),'planSha256':sha((HERE/f'risk-pattern-window-{run}-plan.json').read_bytes()),'labelSourceSha256':sha(LABELS.read_bytes()),'state':'matched' if not diffs else 'differences-preserved','predicateStateComparisons':720,'groupComparisons':90,'differences':diffs,'newPriceLabelCalculations':0,'oldFiveDefinitionsExecuted':0,'newMarketAcquisitions':0,'numericTolerance':plan['numericTolerance']}
 dump(HERE/f'risk-pattern-window-{run}-independent.json',out);print(json.dumps({'state':out['state'],'differences':len(diffs),'predicateStateComparisons':720,'newPriceLabelCalculations':0},ensure_ascii=False))
 if diffs:sys.exit(1)

def limits(python=False):
 resource.setrlimit(resource.RLIMIT_CPU,(5,5));resource.setrlimit(resource.RLIMIT_CORE,(0,0))
 if python:resource.setrlimit(resource.RLIMIT_AS,(256*1024**2,256*1024**2))
def childrun(command,stdout,stderr,python=False):
 start=time.monotonic();timeout=False
 with stdout.open('xb') as out,stderr.open('xb') as err:
  p=subprocess.Popen(command,cwd=ROOT,env={k:v for k,v in os.environ.items() if k!='V6_OPTIONAL_RESEARCH_FILE'},stdout=out,stderr=err,start_new_session=True,preexec_fn=lambda:limits(python))
  while True:
   pid,status,usage=os.wait4(p.pid,os.WNOHANG)
   if pid:p.returncode=os.waitstatus_to_exitcode(status);break
   if time.monotonic()-start>=15:
    timeout=True;os.killpg(p.pid,signal.SIGKILL);_,status,usage=os.wait4(p.pid,0);p.returncode=os.waitstatus_to_exitcode(status);break
   time.sleep(.01)
 actual,error=None,None
 try:actual=json.loads(stdout.read_text())
 except (ValueError,UnicodeError) as e:error=str(e)
 return {'exitCode':p.returncode,'signal':-p.returncode if p.returncode<0 else None,'timedOut':timeout,'elapsedSecondsWholeChild':time.monotonic()-start,'postExitRusage':{'maxRssKiB':usage.ru_maxrss,'userSeconds':usage.ru_utime,'systemSeconds':usage.ru_stime},'stdout':ident(stdout),'stderr':ident(stderr),'actual':actual,'parseError':error}
def sourcecheck():
 p=HERE/'knowledge-archive-baseline-plan.json';d=json.loads(p.read_text())
 for x in d['sourceFiles']:
  b=(ROOT/x['path']).read_bytes();assert sha(b)==x['sha256'],x['path']
 return ident(p)
def run(run):
 assert subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip()==BASE
 paths=[HERE/f'risk-pattern-window-{run}-{x}.json' for x in ['plan','result','independent','run-receipt']];doc=HERE/f'risk-pattern-window-{run}.md';assert not any(p.exists() for p in paths+[doc]),'run-id already used'
 source_manifest=sourcecheck();plan={'schemaVersion':1,'runId':run,'originalItems':[16,17,22],'executionGitCommit':BASE,'runtimeSourcesOriginallyBoundAt':'04dbd481561cb0ea68fd33f5f521d1aeeed95f98','runtimeSourceManifest':source_manifest,'ledger':'https://github.com/solviq87-cpu/v6-stock-system/issues/168#issuecomment-7618526629','createdAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'sourceArchive':ident(ROOT/SOURCE),'labels':ident(LABELS),'boundTools':[ident(x) for x in [Path(__file__),CHILD,WRAPPER]],'specs':[{'id':id,'name':name,'minimumBars':minimum} for id,name,minimum in zip(IDS,NAMES,[5,7,20,21,21,21])],'numericTolerance':{'absolute':1e-10,'relative':1e-12,'scope':'floating numeric summaries only; predicate states independently exact Fraction, mismatches retained'},'thresholds':{'darkCloud':'original candle whole function minimum5; prior up body/range>.5,current open>prior close,current down body/range>.5,current close<prior body midpoint','shootingStar':'original detectPatterns whole gate min3; rule min7, prior up context; body/range<=.35, upper>=max(2body,.001),lower<=max(body,.001)','volumeUpperShadow':'original volPricePattern whole min20; current-volume/inclusive20mean>=1.5,upper/high*100>=2,close<high*.995','breakdown':'original detectPatterns min21,prior20volume>0; close<prior20low,volume>=1.5*prior20mean','heavy':'original min21/volume>0,close<=prevClose*.97,close<open,volume>=2*prior20mean','support':'original min21,ATR14>0/prior20volume>0,high20-close>=2ATR14,RSI14 in[30,55],volume<=.7prior20mean,low>=.96low10,close>open'},'definitionPolicy':'actual original whole functions, then select six named outputs; unrelated outputs and limit guesses never consumed; no formal thresholds changed','classification':'post-receipt-prefix-mathematics-not-historical-asof-decision','firstKnownAt':1796043917596,'receiptClockPreserved':True,'preExecutionFailure':ident(HERE/'risk-pattern-window-preflight.json'),'priceLabelPolicy':'reuse exact old public 600 date/horizon labels; no new label calculation','dedup':{'oldFiveIds':['research/n-reversal','research/web-box-break-close','research/old-duck-head','fourteen/volume-left-peak','fourteen/ma-glue-break'],'oldFiveTargetDefinitionsCalled':False,'oldPressureRisks':'synthetic only; no real-archive matching study located','qs1017':{'head':'b69d00802ce7bd4252337aaf272c0163e774e1da','state':'open/draft per root source check, not merged','existingPaths':['docs/research/qs-price-volume-20261211/RESULTS.md','docs/research/qs-price-distribution-20261211/RESULTS.md','docs/research/qs-price-source-comparison-20261211'],'reuse':'cite existing research; no price distribution or volume-price correlation recalculated'}},'unavailable':'early gap/failed-breakout whole-entry closed/current-day/fresh gates not met by original archive; no flag/timestamp fills; funds/auction/minute/limits status unverified','limits':{'nodeOldSpaceMiB':256,'pythonAddressSpaceMiB':256,'outerSecondsEach':15,'cpuSecondsEach':5,'coreBytes':0},'computationRunsDeclared':{'originalFunctionNodeGroup':1,'independentPythonGroup':1},'failurePolicy':'no automatic retry; original error/differences retained; do not adjust thresholds or numeric tolerance'};dump(paths[0],plan)
 result=childrun([sys.executable,str(WRAPPER),'node','--max-old-space-size=256',str(CHILD)],HERE/f'risk-pattern-window-{run}.stdout.log',HERE/f'risk-pattern-window-{run}.stderr.log');result.update({'runId':run,'sourceFilesUnchanged':source_manifest==sourcecheck()});dump(paths[1],result)
 independent_run=None
 if result['exitCode']==0 and result['actual'] is not None:independent_run=childrun([sys.executable,str(WRAPPER),sys.executable,str(Path(__file__)),'--independent',run],HERE/f'risk-pattern-window-{run}-independent.stdout.log',HERE/f'risk-pattern-window-{run}-independent.stderr.log',True)
 if independent_run is not None:dump(HERE/f'risk-pattern-window-{run}-independent-run.json',independent_run)
 independent_result=json.loads(paths[2].read_text()) if paths[2].exists() else None
 with doc.open('x',encoding='utf8') as f:f.write(render(plan,result,independent_result))
 files=[*paths[:2],Path(__file__),CHILD,WRAPPER,doc,ROOT/SOURCE,LABELS,ROOT/source_manifest['path'],ROOT/result['stdout']['path'],ROOT/result['stderr']['path']]
 if independent_result:files.append(paths[2])
 if independent_run:files.extend([HERE/f'risk-pattern-window-{run}-independent-run.json',ROOT/independent_run['stdout']['path'],ROOT/independent_run['stderr']['path']])
 receipt={'schemaVersion':1,'executionGitCommit':BASE,'runId':run,'artifacts':[ident(p) for p in files],'originalFunctionNodeGroups':1,'independentPythonGroups':1 if independent_run else 0,'newPriceLabelCalculations':0,'oldFiveTargetDefinitionsCalled':False,'newMarketAcquisitions':0,'formalTrainingRuns':0,'independentMatureFormalEffectSamples':0,'realMessages':0,'realTrades':0,'privateOrRawPricesRepublished':False};dump(paths[3],receipt)
 print(json.dumps({'runId':run,'nodeExitCode':result['exitCode'],'independentExitCode':independent_run['exitCode'] if independent_run else None,'independentState':(independent_result or {}).get('state'),'oldLabelsReused':600,'newPriceLabelCalculations':0},ensure_ascii=False))

def render(p,r,ind):
 a=r.get('actual') or {};out=['# 原16/17/22：日线风险与缩量支撑的原谓词研究','','单股600000、2026-06-05至11-30的原120根腾讯未复权日线；收件后数学重建，**不是历史当时可知决策、竞价或分钟回放**。原knownAt统一保留1796043917596，未倒填各历史日。研究沿[共享#168]('+p['ledger']+')，不新增策略。','','原完整函数实际运行，再选择6个既有命名输出；原全局不足门禁、默认阈值与所有未命中/不足均保留。旧5个目标定义未重算，旧600个五期限价格变化标签按原公开文件SHA复用，没有重新计算收益或标签。600标签中可用561、未成熟39；6×120是720个谓词状态，不能算720个独立市场样本。','','|原谓词|matched|not_matched|资料/前缀不足|T+5匹配后可用标签|匹配后T+5均值%|反向T+5观察案例数（最多3）|','|---|---:|---:|---:|---:|---:|---:|']
 for name,s in zip(NAMES,a.get('summaries',[])):
  v=s['horizons'][2]['byState']['matched'];out.append('|%s|%s|%s|%s|%s|%s|%s|'%(name,*[s['counts'][x] for x in STATES],v['n'],'样本无/未成熟' if v['meanPct'] is None else '%.6f'%v['meanPct'],len(s['oppositeDirectionT5Examples'])))
 out+=['','正数表示后续收盘价上涨，负数表示下跌，均不是可成交收益。风险形态匹配后上涨只是反向价格观察，不能据此认证策略预测错误；未匹配也不等正式拒绝或正确拒绝。独立/总体优势、因果、市场状态、交易费用及真实生存能力均未认证。','','全部五期限、三类状态、均值/中位数/最小最大/上下平计数和不成熟分母在result中；稀少或零匹配照实保留，不降低阈值凑样本。以下例子按原日期排序取首3个T+5反向观察，没有事后挑最好/最差。']
 for name,s in zip(NAMES,a.get('summaries',[])):
  out+=['','**'+name+'**：'+('；'.join(x['date']+'，T+5价格变化 %.6f%%'%x['priceChangePct'] for x in s['oppositeDirectionT5Examples']) if s['oppositeDirectionT5Examples'] else '没有满足预声明方向/成熟条件的案例；不虚构失败。')]
 out+=['','## 定义、门禁与证据边界','',*[ '- **'+k+'**：'+v for k,v in p['thresholds'].items()],'','“试盘”仅是原函数的上影放量标签；原why中的主力意图文字不作为研究结论发布。同OHLCV是一份证据族，不把重叠谓词当多份独立证据。','','early-opportunity的gap_fade/failed_breakout需要原明确closed/fresh/当日时点；本档案不满足，单列不可评，不补闭合旗标、fresh或历史收件时间。资金背离、竞价失败、分钟路径、天地板、历史name/ST/涨跌停/可成交性也未认证。','','QS#1017固定head b69d00802ce7bd4252337aaf272c0163e774e1da仍为open/draft资料，其[量价研究](https://github.com/solviq87-cpu/v6-stock-system/blob/b69d00802ce7bd4252337aaf272c0163e774e1da/docs/research/qs-price-volume-20261211/RESULTS.md)、[价格分布](https://github.com/solviq87-cpu/v6-stock-system/blob/b69d00802ce7bd4252337aaf272c0163e774e1da/docs/research/qs-price-distribution-20261211/RESULTS.md)直接引用，不冒已合并，不重算其相关/分布。','','## 实际执行与只读复核','','原Node组退出%s、wholechild %.6f秒、退出后wait4 RSS %s KiB；独立Fraction核验状态%s，差异%s。精确谓词不容差；统计数值预声明绝对1e-10+相对1e-12，差异保留不调阈值。'%(r['exitCode'],r['elapsedSecondsWholeChild'],r['postExitRusage']['maxRssKiB'],(ind or {}).get('state','未执行'),len((ind or {}).get('differences',[]))),'','内核禁网/负控制后执行，Node old-space256MiB、Python地址空间256MiB；各child15秒外层/CPU5秒/core0。未执行真实采集、模型训练、正式策略升级、账户、通知或生产操作，无新增费用。正式成熟效果样本0。所有原stdout/stderr、工具、源码/旧manifest身份、真实退出与错误在plan/result/run-receipt保留。','','```bash','python V6_BO/docs/validation/digital-twin-20261211/risk-pattern-window.py --check '+p['runId'],'```','','此check仅核哈希/Git源/原stdout/旧600标签来源/已保存独立回执/中文一致，不执行Node或独立算术，不重新生成市场结果。本地Git不代远端永久保存或生产验收；原C/QS/D/A/OPS责任不变。','']
 return '\n'.join(out)

def check(run):
 p,r,receipt=[json.loads((HERE/f'risk-pattern-window-{run}-{s}.json').read_text()) for s in ['plan','result','run-receipt']];indp=HERE/f'risk-pattern-window-{run}-independent.json';ind=json.loads(indp.read_text()) if indp.exists() else None
 for x in receipt['artifacts']:
  b=(ROOT/x['path']).read_bytes();assert sha(b)==x['sha256'] and len(b)==x['bytes'],x['path']
 assert json.loads((ROOT/r['stdout']['path']).read_text())==r['actual']
 manifest=json.loads((ROOT/p['runtimeSourceManifest']['path']).read_text());expected={x['path']:x for x in manifest['sourceFiles']}
 if r['actual']:
  a=r['actual'];assert len(a['rows'])==120 and len(a['summaries'])==6 and a['labelReuse']['uniqueLabels']==600 and a['labelReuse']['sourceSha256']==p['labels']['sha256']
  for x in a['loadedSources']:
   assert x['sha256']==expected[x['path']]['sha256'];b=subprocess.check_output(['git','show',p['runtimeSourcesOriginallyBoundAt']+':'+x['path']],cwd=ROOT);assert sha(b)==x['sha256']
 if ind:
  assert ind['resultSha256']==sha((HERE/f'risk-pattern-window-{run}-result.json').read_bytes()) and ind['labelSourceSha256']==p['labels']['sha256']
  ir=json.loads((HERE/f'risk-pattern-window-{run}-independent-run.json').read_text());assert json.loads((ROOT/ir['stdout']['path']).read_text())==ir['actual']
 assert (HERE/f'risk-pattern-window-{run}.md').read_text()==render(p,r,ind)
 print(json.dumps({'verified':True,'runId':run,'nodeExitCode':r['exitCode'],'independentState':(ind or {}).get('state'),'newNodeRunsByCheck':0,'newIndependentCalculationsByCheck':0,'newPriceLabelsByCheck':0},ensure_ascii=False))

if __name__=='__main__':
 p=argparse.ArgumentParser(description=__doc__);g=p.add_mutually_exclusive_group(required=True);g.add_argument('--run-id');g.add_argument('--independent');g.add_argument('--check');a=p.parse_args();name=a.run_id or a.independent or a.check;assert name and len(name)<=40 and all(c in 'abcdefghijklmnopqrstuvwxyz0123456789-' for c in name)
 if a.run_id:run(name)
 elif a.independent:independent(name)
 else:check(name)
