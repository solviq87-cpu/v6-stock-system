import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {pairedFactorDiagnostics}=require('../src/core/fayo-research-governance');
const {buildGovernance}=require('../src/core/fayo-research-governance');
const {researchCohortCoverage}=require('../src/core/research-cohort-coverage');
const {buildIntelligenceResearch}=require('../src/core/intelligence-research');
const view=await import('../public/nova/intelligence-view.mjs');
const {attemptCoverageReadoutView,ATTEMPT_COVERAGE_NOTE,ATTEMPT_COVERAGE_STATUSES,
 ATTEMPT_COVERAGE_FACTOR_FIELDS}=await import('../public/nova/attempt-coverage-readout.mjs');
// Element/DOM harness pattern from tests/intelligence-view-industry-horizon-readout.test.mjs:13-45.
class Element {
 constructor(tag){this.tagName=tag;this.children=[];this.dataset={};this.attrs={};this.text='';this.listeners={};this.nodeType=1;
  this.classList={add(){},remove(){}};}
 get nodeName(){return this.tagName;}
 get firstChild(){return this.children[0]??null;}
 get childNodes(){return this.children;}
 get lastChild(){return this.children.at(-1)??null;}
 get attributes(){return Object.entries(this.attrs).map(([name,value])=>({name,value}));}
 replaceChildren(...nodes){this.children=nodes;this.text='';}
 addEventListener(name,handler){this.listeners[name]=handler;}
 dispatch(name){this.listeners[name]?.({currentTarget:this,target:this});}
 append(...nodes){this.children.push(...nodes);}
 setAttribute(key,value){this.attrs[key]=String(value);}
 getAttribute(key){return Object.hasOwn(this.attrs,key)?this.attrs[key]:null;}
 hasAttribute(key){return Object.hasOwn(this.attrs,key);}
 removeAttribute(key){delete this.attrs[key];}
 matches(){return false;}
 insertBefore(node,ref){const i=ref?this.children.indexOf(ref):-1;if(i<0)this.children.push(node);else this.children.splice(i,0,node);}
 get textContent(){return this.text+this.children.map(child=>child instanceof Element?child.textContent:String(child)).join(' ');}
 set textContent(value){this.text=String(value);this.children=[];}
}
function walk(node,visit){(function go(n){if(!(n instanceof Element))return;visit(n);for(const c of n.children||[])go(c);})(node);}
function tags(node,name){const out=[];walk(node,n=>{if(n.tagName===name)out.push(n);});return out;}
function details(node,label){return tags(node,'details').filter(d=>d.children[0]?.tagName==='summary'&&d.children[0].textContent===label);}
function panels(root,title){return tags(root,'section').filter(s=>s.children[0]?.tagName==='h3'&&s.children[0].textContent===title);}
const factLabels=node=>tags(node,'dt').map(d=>d.textContent);
function textWithout(node,...exclude){
 if(exclude.includes(node))return null;
 if(!(node instanceof Element))return String(node);
 return node.text+node.children.map(c=>textWithout(c,...exclude)).filter(part=>part!==null).join(' ');
}
const TITLE='描述性研究尝试覆盖（只读）',PANEL='L2 · 策略健康与模型治理';
const day='2026-03-01',now=Date.parse(day+'T00:00:00+08:00');
const markets=['SH','SZ'];
const codes={SH:['600001','600002','600003','600004','600005'],SZ:['000001','000002','000003','000004','000005']};
const days=(start,n)=>Array.from({length:n},(_,i)=>new Date(Date.parse(start+'T00:00:00Z')+i*86400000).toISOString().slice(0,10));
const nextDay=d=>new Date(Date.parse(d+'T00:00:00Z')+86400000).toISOString().slice(0,10);
function drift(){
 const samples=[];
 for(const [start,offset,sign] of [['2026-01-05',0,1],['2026-02-02',3,-1]])
  for(const d of days(start,10))for(const market of markets)codes[market].forEach((code,i)=>{
   samples.push({day:d,market,code,targetDay:nextDay(d),labelKnownAt:Date.parse(d+'T16:00:00+08:00'),
    values:{'F-01':i+1+offset},returnPct:sign*(i+1)/100,definitionFingerprints:{'F-01':'same-definition-v1'}});
  });
 const walkforward={folds:[
  {status:'evaluated',ranges:{test:{start:'2026-01-05',end:'2026-01-16'}}},
  {status:'evaluated',ranges:{test:{start:'2026-02-02',end:'2026-02-13'}}}]};
 return pairedFactorDiagnostics(samples,walkforward,{now});
}
// Real producer chain: research-workspace-job -> buildIntelligenceResearch ->
// buildGovernance -> factorAttemptCoverageReadout, reused here as a fixture.
const rows=[{id:'a',market:'CN',code:'600000',day,values:{A:0,B:1}},
 {id:'b',market:'CN',code:'600001',day,values:{A:null,B:2}},
 {id:'c',market:'CN',code:'600000',day,values:{A:1}}];
