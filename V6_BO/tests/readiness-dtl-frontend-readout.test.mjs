import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {projectReadinessDiagnostics,summarizeReadinessDisplay} from '../public/nova/readiness-diagnostics.mjs';
const require=createRequire(import.meta.url);
const R=require('../src/core/system-readiness');
const gap=require('../src/core/evidence-gap-ledger.js');
const view=await import('../public/nova/operations.js');
const clone=v=>structuredClone(v);
const now=Date.now();
const raw=()=>R.buildSystemReadiness({now,version:'v1',dtlEvidence:{},dtlEvidenceStatus:'evidence-missing'});
const project=f=>projectReadinessDiagnostics(f,{now,expectedVersion:'v1'});
const LEGACY=['components','dependencies','gaps','trace','resources','requirementMapping','localWorkflowReceipts'];
const pick=p=>Object.fromEntries(LEGACY.map(k=>[k,p[k]]));
// Frozen whole-text, per-field projection of the seven pre-existing readout
// fields at local HEAD 5939f03 for the deterministic fixture below.
const HEAD_BASELINE=JSON.parse(`{"components":[{"id":"quotes","status":"missing-data","lastAttemptAt":100,"lastSuccessAt":null},{"id":"worker-budget","status":"normal","lastAttemptAt":null,"lastSuccessAt":null}],"dependencies":[{"id":"external","ready":false}],"gaps":{"rows":[{"id":"quotes","scope":"component","reason":"REASON_UNAVAILABLE","kind":"evidence-needed","action":"MATCH_EXISTING_EVIDENCE"},{"id":"external","scope":"dependency","reason":"EXTERNAL_ACCEPTANCE_UNVERIFIED","kind":"external-acceptance","action":"OBTAIN_EXTERNAL_ACCEPTANCE"}],"counts":{"evidence-needed":1,"verification-needed":0,"recovery-needed":0,"configuration-required":0,"historical-only":0,"conflict":0,"not-owner":0,"external-acceptance":1}},"trace":{"active":2,"dropped":1,"evicted":0,"issueStatus":"observed","timingStatus":"not-observed"},"resources":{"background":{"active":1,"max":2,"declaredMb":512,"maxMb":768},"risk":{"active":0,"max":1,"declaredMb":64,"maxMb":128}},"requirementMapping":{"rows":[{"id":"V3-M01","title":"仓库审计与任务去重","chapter":"2.1","requiredEvidence":"完整分支与PR依赖、原任务编号和实际运行SHA","governanceIds":[11,39,48],"linkageIds":["L40"],"status":"unverified"},{"id":"V3-M02","title":"开源接口准入与授权","chapter":"2.2–2.3","requiredEvidence":"逐接口参数、单位、免费权限、授权、限流、离线和联网证据","governanceIds":[1,40,41,43],"linkageIds":["L02"],"status":"unverified"},{"id":"V3-M03","title":"统一网关与供应商","chapter":"3.1–3.2","requiredEvidence":"所有消费者真实调用链、来源追踪与受控切换","governanceIds":[1,2,9],"linkageIds":["L01","L39"],"status":"unverified"},{"id":"V3-M04","title":"行情真实性与一致性","chapter":"4","requiredEvidence":"同股同口径、报价原时点、盘中与收盘、缺失与零","governanceIds":[2,3,4,5,6,7,10],"linkageIds":["L01","L02","L38"],"status":"unverified"},{"id":"V3-M05","title":"限流缓存与容错","chapter":"3.1–3.3","requiredEvidence":"共享缓存与并发合并、Retry-After、预算、熔断及恢复","governanceIds":[8,9,34,45,46],"linkageIds":["L39"],"status":"unverified"},{"id":"V3-M06","title":"历史数据库与时点数据","chapter":"5","requiredEvidence":"断点回补、历史股票池、披露及成分时点、防未来信息","governanceIds":[2,5,6,21,33],"linkageIds":["L04","L22"],"status":"unverified"},{"id":"V3-M07","title":"市场情绪与短线策略","chapter":"6.1","requiredEvidence":"组成指标、样本条件、计算版本及不足时未判定","governanceIds":[16,17,19],"linkageIds":["L05"],"status":"unverified"},{"id":"V3-M08","title":"题材轮动及主线","chapter":"6.2","requiredEvidence":"历史成员、调入调出、多维强度及退潮证据","governanceIds":[16,17,18,28],"linkageIds":["L05"],"status":"unverified"},{"id":"V3-M09","title":"竞价盘口与资金异动","chapter":"6.3","requiredEvidence":"竞价价量额、资金定义、异动去重与推送门禁","governanceIds":[1,2,19,29],"linkageIds":["L01","L03"],"status":"unverified"},{"id":"V3-M10","title":"龙虎榜与交易行为","chapter":"7.2","requiredEvidence":"席位出处、重复多日榜、历史表现及覆盖","governanceIds":[1,2,19,25],"linkageIds":["L02"],"status":"unverified"},{"id":"V3-M11","title":"财务估值与深度投研","chapter":"7.1/7.3","requiredEvidence":"真实披露时间、估值分母、研报及预测身份和授权","governanceIds":[1,2,7,19,27],"linkageIds":["L02"],"status":"unverified"},{"id":"V3-M12","title":"事件中心与风险联动","chapter":"7.4","requiredEvidence":"事件ID、公开时间、证据、去重、冲突及后续表现","governanceIds":[2,20,25,28,29],"linkageIds":["L03"],"status":"unverified"},{"id":"V3-M13","title":"统一策略注册","chapter":"9.1","requiredEvidence":"既有策略完整ID、版本、规则、依赖及验收状态","governanceIds":[11,16,18,48],"linkageIds":["L05"],"status":"unverified"},{"id":"V3-M14","title":"FAYO Arena 竞技场","chapter":"9.2","requiredEvidence":"实验冻结、公平分组、隔离账户、暂停退出及失败归档","governanceIds":[12,14,16,48],"linkageIds":["L04"],"status":"unverified"},{"id":"V3-M15","title":"独立账户与模拟账务","chapter":"10.2","requiredEvidence":"账户边界、资金持仓守恒、幂等、重放及独立对账","governanceIds":[12,14,41,49],"linkageIds":["L04"],"status":"unverified"},{"id":"V3-M16","title":"A股交易规则及模拟成交","chapter":"10.1","requiredEvidence":"按历史市场日期的规则、费用、流动性及不可确认成交","governanceIds":[14,17,20],"linkageIds":["L04"],"status":"unverified"},{"id":"V3-M17","title":"多角色研究与反证","chapter":"11","requiredEvidence":"共享快照、真实角色身份、支持反对证据、独立计算与预算","governanceIds":[13,19,20,26,27],"linkageIds":["L05"],"status":"unverified"},{"id":"V3-M18","title":"独立风控","chapter":"8","requiredEvidence":"独立于收益排名的拒绝门禁、组合敞口及可配置预算","governanceIds":[7,12,16,20,41],"linkageIds":["L03","L04"],"status":"unverified"},{"id":"V3-M19","title":"历史盲测与防未来函数","chapter":"12.1","requiredEvidence":"冻结数据及种子、隔离训练测试、历史池、记忆局限","governanceIds":[14,20,24],"linkageIds":["L22"],"status":"unverified"},{"id":"V3-M20","title":"基准与策略排行榜","chapter":"12.2–12.4","requiredEvidence":"匹配基准、成本与环境、统计条件和样本外状态","governanceIds":[14,16,17],"linkageIds":["L05"],"status":"unverified"},{"id":"V3-M21","title":"自动选股及次日复盘","chapter":"13.1–13.2","requiredEvidence":"不可变入选、交易日T+1/3/5/10/20、缺期不补造","governanceIds":[2,21,28],"linkageIds":["L22"],"status":"unverified"},{"id":"V3-M22","title":"成败归因与研究案例库","chapter":"13.3","requiredEvidence":"成功失败完整保留、未知归因、周期总结及可复核依据","governanceIds":[20,22,25],"linkageIds":["L22"],"status":"unverified"},{"id":"V3-M23","title":"策略生命周期","chapter":"14.1","requiredEvidence":"候选到退役的准入、衰减、重新验证与历史保留","governanceIds":[15,16,17,48],"linkageIds":["L05"],"status":"unverified"},{"id":"V3-M24","title":"新旧策略竞争","chapter":"14.2","requiredEvidence":"Champion-Challenger同条件、预设门禁、审查及回退","governanceIds":[14,16,48,49],"linkageIds":["L05"],"status":"unverified"},{"id":"V3-M25","title":"策略实验室与组合研究","chapter":"14.3–14.4","requiredEvidence":"隔离实验、资源预算、敏感性、相关性及不自动晋级","governanceIds":[12,14,18,31],"linkageIds":["L05"],"status":"unverified"},{"id":"V3-M26","title":"AI适配及自然语言研究","chapter":"15.1–15.2","requiredEvidence":"合法额度、规则降级、统一工具及可解释查询证据","governanceIds":[13,24,26,27,43],"linkageIds":["L05"],"status":"unverified"},{"id":"V3-M27","title":"Intelligent Linkage 联动","chapter":"15.3","requiredEvidence":"原40条生产者消费者和质量门禁、不循环刷新","governanceIds":[9,28,37],"linkageIds":["L01","L02","L03","L04","L39","L40"],"status":"unverified"},{"id":"V3-M28","title":"自动调度及性能预算","chapter":"16.1","requiredEvidence":"真实日历、有限重试、幂等互斥、执行窗口与资源","governanceIds":[13,31,32,33,34,35,37],"linkageIds":["L39","L40"],"status":"unverified"},{"id":"V3-M29","title":"治理与竞技场可视化","chapter":"17","requiredEvidence":"原页面真实指标、明确空态、双端及证据关联","governanceIds":[10,36,44,50],"linkageIds":["L38"],"status":"unverified"},{"id":"V3-M30","title":"飞书双通道","chapter":"16.2","requiredEvidence":"公共私密权限、原用户配置、去重限频及真实送达","governanceIds":[30,41,42],"linkageIds":["L03"],"status":"unverified"},{"id":"V3-M31","title":"自动化测试与安全","chapter":"18–19","requiredEvidence":"永久反例、准确版本、许可保密、备份回滚及无真实下单","governanceIds":[12,38,40,41,42,43,49,50],"linkageIds":["L04","L39"],"status":"unverified"},{"id":"V3-M32","title":"生产及交易日最终验收","chapter":"19.4/20H","requiredEvidence":"实际加载版本、生产稳定、连续性与到期交易日验收","governanceIds":[10,44,47,48,49,50],"linkageIds":["L01","L04"],"status":"unverified"}],"completionRate":null,"effectiveTaskDenominator":null},"localWorkflowReceipts":{"observedAt":9000,"recordedGroups":20,"matchingGroups":18,"pendingGroups":2,"pendingCandidateNumbers":[3,7]}}`);

