import {receiptOk} from './muse-wiring-state.mjs';
const count=value=>Number.isSafeInteger(value)&&value>=0;
const time=value=>Number.isSafeInteger(value)&&value>0&&value<8e15;
const states=new Map([
 ['unconfigured','私有研究任务未配置'],['blocked','运行条件受阻'],
 ['needs-data','需要补充研究数据'],['awaiting-model-probe','等待本地模型摘要检查'],
 ['ready-for-research','当前具备研究预检条件']
]);
const modelStates=new Map([
 ['disabled','未启用'],['unavailable','本地模型清单不可达'],['not-probed','尚未检查'],
 ['digest-mismatch','模型摘要不符'],['invalid-config','模型配置无效'],['verified','模型摘要已核对']
]);
const actions=new Map([
 ['configure-private-research-agent','配置私有研究任务'],['check-private-configuration','核对私有研究配置'],
 ['check-local-model-configuration','核对本地模型配置与摘要'],['probe-local-model','核对本地模型摘要'],
 ['provide-current-day-authorized-source','补齐当前交易日授权资料'],
 ['provide-causal-current-day-picks-and-factor-evidence','补齐当天原始选股及因子证据'],
 ['await-signals-frozen-after-preregistration','等待预登记后的新冻结信号'],
 ['await-independent-matured-h5-days','等待独立的五交易日结果成熟'],
 ['await-preregistered-prefix-h5-maturity','等待预登记样本的五交易日结果成熟'],
 ['await-global-trial-budget','等待研究运行预算'],
 ['await-next-source-or-research-lineage','等待新来源或研究记录'],
 ['check-research-provenance','行情、选股或因子含模拟、撤回或冲突声明，本次不进入学习'],
 ['check-session-calendar','日线与交易所开市日不一致或日历缺证，请核对缺日和休市日'],
 ['audit-private-research-artifacts-before-retry','重试前检查私有研究档案'],
 ['provide-sealed-prior-research-or-explicit-preregistration','补齐冻结的前序研究或预登记记录'],
 ['run-observe-research-cycle','可安排观察研究'],['run-capture-research-cycle','可准备研究采集']
]);
const refusals=new Map([
 ['busy','已有预检在运行'],['paused','研究运行检查已暂停'],
 ['capacity-unavailable','研究工作进程容量暂不可用'],['worker-error','运行检查未完成'],
 ['worker-exit','运行检查已停止'],['timeout','运行检查超过时限'],
 ['start-failed','运行检查无法启动'],['invalid-evidence','配置或私有证据无法核对']
]);
function capacityFacts(capacity){
 if(capacity?.scope!=='declared-worker-v8-old-generation-only'||capacity.hostCapacityCertified!==false||
  ![capacity.active,capacity.maxWorkers,capacity.declaredOldGenerationSizeMb].every(count)||
  typeof capacity.paused!=='boolean')return [];
 return ['研究后台工作进程 · 当前 '+capacity.active+'，准入上限 '+capacity.maxWorkers+
  ' · 单次检查的 V8 老生代限额 '+capacity.declaredOldGenerationSizeMb+' MiB'+(capacity.paused?' · 已暂停准入':'')];
}
export function previousSuccess(check,cutoff=Date.now()){
 return time(cutoff)&&time(check?.checkedAt)&&check.checkedAt<=cutoff&&check.checkedAt<=Date.now()&&
    ['model-digest','research-preflight'].includes(check.kind)?{checkedAt:check.checkedAt,kind:check.kind}:null;
}
function priorCheck(check,clock,cutoff){
 return '本次服务进程内上次通过预检 · '+(previousSuccess(check,cutoff)
  ?clock(check.checkedAt)+(check.kind==='model-digest'?' · 模型摘要':' · 研究条件'):'无记录');
}
const inputs=new Map([['history','授权历史行情'],['picks','原始选股记录'],['factors','信号时点因子']]);
// Older receipts omit optional flags. Never let a current summary hide a
// conflicting declaration from the previous sealed research cycle.
function isolatedResearch(value){
 return value?.researchOnly===true&&value.canTrade===false&&value.productionWeightsChanged===false&&
  (!Object.hasOwn(value,'shadowOnly')||value.shadowOnly===true)&&
  ['canNotify','autoPromotion','eligibleForPromotion','productionStrategyChanged','verifiedLive']
   .every(key=>!Object.hasOwn(value,key)||value[key]===false);
}
export function isRuntime(r){
 // A positive overall label cannot supersede conflicting producer states.
 if(r?.overall==='ready-for-research'&&(
   r.configuration?.status!=='configured'||!['preview-ready','unchanged'].includes(r.current?.status)||
   !['disabled','verified'].includes(r.model?.status)||
   [r.current?.nextAction,r.nextAction].some(k=>['provide-current-day-authorized-source','provide-causal-current-day-picks-and-factor-evidence',
     'check-private-configuration','check-local-model-configuration','probe-local-model','audit-private-research-artifacts-before-retry'].includes(k))||
   r.current?.nextAction!=null&&r.nextAction!=null&&r.current.nextAction!==r.nextAction))return false;
 const missing=r?.current?.missingInputs;
 if(missing!==undefined&&(!Array.isArray(missing)||missing.length>inputs.size||
   new Set(missing).size!==missing.length||missing.some(kind=>!inputs.has(kind))||
   r.current.status!=='needs-data'||r.configuration?.status!=='configured'))return false;
 return r?.schemaVersion===1&&r.mode==='v6-learning-runtime-preflight'&&time(r.checkedAt)&&r.checkedAt<=Date.now()&&
  (r.model?.checkedAt==null||r.model.checkedAt===r.checkedAt)&&
  (r.model?.status!=='verified'||r.model.checkedAt===r.checkedAt)&&
  (r.lastRun?.checkTime==null||time(r.lastRun.checkTime)&&r.lastRun.checkTime<=r.checkedAt)&&
  r.readOnly===true&&isolatedResearch(r)&&(r.lastRun==null||isolatedResearch(r.lastRun))&&
  states.has(r.overall)&&modelStates.has(r.model?.status)&&r.model.inferenceVerified===false&&
  (r.productionReady===null||r.productionReady===undefined);
}
function forwardFacts(r){
 const p=r.forward60;
 if(!p)return [];
 const unknown=['60 交易日观察 · 尚无可核对的本批逐日记录，正式策略保持不变'];
 const day=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&
  new Date(d).toISOString().slice(0,10)===d;
 if(p.status!=='recorded'||!isolatedResearch(p)||p.prospectiveCertified!==false||
  p.canNotify!==false||p.autoPromotion!==false||p.eligibleForPromotion!==false||p.verifiedLive!==false||
  r.lastRun?.status!=='research-cycle-completed-not-certified'||!time(r.lastRun.checkTime)||
  !day(p.firstDay)||!day(p.asOf)||p.asOf!==r.lastRun.sourceDay||p.firstDay>p.asOf||
  p.asOf!==new Date(r.lastRun.checkTime+28800000).toISOString().slice(0,10)||
  p.frozenDays!==r.lastRun.captureDays||!count(p.frozenDays)||p.frozenDays<1||p.frozenDays>400||
  ![p.elapsed,p.recorded,p.missing,p.observed,p.missingOrSuspended,p.corporateAction,p.immature,p.signals].every(count)||
  p.elapsed>60||p.recorded+p.missing!==p.elapsed||p.signals<5||p.signals>500||
  p.observed+p.missingOrSuspended+p.corporateAction+p.immature!==p.signals||
  (p.elapsed===60?(!day(p.targetDay)||p.targetDay<=p.firstDay||p.targetDay>p.asOf||p.immature!==0):
   (p.immature!==p.signals||p.targetDay!==null)))return unknown;
 const shadow=r.lastRun.shadowStatus;
 const learning=['skipped-insufficient-matured-h5-days','skipped-insufficient-independent-h5-days'].includes(shadow)?
  '五交易日学习 · 成熟的独立信号日不足，未更新影子模型':
  ['shadow-updated','shadow-recovered'].includes(shadow)?'仅影子模型有更新，正式策略未变':
  ['paused-shadow-decay','paused-shadow-cooldown','paused-market-shock'].includes(shadow)?
   '影子研究暂停，正式策略未变':'学习与晋级依原审批条件分别核对';
 return [
  '首批冻结 '+p.firstDay+' · 截至 '+p.asOf+' 已过 '+p.elapsed+'/60 个交易日，逐日归档 '+p.recorded+' 天，缺 '+p.missing+' 天',
  '首批 '+p.signals+' 条 · '+(p.immature?'T+60 尚未到期':
   'T+60 到期日 '+p.targetDay+'，可核价格 '+p.observed+' 条，缺价或停牌 '+p.missingOrSuspended+' 条，公司行动待核 '+p.corporateAction+' 条'),
  learning,'归档只用于价格观察，真实前向尚未认证，禁止自动晋级'
 ];
}
export function projectLearningRuntime(data,clock,probe=false){
 const r=data?.result;
 if(data?.ok!==true||!isRuntime(r))throw Error('学习运行预检回执不完整');
 const label=states.get(r.overall),model=modelStates.get(r.model.status);
 const lastCompleted=r.lastRun?.status==='research-cycle-completed-not-certified'&&time(r.lastRun.checkTime);
 const evidence=[
  '读取时间 · '+clock(r.checkedAt),'研究试验 · '+label,
  '本地模型 · '+model+(time(r.model.checkedAt)?' · '+clock(r.model.checkedAt):''),
  '推理验证 · 未验证','生产就绪 · 未验证',
  '最近研究周期 · '+(lastCompleted?clock(r.lastRun.checkTime)+' · 研究周期已记录，尚未认证':r.lastRun?'最近记录未确认周期完成':'无记录'),
  priorCheck(r.lastSuccessfulCheck,clock,r.checkedAt),...capacityFacts(r.capacity)
 ];
 if(r.configuration?.status==='configured'){
  const {sourceDay,captureDays,status}=r.current??{};
  evidence.push('来源交易日 · '+(typeof sourceDay==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(sourceDay)?sourceDay:'未核实'),
   '冻结信号天数 · '+(count(captureDays)?captureDays:'未核实'));
  evidence.push(...forwardFacts(r));
  if(r.current?.missingInputs)evidence.push(r.current.missingInputs.length?
   '本地未找到 · '+r.current.missingInputs.map(kind=>inputs.get(kind)).join('、'):
   '输入文件存在，当前证据尚未通过研究预检。');
  if(status==='unchanged')evidence.push('计划未变化 · 未重复执行');
 }
 if(actions.has(r.nextAction))evidence.push('下一步 · '+actions.get(r.nextAction));
 const insufficient=r.overall!=='ready-for-research'||(probe&&r.model.status!=='verified');
 return {evidence,issue:insufficient?(probe?model+' · '+label:label):null};
}
export function learningRuntimeRefusal(data,clock){
 const label=refusals.get(data?.reason);
 return receiptOk(data)===false&&label?[label,priorCheck(data.lastSuccessfulCheck,clock,data.checkedAt),...capacityFacts(data.capacity)]:null;
}
export function learningCardFacts(id,table,clock=value=>new Date(value).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'})){
 if(id!=='C32'&&id!=='C21')return [];
 const raw=table['/api/research/learning-runtime'];
 if(receiptOk(raw)===false)return learningRuntimeRefusal(raw,clock)??[];
 if(receiptOk(raw)!==true||!isRuntime(raw?.result))return [];
 return projectLearningRuntime(raw,clock).evidence;
}
export function projectLearningProgress(data,expectRun=false){
 const status=data?.status,c=status?.counts,operation=status?.operation,release=status?.evidenceReview;
 const keys=['pending','matured','invalid','backtest','posthoc','void','malformed'];
 if(data?.ok!==true||status?.outcomeVersion!=='calendar-final-ohlcv-v1'||
    ![c?.total,c?.live,...keys.map(key=>c?.[key])].every(count)||c.total!==keys.reduce((sum,key)=>sum+c[key],0)||
    c.live!==c.pending+c.matured+c.invalid||
    release?.canTrade!==false||release.independentlyVerifiedStrategyEffect!==null||
    !['idle','running','success','failed'].includes(operation?.state))
  throw Error('学习计数与原始回执不一致');
 const receipt=data.ran;
 if(expectRun&&(!receipt||operation.state!=='success'||operation.kind!=='force'||
   ![receipt.pending,receipt.attempted,receipt.fetched,receipt.resolved,operation.newOutcomes].every(count)||
   receipt.fetched>receipt.attempted||receipt.attempted>receipt.pending||operation.newOutcomes>receipt.resolved))
  throw Error('未取得与本次学习操作一致的处理回执，请先读取服务器状态');
 const issue=expectRun&&operation.newOutcomes===0?
  (receipt.pending?'本次未新增成熟标签':'当前没有到期证据，未新增成熟标签'):
  !expectRun&&c.total===0?'暂无已登记学习记录':null;
 return {status,counts:c,operation,receipt,issue};
}
export function projectLearningFusion(data){
 const report=data?.report,rows=report?.rows;
 const rate=(value,n)=>n===0?value===null:Number.isFinite(value)&&value>=0&&value<=100;
 if(data?.ok!==true||report?.kind!=='historical-event-frequency'||report.calibrationCertified!==false||
   report.independentHoldout!==false||typeof report.ready!=='boolean'||!count(report.fusedN)||
   !Array.isArray(rows)||!rows.length||new Set(rows.map(row=>row?.bucket)).size!==rows.length||
   rows.some(row=>typeof row?.bucket!=='string'||![row.rawN,row.fusedN].every(count)||
    !rate(row.rawRate,row.rawN)||!rate(row.fusedRate,row.fusedN))||
   rows.reduce((sum,row)=>sum+row.fusedN,0)!==report.fusedN)
  throw Error('融合学习历史统计回执不完整');
 const audit=report.audit;
 if(audit!==undefined){
  const keys=['invalid','voided','historical','posthoc','otherTarget','pending','retired','noFusion','included'];
  if(!time(report.asOf)||report.asOf>Date.now()||report.target!=='up3Next'||!count(audit?.total)||
     !keys.every(k=>count(audit[k]))||keys.reduce((sum,k)=>sum+audit[k],0)!==audit.total||
     audit.included!==report.fusedN||report.ready!==(report.fusedN>=60)||
     rows.reduce((sum,r)=>sum+r.rawN,0)>audit.included+audit.noFusion)
   throw Error('融合学习样本分母或目标不一致');
 }
 return {report,issue:report.ready?null:'历史样本不足，融合效果尚未验证'};
}