const alignment={samples:[{...rows[0],returnPct:0,canTrade:false}],
 rejected:[{...rows[1],reason:'unmatured-label'},{...rows[2],reason:'duplicate-symbol-day-check'}]};
const direct=researchCohortCoverage(rows,alignment,['A','B','C']);
const readoutOf=(input,clock=now)=>buildGovernance({factorAttemptCoverage:input,now:clock}).factorAttemptCoverageReadout;
const validReadout=readoutOf(direct);
assert.equal(validReadout.status,'descriptive-unverified');
assert.equal(validReadout.attempts,3);
assert.equal(validReadout.aligned,1);
assert.equal(validReadout.coverage,1/3);
const unknownReadout=readoutOf(undefined);
assert.equal(unknownReadout.status,'unknown');
function governance(d,r){
 return {schemaVersion:1,mode:'fayo-research-governance-readonly',asOf:now,
  decay:{status:'unverified',reasons:[{code:'FACTOR_IC_DETERIORATION',meaning:'独立窗口 IC 下滑，仅为因子表现复核线索'}],verifiedDecay:false,drift:d},
  factors:[{factorId:'F-01',trainingIC:.5,validationIC:.3,holdoutIC:-1,holdoutDays:10,coverage:1,reviewCandidate:'review-decay'}],
  modelLibraryRights:{codeVersionPinned:2},modelComparison:{currentVersion:3,pairedRows:12,descriptiveGain:false,approvalEligible:false},
  environments:{byRegime:{},byStrategy:{}},executionAttribution:{},probability:{},
  ...(r?{factorAttemptCoverageReadout:r}:{}),
  canTrade:false,canApprove:false,canNotify:false,productionWeightsChanged:false,writesAccount:false};
}
function make(readout=structuredClone(validReadout),mutateGovernance=()=>{}){
 const g=governance(drift(),readout);mutateGovernance(g);
 return {authority:'fayo-intelligence-research',day,generatedAt:now,governance:g,
  quality:{},factors:{},walkforward:{},feedback:{},templates:{}};
}
function setDom(t){
 const saved={document:globalThis.document,Node:globalThis.Node,fetch:globalThis.fetch};
 globalThis.Node=Element;
 globalThis.document={createElement:tag=>new Element(tag),createTextNode:text=>Object.assign(new Element('#text'),{nodeType:3,textContent:text})};
 globalThis.fetch=()=>{throw Error('unexpected fetch');};
 t.after(()=>{globalThis.document=saved.document;globalThis.Node=saved.Node;globalThis.fetch=saved.fetch;});
}
// Real consumer: createIntelligenceCenter -> load -> api -> researchPanels -> L2.
async function render(t,data){
 setDom(t);
 const calls=[],ctx={canEdit:true,api:async(url,options)=>{
  calls.push({url,options});
  return url.startsWith('/api/decision-center/research')?{ok:true,authority:'fayo-intelligence-research',result:data}:null;
 }};
 const root=view.createIntelligenceCenter(ctx);
 root.open=true;root.dispatch('toggle');
 await new Promise(resolve=>setTimeout(resolve,0));
 return {root,calls,l2:panels(root,PANEL)[0],block:details(root,TITLE)[0]};
}
// Whole-tree text of the L2 panel at HEAD (WB-72 drift + WB-79 detail), with
// the WB-82 detail absent. Kept verbatim as the non-regression text contract.
const HEAD_L2_TEXT="L2 · 策略健康与模型治理 研究诊断不改变原生产参数。独立样本、连续权益或执行依据不足时保持未验证。 衰减线索：独立窗口 IC 下滑，仅为因子表现复核线索 配对漂移诊断（只读） 前序测试窗口 2026-01-05 至 2026-01-16 · 近期测试窗口 2026-02-02 至 2026-02-13。两窗口不相交；诊断状态 matched-window-diagnostics · verifiedDecay:false（衰减未验证） · canTrade:false（不授予交易权限）。 政策门槛：最少 10 个有效交易日 / 每市场最少 5 只证券 · 日覆盖门槛 80.0% · IC 下滑阈值 0.050 · 标准化位移阈值 1.000。 市场：SH、SZ · 配对证券数 10 · 配对样本行 前序 100 / 近期 100 · 配对日覆盖 前序 100.0% / 近期 100.0%。 因子 定义相容 诊断状态 IC 变化（描述性） 标准化位移 IC 下滑提示 分布变化提示 前序平均 IC 近期平均 IC 前序均值 近期均值 前序标准差 近期标准差 前序有效日 近期有效日 前序样本数 近期样本数 F-01 是 descriptive-matched -2.000 2.121 是 是 1.000 -1.000 3.000 6.000 1.414 1.414 10 10 100 100 两独立测试窗、同一因子定义与覆盖门槛下的描述性未验证配对诊断；IC 变化与标准化位移只是复核线索，不构成因果归因、衰减认证或策略晋级。 独立样本、同定义、日覆盖与有效交易日门槛只用于界定可比口径；缺项一律未知，不补零、不推算，也不改变原风险阈值、生产权重或审批与交易权限。 模型资料库：源码、权重与数据许可分列 源码固定版本 2 项；权重及训练数据许可尚未独立认证，不代表可安装或运行。 原目录及逐项许可声明 {\n  \"codeVersionPinned\": 2\n} 同口径因子体检 因子 训练 IC 时间外 IC 样本外 IC 样本外交易日 覆盖 冗余 复核状态 F-01 0.500 0.300 -1.000 10 100.0% 未确认 复核关联下降 当前模型与前瞻候选对照 原批准版本 3 · 已结算配对 12 条 · 增益未建立 未成交、未平仓与无效引用计入覆盖缺口。完整队列、固定试验收口与原风险回执未齐时保留当前版本。 升级证据：尚未齐备 原模型版本、费用压力与逐日对照 {\n  \"currentVersion\": 3,\n  \"pairedRows\": 12,\n  \"descriptiveGain\": false,\n  \"approvalEligible\": false\n} 原市场环境与适用范围 沿原冻结计划的环境与策略标签分组。不同分组不是同一队列的因果对照，也不改变原风险阈值。 尚无可核对的同环境原结算样本。 环境、情绪与适用范围原始统计 {\n  \"byRegime\": {},\n  \"byStrategy\": {}\n} 费用、净结算与尚未归因项目 {} 规则分不是概率；历史频率与模型事件估计分别标注。无独立校准认证不得显示为可信概率。 概率展示合同 {}";