function fixture(){
 const asOf=9000,clock=10000;
 const components=[
  {id:'quotes',status:'missing-data',lastAttemptAt:100,lastSuccessAt:null},
  {id:'worker-budget',status:'normal',lastAttemptAt:null,lastSuccessAt:null,
   scope:'declared-worker-v8-old-generation-only',
   lanes:{background:{maxWorkers:2,maxOldGenerationSizeMb:768,active:1,declaredOldGenerationSizeMb:512},
    risk:{maxWorkers:1,maxOldGenerationSizeMb:128,active:0,declaredOldGenerationSizeMb:64}}}];
 const dependencies=[{id:'external',ready:false}];
 return {clock,raw:{protocol:'fayo-system-readiness-v1',schemaVersion:1,readOnly:true,canTrade:false,canNotify:false,writesAccount:false,
  version:'v1',instanceRole:'primary',asOf,components,dependencies,
  evidenceGapLedger:gap.buildEvidenceGapLedger({components,dependencies,asOf,instanceRole:'primary',replica:false}),
  runtimeTrace:{scope:'this-process-observed-stages',active:2,dropped:1,evicted:0,diagnosticIssues:{status:'observed'},timingBreakdown:{status:'not-observed'}},
  requirementMapping:R.buildSystemReadiness({now:asOf}).requirementMapping,
  localWorkflowReceipts:{schemaVersion:1,scope:'local-workflow-file-receipts-not-acceptance',observedAt:asOf,
   recordedGroups:20,matchingGroups:18,pendingGroups:2,pendingCandidateNumbers:[3,7],
   complete:false,currentTreeTested:false,productionCertified:false},
  dtlDataReceiptReadiness:R.buildSystemReadiness({now:asOf,dtlEvidence:{},dtlEvidenceStatus:'evidence-missing'}).dtlDataReceiptReadiness,
  dtlRerunConsumerRegistry:R.buildSystemReadiness({now:asOf}).dtlRerunConsumerRegistry,
  dtlEvidenceStatus:'evidence-missing'}};
}

test('原后端三项 dtl 回执逐值投影到就绪前端诊断，且不夹带原私有 rows',()=>{
 const f=raw(),p=project(f);
 assert.equal(p.status,'observed');
 assert.ok(p.dtlRerunConsumerRegistry,'注册表投影不得缺失');
 assert.deepEqual(p.dtlRerunConsumerRegistry,f.dtlRerunConsumerRegistry,'注册表逐值一致');
 assert.equal(Object.keys(p.dtlRerunConsumerRegistry).length,Object.keys(f.dtlRerunConsumerRegistry).length);
 const d=p.dtlDataReceiptReadiness;
 assert.ok(d,'数据回执准备投影不得缺失');
 for(const k of ['schemaVersion','scope','asOf','conditionCount','checkCount','counts','fingerprint','unknownEvidenceKeyCount','acceptanceClaimed','completeCoverage','actualDispatch','researchOnly','canTrade','canNotify','canTrain','productionCertified'])
  assert.deepEqual(d[k],f.dtlDataReceiptReadiness[k],'字段 '+k+' 逐值一致');
 assert.deepEqual(d.counts,{'waiting-receipt':9,'waiting-data':8});
 assert.equal(d.checkCount,17);assert.equal(d.conditionCount,41);
 assert.equal(d.rows,undefined,'逐行原始记录不上前端');
 assert.equal(p.dtlEvidenceStatus,'evidence-missing');
 assert.equal(d.asOf,f.asOf);assert.equal(d.acceptanceClaimed,false);assert.equal(d.canTrade,false);
 assert.equal(p.dtlRerunConsumerRegistry.acceptanceClaimed,false);
});