test('状态枚举与逐因子白名单字段与原只读合同一致',()=>{
 assert.deepEqual([...ATTEMPT_COVERAGE_STATUSES],['unknown','descriptive-unverified']);
 assert.deepEqual([...ATTEMPT_COVERAGE_FACTOR_FIELDS],['factorId','attempts','observed',
  'unknown','observedZero','aligned','notAlignedOrUnknown','coverage']);
 assert.match(ATTEMPT_COVERAGE_NOTE,/描述性尝试覆盖，不是因子晋级、训练批准或交易权限；未知不填 0/);
});

test('合法 descriptive-unverified 时尝试数、对齐、覆盖与逐因子记录确实渲染',async t=>{
 const {root,calls,l2,block}=await render(t,make());
 assert.ok(l2,'原 L2 面板仍存在');
 assert.equal(details(root,TITLE).length,1,'只读展示只出现一次');
 assert.equal(tags(block,'table').length,1);
 const text=block.textContent;
 assert.match(text,/描述性研究尝试覆盖（只读）/);
 assert.match(text,/描述性未验证回执：descriptive-unverified/);
 assert.match(text,/research-attempt-coverage-v1/);
 assert.match(text,/研究尝试数 3/);
 assert.match(text,/已对齐尝试 1/);
 assert.match(text,/排除尝试 2/);
 assert.match(text,/重复检查 1/);
 assert.match(text,/对齐覆盖比例 33\.3%/);
 assert.match(text,/逐因子记录 3/);
 assert.match(text,/原拒绝原因 · duplicate-symbol-day-check 1/);
 assert.match(text,/描述性尝试覆盖，不是因子晋级、训练批准或交易权限；未知不填 0/);
 assert.match(text,/未知不填 0；未观测不写成失败或零/);
 for(const label of ['因子','尝试数','已观察','未知','观察为零','已对齐',
  '未对齐或未知','对齐覆盖比例'])assert.match(text,new RegExp(label),'列 '+label);
 const body=tags(block,'tbody')[0];
 assert.ok(body,'逐因子表体存在');
 assert.equal(tags(body,'tr').length,validReadout.factors.length,'逐因子逐项');
 for(const id of ['A','B','C'])assert.match(body.textContent,new RegExp('\\b'+id+'\\b'),'因子 '+id);
 assert.match(body.textContent,/33\.3%/);
 assert.doesNotMatch(text,/可晋级|晋级结论|可信概率|概率校准|已认证/);
 assert.deepEqual(calls.map(c=>c.url),['/api/decision-center/visuals?','/api/decision-center/research'],'无额外请求');
 for(const name of ['button','a','form','input','select'])assert.equal(tags(block,name).length,0,'只读块内没有 '+name);
});