test('伪造注册表、字段缺失、算术或权限标志一律 fail-closed 为 null',()=>{
 const base=raw();
 for(const mutate of [
  r=>delete r.gapCount,r=>{r.token='private-value-never-copy';},r=>{r.scope='other-scope';},
  r=>{r.schemaVersion=2;},r=>{r.registryValid=false;},r=>{r.acceptanceClaimed=true;},
  r=>{r.canTrade=true;},r=>{r.researchOnly=false;},r=>{r.gapCount=1;},
  r=>{r.fullyRegistered=16;},r=>{r.registeredConsume=16;},r=>{r.registeredWithdraw=16;},
  r=>{r.totalKeys=18;},r=>{r.fullyRegistered=NaN;},r=>{r.gapCount=Infinity;},
  r=>{r.totalKeys=-1;},r=>{r.registeredWithdraw=1.5;},r=>{r.gapCount='0';},
  r=>{r.gaps='none';},r=>{r.gapCount=null;}]){
  const f=clone(base);mutate(f.dtlRerunConsumerRegistry);
  const p=project(f);assert.equal(p.status,'observed');
  assert.equal(p.dtlRerunConsumerRegistry,null);
  assert.equal(p.dtlEvidenceStatus,'evidence-missing');
  assert.ok(p.dtlDataReceiptReadiness);
 }
 const absent=clone(base);delete absent.dtlRerunConsumerRegistry;
 assert.equal(project(absent).dtlRerunConsumerRegistry,null);
});

test('伪造数据回执准备范围、状态枚举、counts 与非有限值一律 fail-closed 为 null',()=>{
 const base=raw();
 for(const mutate of [
  d=>delete d.fingerprint,d=>{d.extra='private-value-never-copy';},
  d=>{d.scope='dtl-accepted';},d=>{d.schemaVersion=2;},d=>{d.asOf=base.asOf+1;},
  d=>{d.checkCount=18;},d=>{d.conditionCount=NaN;},d=>{d.unknownEvidenceKeyCount=Infinity;},
  d=>{d.counts={'ready-to-accept':17};},d=>{d.counts['waiting-receipt']=10;},
  d=>{d.counts['waiting-receipt']=NaN;},d=>{d.rows[0].status='accepted';},
  d=>{d.rows.pop();},d=>{d.fingerprint='not-a-digest';},d=>{d.acceptanceClaimed=true;},
  d=>{d.completeCoverage=true;},d=>{d.actualDispatch=true;},d=>{d.researchOnly=false;},
  d=>{d.canTrade=true;},d=>{d.canNotify=true;},d=>{d.canTrain=true;},
  d=>{d.productionCertified=true;},d=>{d.counts=null;},d=>{d.rows='not-an-array';}]){
  const f=clone(base);mutate(f.dtlDataReceiptReadiness);
  const p=project(f);assert.equal(p.status,'observed');
  assert.equal(p.dtlDataReceiptReadiness,null);
  assert.deepEqual(p.dtlRerunConsumerRegistry,base.dtlRerunConsumerRegistry);
 }
 for(const status of ['made-up','',null,17]){
  const f=clone(base);f.dtlEvidenceStatus=status;
  assert.equal(project(f).dtlEvidenceStatus,null);
 }
 const absent=clone(base);delete absent.dtlDataReceiptReadiness;
 assert.equal(project(absent).dtlDataReceiptReadiness,null);
 const json=clone(base);json.dtlDataReceiptReadiness.token='private-value-never-copy';
 json.dtlRerunConsumerRegistry.token='private-value-never-copy';
 assert.doesNotMatch(JSON.stringify(project(json)),/private-value-never-copy/);
});

test('合法缺口的注册表保持缺口与未验收，不把未注册写成已验收或零',()=>{
 const f=raw(),r=f.dtlRerunConsumerRegistry;
 r.fullyRegistered=16;r.gapCount=1;r.registeredConsume=16;r.registeredWithdraw=17;
 r.gaps=[{key:'source-scope-receipt',conditionIds:['09.a'],owner:'DAT/C',kind:'receipt',missingActions:['consume','withdraw'],gap:'no-original-consumer-in-repo',resolution:'catalog owner registers consume/withdraw in code review'}];
 const p=project(f);assert.equal(p.status,'observed');
 assert.equal(p.dtlRerunConsumerRegistry.gapCount,1);
 assert.equal(p.dtlRerunConsumerRegistry.fullyRegistered,16);
 assert.equal(p.dtlRerunConsumerRegistry.acceptanceClaimed,false);
 assert.equal(p.dtlRerunConsumerRegistry.canTrade,false);
 assert.equal(p.dtlRerunConsumerRegistry.researchOnly,true);
 assert.equal(p.dtlRerunConsumerRegistry.registryValid,true);
 assert.deepEqual([...new Set(p.components.map(c=>c.status))].sort(),['unverified']);
 assert.equal(summarizeReadinessDisplay(p).total,p.components.length);
 assert.equal(Object.keys(p.dtlDataReceiptReadiness.counts).every(k=>['waiting-receipt','waiting-data','ready-to-consume','invalid-receipt'].includes(k)),true);
});

test('既有七项投影与 HEAD 基线逐字段一致，三项新字段不改变它们',()=>{
 const f=fixture(),p=projectReadinessDiagnostics(f.raw,{now:f.clock,expectedVersion:'v1'});
 assert.equal(p.status,'observed');assert.equal(p.ageMs,1000);
 assert.deepEqual(pick(p),HEAD_BASELINE);
 assert.ok(p.dtlDataReceiptReadiness);assert.ok(p.dtlRerunConsumerRegistry);
 assert.equal(p.dtlEvidenceStatus,'evidence-missing');
 assert.equal(Object.keys(projectReadinessDiagnostics(f.raw,{now:f.clock})).length,15,'仅追加三项');
 assert.equal(summarizeReadinessDisplay(p).counts['missing-data'],1);
});