test('未知整块未知且可核原因确实渲染，计数保持 null、逐因子为空、不补零',async t=>{
 const {block,calls}=await render(t,make(structuredClone(unknownReadout)));
 assert.ok(block,'未知时整块仍在');
 const text=block.textContent;
 assert.match(text,/描述性研究尝试覆盖未知/);
 assert.match(text,/可核原因：missing-attempt-coverage/);
 assert.match(text,/不生成指标、不补零/);
 assert.equal(tags(block,'table').length,0,'不产逐因子指标表');
 assert.deepEqual(factLabels(block).filter(x=>/研究尝试数|对齐覆盖比例|逐因子记录/.test(x)),[],'不显示计数指标');
 assert.doesNotMatch(text,/33\.3%/);
 assert.doesNotMatch(text,/可晋级|晋级结论|可信概率/);
 for(const tag of ['button','a','form','input'])assert.equal(tags(block,tag).length,0);
 assert.deepEqual(calls.map(c=>c.url),['/api/decision-center/visuals?','/api/decision-center/research']);
 const projection=attemptCoverageReadoutView(make(structuredClone(unknownReadout)));
 assert.equal(projection.status,'unknown');
 assert.equal(projection.reason,'missing-attempt-coverage');
 for(const key of ['attempts','aligned','excluded','duplicateChecks','coverage'])
  assert.equal(projection[key],null,key+' 不补零');
 assert.deepEqual(projection.rows,[]);
 assert.deepEqual(projection.factors,[]);
 assert.equal(projection.facts[0].label,'可核原因');
});