// Minimal DOM harness (pattern from tests/intelligence-view-attempt-coverage-readout.test.mjs).
class Element{
 constructor(tag='div'){this.tagName=tag;this.children=[];this.attrs={};this.dataset={};this.listeners={};this.text='';this.disabled=false;this.value='';}
 get childNodes(){return this.children;}
 get textContent(){return this.text+this.children.map(c=>c instanceof Element?c.textContent:String(c)).join('');}
 set textContent(v){this.text=v==null?'':String(v);this.children=[];}
 append(...nodes){this.children.push(...nodes);}
 replaceChildren(...nodes){this.text='';this.children=[];this.append(...nodes);}
 setAttribute(k,v){this.attrs[k]=String(v);if(k.startsWith('data-'))this.dataset[k.slice(5).replace(/-([a-z])/g,(_,c)=>c.toUpperCase())]=String(v);}
 addEventListener(k,fn){this.listeners[k]=fn;}
 querySelector(sel){return this.querySelectorAll(sel)[0]??null;}
 querySelectorAll(sel){const out=[];const walk=n=>{for(const c of n.children)if(c instanceof Element){if(match(c,sel))out.push(c);walk(c);}};walk(this);return out;}
 isEqualNode(){return false;}
}
function match(node,sel){
 if(sel.startsWith('.'))return (node.attrs.class||'').split(' ').includes(sel.slice(1));
 const m=/^([a-z]+)((?:\[[^\]]+\])*)$/.exec(sel);if(!m||node.tagName!==m[1])return false;
 return [...m[2].matchAll(/\[([^\]=]+)(?:=([^\]]+))?\]/g)].every(([,key,value])=>
  value!==undefined?Object.hasOwn(node.attrs,key)&&node.attrs[key]===value:Object.hasOwn(node.attrs,key));
}
const walk=(node,fn)=>{if(!(node instanceof Element))return;fn(node);for(const c of node.children)walk(c,fn);};
const tags=(node,name)=>{const out=[];walk(node,n=>{if(n.tagName===name)out.push(n);});return out;};
const detailsOf=node=>tags(node,'details').filter(n=>n.dataset.readinessDetail==='dtl-receipts');
const HEAD_REQUESTS=['/api/lock/status','/api/lock/phone','/api/diag','/api/settings/feishu'];
async function render(t,state){
 const saved={Node:globalThis.Node,document:globalThis.document,setTimeout:globalThis.setTimeout,setInterval:globalThis.setInterval};
 let timers=0;
 globalThis.Node=Element;
 globalThis.document={createElement:tag=>new Element(tag),createTextNode:v=>{const n=new Element('#text');n.textContent=v;return n;},activeElement:null};
 globalThis.setTimeout=(...a)=>{timers++;return saved.setTimeout(...a);};
 globalThis.setInterval=(...a)=>{timers++;return saved.setInterval(...a);};
 t.after(()=>Object.assign(globalThis,saved));
 const calls=[],ctx={role:'edit',auth:{appVer:'v1'},state:{systemReadiness:state},
  api:async(url,options)=>{calls.push({url,options});return null;},onState(){},navigate(){}};
 const root=view.renderOperations({view:'settings',sub:'diagnostics'},ctx);
 await new Promise(resolve=>setImmediate(resolve));
 return {root,calls,timers,urls:calls.map(c=>c.url),details:detailsOf(root)};
}

test('面板只读展示三项 dtl 字段，且沿用既有请求集合、无新定时器或控件',async t=>{
 const f=raw(),{root,calls,urls,timers,details}=await render(t,f);
 assert.equal(details.length,1,'只读展示只出现一次');
 assert.deepEqual(urls,HEAD_REQUESTS,'不新增请求');
 assert.equal(calls.every(c=>!/dtl|readiness/i.test(c.url)),true);
 assert.equal(timers,0,'不新增定时器');
 const block=details[0],text=block.textContent;
 for(const label of ['DTL 数据回执准备','DTL 重跑消费者注册','DTL 证据状态'])assert.match(text,new RegExp(label));
 assert.match(text,/dtl-data27-receipt14-preparation-only/);
 assert.match(text,/41 \/ 17/);
 assert.match(text,/waiting-receipt 9 · waiting-data 8/);
 assert.match(text,/17 \/ 17/);
 assert.match(text,/evidence-missing/);
 assert.match(text,/验收声明 false/);
 assert.match(text,/不把未注册写成已验收/);
 assert.doesNotMatch(text,/验收声明 true|验收已完成/);
 for(const name of ['button','input','form','select','a'])assert.equal(tags(block,name).length,0,'不得新增可操作控件');
 assert.equal(tags(block,'dl').length,1);assert.ok(tags(block,'dt').length>=9);
 let listeners=0;walk(block,n=>{listeners+=Object.keys(n.listeners).length;});assert.equal(listeners,0);
 assert.match(root.textContent,/后端原始运行回执/);
 assert.match(root.textContent,/V3 需求与原治理编号/);
});

test('三项回执缺失或非有限时面板只显示待核验，不补零也不新增请求',async t=>{
 for(const mutate of [r=>{delete r.dtlDataReceiptReadiness;delete r.dtlRerunConsumerRegistry;delete r.dtlEvidenceStatus;},
  r=>{r.dtlRerunConsumerRegistry.fullyRegistered=NaN;r.dtlDataReceiptReadiness.counts['waiting-receipt']=Infinity;r.dtlEvidenceStatus='made-up';}]){
  const f=raw();mutate(f);
  const {urls,timers,details}=await render(t,f);
  assert.equal(details.length,1);
  const text=details[0].textContent;
  assert.match(text,/DTL 数据准备回执未取得或校验失败/);
  assert.match(text,/DTL 消费者注册表未取得或校验失败/);
  assert.match(text,/DTL 证据状态待核验/);
  assert.doesNotMatch(text,/41 \/ 17|17 \/ 17/);
  assert.deepEqual(urls,HEAD_REQUESTS);assert.equal(timers,0);
 }
});