test('篡改权限标志、重复 factorId、算术不自洽、未来时点等一律整块未知',async t=>{
 const cases=[
  {name:'readout.canTrade:true',mutate:r=>{r.canTrade=true;},expect:/canTrade/},
  {name:'readout.canApprove:true',mutate:r=>{r.canApprove=true;},expect:/canApprove/},
  {name:'readout.researchOnly:false',mutate:r=>{r.researchOnly=false;},expect:/researchOnly/},
  {name:'governance.canTrade:true',governance:g=>{g.canTrade=true;},expect:/canTrade/},
  {name:'governance.mode 不符',governance:g=>{g.mode='other';},expect:/治理模式/},
  {name:'governance.schemaVersion:2',governance:g=>{g.schemaVersion=2;},expect:/schemaVersion/},
  {name:'重复 factorId',mutate:r=>{r.factors[1].factorId=r.factors[0].factorId;},expect:/factorId/},
  {name:'逐因子 observed+unknown 不自洽',mutate:r=>{r.factors[0].unknown=99;},expect:/算术/},
  {name:'逐因子 aligned+notAlignedOrUnknown 不自洽',mutate:r=>{r.factors[0].notAlignedOrUnknown=0;},expect:/算术/},
  {name:'逐因子 attempts 与总数不自洽',mutate:r=>{r.factors[0].attempts=7;},expect:/attempts/},
  {name:'逐因子 coverage 与对齐不自洽',mutate:r=>{r.factors[0].coverage=.9;},expect:/coverage/},
  {name:'总 coverage 与对齐不自洽',mutate:r=>{r.coverage=.75;},expect:/coverage/},
  {name:'总计数算术不自洽',mutate:r=>{r.aligned=3;},expect:/算术|计数/},
  {name:'未来 asOf',mutate:r=>{r.asOf=Date.now()+86400000;},expect:/asOf/},
  {name:'readout.asOf 晚于报告日',mutate:r=>{r.asOf=Date.parse('2026-03-02T00:00:00Z');},expect:/asOf|报告日/},
  {name:'mode 不符',mutate:r=>{r.mode='research-attempt-coverage-v2';},expect:/mode/},
  {name:'status 不符',mutate:r=>{r.status='certified';},expect:/status/},
  {name:'未知态仍带因子',readout:()=>{const r=structuredClone(unknownReadout);r.factors=structuredClone(validReadout.factors);return r;},expect:/factors/},
  {name:'未知态计数补零',readout:()=>{const r=structuredClone(unknownReadout);r.attempts=0;return r;},expect:/未知不填 0|attempts/},
  {name:'非法 64hex 指纹',mutate:r=>{r.fingerprint='z'.repeat(64);},expect:/fingerprint/},
  {name:'note 篡改',mutate:r=>{r.note='可晋级';},expect:/note/},
  {name:'limitations 篡改',mutate:r=>{r.limitations[0]='概率校准';},expect:/limitations/},
  {name:'reasons 负值',mutate:r=>{r.reasons['unmatured-label']=-1;},expect:/reasons/},
  {name:'多余字段',mutate:r=>{r.canPromote=true;},expect:/canPromote/},
  {name:'缺少 note',mutate:r=>{delete r.note;},expect:/note/}
 ];
 for(const {name,readout,mutate=()=>{},governance:mutateGovernance=()=>{},expect} of cases){
  const value=readout?readout():structuredClone(validReadout);
  mutate(value);
  const base=textWithout((await render(t,make(null,mutateGovernance))).l2);
  const {root,block,calls}=await render(t,make(value,mutateGovernance));
  assert.ok(block,'整块仍显示：'+name);
  const text=block.textContent;
  assert.match(text,/描述性研究尝试覆盖未知/,name);
  assert.match(text,/可核原因：/,name);
  assert.match(text,/不生成指标、不补零/,name);
  assert.match(text,expect,name);
  assert.equal(tags(block,'table').length,0,name+' 不产指标表');
  assert.deepEqual(factLabels(block).filter(x=>/研究尝试数|对齐覆盖比例|逐因子记录/.test(x)),[],name+' 不显示计数指标');
  assert.doesNotMatch(text,/33\.3%/,name);
  assert.equal(textWithout(panels(root,PANEL)[0],block),base,name+' 既有 L2 逐字不变');
  assert.deepEqual(calls.map(c=>c.url),['/api/decision-center/visuals?','/api/decision-center/research'],name+' 无额外请求');
 }
});

test('既有 L2 面板除新增 detail 外整树文本与 detail 顺序逐字不变',async t=>{
 const absent=await render(t,make(null));
 assert.equal(absent.block,undefined,'WB-72 旧夹具不含该字段时不新增块');
 assert.equal(absent.l2.textContent,HEAD_L2_TEXT,'旧夹具整树文本与 HEAD 逐字一致');
 const baseText=textWithout(absent.l2);
 assert.deepEqual(tags(absent.l2,'details').map(d=>d.children[0]?.textContent),[
  '配对漂移诊断（只读）','模型资料库：源码、权重与数据许可分列','原目录及逐项许可声明',
  '同口径因子体检','当前模型与前瞻候选对照','原模型版本、费用压力与逐日对照',
  '原市场环境与适用范围','环境、情绪与适用范围原始统计','费用、净结算与尚未归因项目',
  '概率展示合同']);
 const variants=[
  structuredClone(validReadout),structuredClone(unknownReadout),
  (()=>{const r=structuredClone(validReadout);r.canTrade=true;return r;})(),
  (()=>{const r=structuredClone(validReadout);r.factors[1].factorId=r.factors[0].factorId;return r;})(),
  (()=>{const r=structuredClone(validReadout);r.asOf=Date.now()+86400000;return r;})()
 ];
 for(const readout of variants){
  const {root,block,calls,l2}=await render(t,make(readout));
  assert.equal(details(root,TITLE).length,1);
  assert.ok(block.textContent.length>0,'新增 detail 有内容');
  assert.equal(textWithout(l2,block),baseText,'剔除新增 detail 后整树文本 IDENTICAL');
  assert.deepEqual(tags(l2,'details').map(d=>d.children[0]?.textContent)
   .filter(label=>label!=='尝试、对齐、排除原因与限制原始回执'),[
   '配对漂移诊断（只读）',TITLE,'模型资料库：源码、权重与数据许可分列','原目录及逐项许可声明',
   '同口径因子体检','当前模型与前瞻候选对照','原模型版本、费用压力与逐日对照',
   '原市场环境与适用范围','环境、情绪与适用范围原始统计','费用、净结算与尚未归因项目',
   '概率展示合同']);
  assert.doesNotMatch(block.textContent,/可晋级|晋级结论|可信概率/);
  assert.deepEqual(calls.map(c=>c.url),['/api/decision-center/visuals?','/api/decision-center/research']);
 }
});

test('真实研究链回执进入 L2：有冻结观察为描述性未验证，缺省为整块未知',async t=>{
 const auditDay='2026-11-10',auditNow=Date.parse(auditDay+'T16:00:00+08:00');
 const signalAt=Date.parse(auditDay+'T15:05:00+08:00');
 const frozenObservations=[{captureProtocol:'center-hfq-history-v1',market:'CN',code:'600001',
  day:auditDay,id:'check-1',originCheckId:'origin-1',signalAt,
  recordedAt:new Date(signalAt).toISOString(),values:{'TL-01':1},
  evidence:{'TL-01':{knownAt:signalAt-1000}}}];
 const produced=buildIntelligenceResearch({day:auditDay,now:auditNow,frozenObservations})
  .governance.factorAttemptCoverageReadout;
 assert.equal(produced.status,'descriptive-unverified');
 assert.equal(produced.asOf,auditNow);
 const data=make(produced);data.day=auditDay;
 const {block}=await render(t,data);
 assert.match(block.textContent,/描述性未验证回执：descriptive-unverified/);
 assert.match(block.textContent,/研究尝试数 1/);
 assert.equal(tags(tags(block,'tbody')[0],'tr').length,produced.factors.length);
 const empty=buildIntelligenceResearch({day:auditDay,now:auditNow})
  .governance.factorAttemptCoverageReadout;
 assert.equal(empty.status,'unknown');
 const data2=make(empty);data2.day=auditDay;
 const r2=await render(t,data2);
 assert.match(r2.block.textContent,/可核原因：no-observations/);
 assert.equal(tags(r2.block,'table').length,0);
});

test('attemptCoverageReadoutView 是纯数据投影，不触碰 DOM、不改原报告、不补零或产出概率',()=>{
 const report=make();
 const before=JSON.stringify(report);
 const projection=attemptCoverageReadoutView(report);
 assert.equal(JSON.stringify(report),before,'纯只读投影不修改原治理报告');
 assert.equal(projection.status,'descriptive-unverified');
 assert.equal(projection.title,TITLE);
 assert.equal(projection.rows.length,validReadout.factors.length);
 assert.equal(projection.factors,projection.rows);
 assert.deepEqual(Object.keys(projection.rows[0]).sort(),[...ATTEMPT_COVERAGE_FACTOR_FIELDS].sort());
 assert.ok(projection.facts.every(f=>typeof f.label==='string'&&typeof f.value!=='function'));
 assert.match(projection.description,new RegExp(ATTEMPT_COVERAGE_NOTE.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')));
 assert.match(projection.limits.join(' '),/未知不填 0/);
 assert.equal(projection.canTrade,false);
 assert.equal(projection.researchOnly,true);
 const serialized=JSON.stringify(projection);
 assert.doesNotMatch(serialized,/晋级结论|可晋级|可信概率/);
 const frozen=Object.freeze(make(Object.freeze(structuredClone(validReadout))));
 const frozenBefore=JSON.stringify(frozen);
 assert.equal(attemptCoverageReadoutView(frozen).status,'descriptive-unverified');
 assert.equal(JSON.stringify(frozen),frozenBefore,'冻结报告也只读');
});
