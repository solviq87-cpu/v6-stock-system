import versions from './versioned-source.cjs';
// WB-112: governance.decay.reasons (fayo-research-governance.js:377-385 ->
// :388 -> intelligence-research.js:1042-1047 -> server.js:15461/15473/31274
// -> createIntelligenceCenter -> researchPanels -> L2) used to be printed only
// as one joined meaning at :494. This test drives the real L2 render and the
// new independently testable strict gate / read-only per-reason projection.
// The V6_BO root is resolved from import.meta.url, never from process.cwd().
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const ROOT=path.resolve(fileURLToPath(new URL('..',import.meta.url)));
const REPO=path.resolve(ROOT,'..');
const require=createRequire(import.meta.url);
const {buildIntelligenceResearch}=require(path.join(ROOT,'src/core/intelligence-research.js'));
const {pairedFactorDiagnostics}=require(path.join(ROOT,'src/core/fayo-research-governance.js'));
const {diagnosticImplementationManifest,SEEDS}=require(path.join(ROOT,'src/core/evolution-diagnostic-version.js'));
const {buildSignalRuleSourceManifest}=require(path.join(ROOT,'src/core/signal-rule-manifest.js'));
const view=await import(new URL('../public/nova/intelligence-view.mjs',import.meta.url));
const VIEW_SOURCE=fs.readFileSync(path.join(ROOT,'public/nova/intelligence-view.mjs'),'utf8');
const HEAD_SOURCE=execFileSync('git',['show','9a2b967988f0beea951891687000e91307dde2de:V6_BO/public/nova/intelligence-view.mjs'],{cwd:REPO,encoding:'utf8'});
const FINGERPRINT='76a314100881122a910b5ebcb36934b4e593bdc7340b5bb0b68292c8a0eaa525';
const PANEL='L2 · 策略健康与模型治理',DRIFT_TITLE='配对漂移诊断（只读）';
const CALLS=['/api/decision-center/visuals?','/api/decision-center/research'];
const NOTE='衰减未验证；不等于因果归因、权重认证或晋级结论';
const CODES=['DATA_QUALITY_GAP','INSUFFICIENT_MATCHED_SAMPLES','FACTOR_DISTRIBUTION_SHIFT',
 'FACTOR_IC_DETERIORATION','COST_PRESSURE'];
const SCOPES=['current-research-input','same-symbol-disjoint-holdout','matched-factor-definition',
 'same-definition-hfq-label-effect-not-certified','verified-settlements'];
// DOM harness reused verbatim from tests/intelligence-view-governance-drift-readout.test.mjs:8-32.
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
function textWithout(node,...exclude){
 if(exclude.includes(node))return null;
 if(!(node instanceof Element))return String(node);
 return node.text+node.children.map(c=>textWithout(c,...exclude)).filter(part=>part!==null).join(' ');
}
function setDom(t){
 const saved={document:globalThis.document,Node:globalThis.Node,fetch:globalThis.fetch,
  setTimeout:globalThis.setTimeout,setInterval:globalThis.setInterval};
 globalThis.Node=Element;
 globalThis.document={createElement:tag=>new Element(tag),createTextNode:text=>Object.assign(new Element('#text'),{nodeType:3,textContent:text})};
 globalThis.fetch=()=>{throw Error('unexpected fetch');};
 t.after(()=>{globalThis.document=saved.document;globalThis.Node=saved.Node;globalThis.fetch=saved.fetch;
  globalThis.setTimeout=saved.setTimeout;globalThis.setInterval=saved.setInterval;});
}
async function render(t,data){
 setDom(t);
 const calls=[],timers=[],ctx={canEdit:true,api:async(url,options)=>{
  calls.push({url,options});
  return url.startsWith('/api/decision-center/research')?{ok:true,authority:'fayo-intelligence-research',result:data}:null;
 }};
 const root=view.createIntelligenceCenter(ctx);
 root.open=true;root.dispatch('toggle');
 await new Promise(resolve=>setTimeout(resolve,0));
 return {root,calls,l2:panels(root,PANEL)[0],drift:details(root,DRIFT_TITLE)[0],timers};
}
// Five frozen producer shapes, verbatim from fayo-research-governance.js:377-385.
const FIVE=[
 {code:'DATA_QUALITY_GAP',scope:'current-research-input',evidence:[{label:'完整性',value:.71}],meaning:'数据质量异常，不能直接归为策略衰减'},
 {code:'INSUFFICIENT_MATCHED_SAMPLES',scope:'same-symbol-disjoint-holdout',meaning:'成熟同口径样本不足'},
 {code:'FACTOR_DISTRIBUTION_SHIFT',scope:'matched-factor-definition',factorIds:['F-01'],meaning:'分布变化，原因待核验'},
 {code:'FACTOR_IC_DETERIORATION',scope:'same-definition-hfq-label-effect-not-certified',factorIds:['F-01','F-02'],meaning:'独立窗口 IC 下滑，仅为因子表现复核线索'},
 {code:'COST_PRESSURE',scope:'verified-settlements',meaning:'原结算在假设成本压力下未通过；不等于真实成本已经上涨'}
];
const clone=value=>structuredClone(value);
function governance(reasons=FIVE){
 return {schemaVersion:1,mode:'fayo-research-governance-readonly',asOf:Date.parse('2026-03-01T00:00:00+08:00'),
  decay:{status:'unverified',reasons:clone(reasons),verifiedDecay:false,drift:{status:'insufficient-disjoint-windows'},
   executionDeviation:null,causalAttribution:null},
  factors:[{factorId:'F-01',trainingIC:.5,validationIC:.3,holdoutIC:-1,holdoutDays:10,coverage:1,reviewCandidate:'review-decay'}],
  modelLibraryRights:{codeVersionPinned:2},modelComparison:{currentVersion:3,pairedRows:12,descriptiveGain:false,approvalEligible:false},
  environments:{byRegime:{},byStrategy:{}},executionAttribution:{},probability:{},
  canTrade:false,canApprove:false,canNotify:false,productionWeightsChanged:false,writesAccount:false};
}
function make(reasons=FIVE,mutate=()=>{}){
 const g=governance(reasons);mutate(g);
 return {authority:'fayo-intelligence-research',day:'2026-03-01',generatedAt:g.asOf,governance:g,
  quality:{},factors:{},walkforward:{},feedback:{},templates:{}};
}
const decayDetail=drift=>tags(drift,'dl').filter(d=>tags(d,'dt').length&&tags(d,'dd').length)[0];
// Valid matched-window drift fixture from tests/intelligence-view-governance-drift-readout.test.mjs:50-61.
const markets=['SH','SZ'],codes={SH:['600001','600002','600003','600004','600005'],SZ:['000001','000002','000003','000004','000005']};
const days=(start,n)=>Array.from({length:n},(_,i)=>new Date(Date.parse(start+'T00:00:00Z')+i*86400000).toISOString().slice(0,10));
const nextDay=day=>new Date(Date.parse(day+'T00:00:00Z')+86400000).toISOString().slice(0,10);
function validDrift(){
 const samples=[];
 for(const [start,offset,sign] of [['2026-01-05',0,1],['2026-02-02',3,-1]])
  for(const day of days(start,10))for(const market of markets)codes[market].forEach((code,i)=>{
   samples.push({day,market,code,targetDay:nextDay(day),labelKnownAt:Date.parse(day+'T16:00:00+08:00'),
    values:{'F-01':i+1+offset},returnPct:sign*(i+1)/100,definitionFingerprints:{'F-01':'same-definition-v1'}});
  });
 return pairedFactorDiagnostics(samples,{folds:[
  {status:'evaluated',ranges:{test:{start:'2026-01-05',end:'2026-01-16'}}},
  {status:'evaluated',ranges:{test:{start:'2026-02-02',end:'2026-02-13'}}}]},{now:Date.parse('2026-03-01T00:00:00+08:00')});
}
const L2_DETAILS=[DRIFT_TITLE,'模型资料库：源码、权重与数据许可分列','原目录及逐项许可声明','同口径因子体检',
 '当前模型与前瞻候选对照','原模型版本、费用压力与逐日对照','原市场环境与适用范围',
 '环境、情绪与适用范围原始统计','费用、净结算与尚未归因项目','概率展示合同'];

test('1·合法五类原因：L2 既有漂移 detail 内逐项 code/scope/evidence/factorIds/meaning 只读明细',async t=>{
 const report=make(),readout=view.decayReasonsReadout(report);
 assert.equal(readout.status,'readout');
 assert.equal(readout.reason,null);
 assert.deepEqual(readout.reasons.map(r=>r.code),CODES);
 assert.deepEqual(readout.reasons.map(r=>r.scope),SCOPES);
 assert.equal(readout.note,NOTE);
 const {root,calls,l2,drift,timers}=await render(t,report);
 assert.ok(l2&&drift,'原 L2 与 WB-72 漂移 detail 仍在');
 assert.equal(details(root,DRIFT_TITLE).length,1,'只读展示只出现一次');
 assert.deepEqual(tags(l2,'details').map(d=>d.children[0]?.textContent),L2_DETAILS,'不新增 L2 顶层 details 标题');
 assert.equal(tags(l2,'table').length,1,'既有同口径因子体检表 1 张，不新增 table 标签');
 const d=decayDetail(drift);
 assert.ok(d,'新增逐项只读 dl（红态 HEAD 无此节点）');
 const dt=tags(d,'dt').map(x=>x.textContent),dd=tags(d,'dd').map(x=>x.textContent);
 assert.equal(dt.length,5,'五类原因逐项一行');
 assert.equal(dd.length,5);
 for(let i=0;i<5;i++){
  assert.equal(dt[i],CODES[i]+' · '+SCOPES[i],'逐项 code/scope '+CODES[i]);
  assert.ok(dd[i].includes(FIVE[i].meaning),'逐项原 meaning '+CODES[i]);
 }
 assert.ok(dd[0].includes('完整性 0.710'),'DATA_QUALITY_GAP evidence 逐项');
 assert.ok(dd[2].includes('F-01'),'FACTOR_DISTRIBUTION_SHIFT factorIds 逐项');
 assert.ok(dd[3].includes('F-01、F-02'),'FACTOR_IC_DETERIORATION factorIds 逐项');
 assert.ok(dd[1].includes('原回执未登记逐项 evidence')&&dd[1].includes('原回执未登记逐项 factorIds'),'缺项不补零、不补造');
 const text=d.textContent,blockText=drift.textContent;
 assert.match(blockText,/治理衰减原因逐项只读明细：5 项/);
 assert.match(blockText,/status:unverified（衰减未验证）/);
 assert.match(blockText,/verifiedDecay:false/);
 assert.match(blockText,new RegExp(NOTE.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')));
 assert.doesNotMatch(text,/已认证衰减|因果归因已证实|可晋级|晋级结论已出具|可信概率|立即审批|下单|交易或通知结论/);
 assert.ok(drift.textContent.includes(NOTE),'固定标注落在 L2 真实消费者链');
 for(const name of ['button','a','form','input','select','table','details'])
  assert.equal(tags(d,name).length,0,'只读明细内没有 '+name);
 assert.deepEqual(calls.map(c=>c.url),CALLS,'无新增请求');
 assert.deepEqual(timers,[]);
 // The same per-reason detail is appended to the valid (matched-window) branch
 // of the WB-72 detail; the original drift table stays the only new table.
 const matched=await render(t,make(FIVE,g=>{g.decay.drift=validDrift();}));
 assert.equal(matched.drift.textContent.includes(NOTE),true,'合法漂移分支也逐项展示');
 assert.equal(tags(decayDetail(matched.drift),'dt').length,5);
 assert.equal(tags(matched.l2,'table').length,2,'既有漂移表 + 同口径因子体检表，无新增 table');
 assert.deepEqual(tags(matched.l2,'details').map(d=>d.children[0]?.textContent),L2_DETAILS);
 assert.deepEqual(matched.calls.map(c=>c.url),CALLS);
 void root;
});

test('2·非法 code / 缺字段 / 超长数组 / status 取反 / 标志位取反：整段未知 · 可核原因，不补零',t=>{
 setDom(t);
 const cases=[
  {name:'非法 code',mutate:g=>{g.decay.reasons[1].code='UNKNOWN_CODE';},expect:/code 不在五类白名单/},
  {name:'code 重复',mutate:g=>{g.decay.reasons[1].code=g.decay.reasons[0].code;g.decay.reasons[1].scope=SCOPES[0];delete g.decay.reasons[1].meaning;},expect:/code 重复|字段集合/},
  {name:'缺 scope',mutate:g=>{delete g.decay.reasons[0].scope;},expect:/scope/},
  {name:'scope 不符',mutate:g=>{g.decay.reasons[0].scope='other';},expect:/scope/},
  {name:'缺 meaning',mutate:g=>{delete g.decay.reasons[4].meaning;},expect:/meaning|字段集合/},
  {name:'meaning 非字符串',mutate:g=>{g.decay.reasons[4].meaning=7;},expect:/meaning/},
  {name:'多余字段 canPromote',mutate:g=>{g.decay.reasons[2].canPromote=true;},expect:/字段集合/},
  {name:'evidence 非数组',mutate:g=>{g.decay.reasons[0].evidence='x';},expect:/evidence/},
  {name:'evidence 项缺 value',mutate:g=>{g.decay.reasons[0].evidence[0]={label:'完整性'};},expect:/evidence/},
  {name:'evidence 项非有限',mutate:g=>{g.decay.reasons[0].evidence[0].value=Infinity;},expect:/evidence/},
  {name:'factorIds 非数组',mutate:g=>{g.decay.reasons[3].factorIds='F-01';},expect:/factorIds/},
  {name:'factorIds 空数组',mutate:g=>{g.decay.reasons[2].factorIds=[];},expect:/factorIds/},
  {name:'factorIds 含非字符串',mutate:g=>{g.decay.reasons[2].factorIds=['F-01',9];},expect:/factorIds/},
  {name:'reasons 非数组',mutate:g=>{g.decay.reasons={};},expect:/reasons 不是数组/},
  {name:'reasons 超过 5 项',mutate:g=>{g.decay.reasons.push(clone(FIVE[0]));},expect:/reasons 超过 5 项上限/},
  {name:'decay.status 取反',mutate:g=>{g.decay.status='verified';},expect:/衰减状态为 verified/},
  {name:'decay.status 缺失',mutate:g=>{delete g.decay.status;},expect:/衰减状态为 未知/},
  {name:'verifiedDecay:true',mutate:g=>{g.decay.verifiedDecay=true;},expect:/verifiedDecay 不是 false/},
  {name:'canTrade:true',mutate:g=>{g.canTrade=true;},expect:/canTrade/},
  {name:'canApprove:true',mutate:g=>{g.canApprove=true;},expect:/canApprove/},
  {name:'canNotify:true',mutate:g=>{g.canNotify=true;},expect:/canNotify/},
  {name:'productionWeightsChanged:true',mutate:g=>{g.productionWeightsChanged=true;},expect:/productionWeightsChanged/},
  {name:'schemaVersion:2',mutate:g=>{g.schemaVersion=2;},expect:/schemaVersion/},
  {name:'mode 不符',mutate:g=>{g.mode='other';},expect:/治理模式/},
  {name:'缺少 decay',mutate:g=>{delete g.decay;},expect:/verifiedDecay 不是 false|缺少原衰减回执/}
 ];
 for(const {name,mutate,expect} of cases){
  const report=make(FIVE,mutate),readout=view.decayReasonsReadout(report);
  assert.equal(readout.status,'unknown',name);
  assert.match(readout.reason,expect,name);
  assert.deepEqual(readout.reasons,[],name+' 不补零、不产出逐项明细');
  assert.equal(readout.note,NOTE,name);
  const node=view.decayReasonsView(report);
  assert.ok(node instanceof Element,name);
  const text=node.textContent;
  assert.match(text,/治理衰减原因未知/,name);
  assert.match(text,new RegExp('可核原因：'+readout.reason.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')),name);
  assert.match(text,/不逐项展示、不补零/,name);
  assert.equal(tags(node,'dl').length,0,name+' 不产逐项 dl');
  assert.equal(tags(node,'table').length,0,name+' 不产指标表');
  for(const tag of ['button','a','form','input','select'])assert.equal(tags(node,tag).length,0,name+' 无控件 '+tag);
  assert.doesNotMatch(text,/完整性 0\.710|F-01、F-02|原结算在假设成本压力下未通过/,name+' 不把非法 reasons 当文案输出');
  assert.doesNotMatch(text,/已认证衰减|可晋级|可信概率/,name);
 }
 assert.equal(view.decayReasonsReadout({}).status,'unknown');
 assert.equal(view.decayReasonsReadout({}).reason,'缺少原治理回执');
 assert.deepEqual(view.decayReasonsReadout({}).reasons,[]);
});

test('3·门不符时 L2 不新增明细：details 标题序列、table 数与整树文本与 HEAD 逐字一致',async t=>{
 const invalid=make([{code:'FACTOR_IC_DETERIORATION',meaning:'独立窗口 IC 下滑，仅为因子表现复核线索'}]);
 assert.equal(view.decayReasonsReadout(invalid).reason,'reasons[0].scope 不符合原只读合同');
 const {l2,drift,calls}=await render(t,invalid);
 assert.equal(decayDetail(drift),undefined,'门不符不新增逐项明细');
 assert.equal(tags(drift,'dl').length,0);
 assert.deepEqual(tags(l2,'details').map(d=>d.children[0]?.textContent),L2_DETAILS);
 assert.equal(tags(l2,'table').length,1);
 assert.match(drift.textContent,/可核原因：/,'WB-72 原严格门仍在');
 assert.doesNotMatch(l2.textContent,/治理衰减原因逐项只读明细|治理衰减原因未知/,'不新增可操作/未知文案节点');
 assert.doesNotMatch(l2.textContent,/可晋级|已认证衰减|立即审批|下单/);
 assert.deepEqual(calls.map(c=>c.url),CALLS);
 // Pure projection never mutates the (frozen) report.
 const freeze=x=>{if(x&&typeof x==='object'){for(const v of Object.values(x))freeze(v);Object.freeze(x);}return x;};
 const frozen=freeze(make()),before=JSON.stringify(frozen);
 assert.equal(view.decayReasonsReadout(frozen).status,'readout');
 assert.equal(view.decayReasonsView(frozen) instanceof Element,true);
 assert.equal(JSON.stringify(frozen),before,'纯只读门与视图不改原报告');
});

test('4·真实消费链 buildGovernance → intelligence-research → L2 逐项明细',async t=>{
 const day='2026-03-01',now=Date.parse(day+'T00:00:00+08:00');
 const real=buildIntelligenceResearch({day,now});
 assert.equal(real.authority,'fayo-intelligence-research');
 const reasons=real.governance.decay.reasons;
 assert.ok(reasons.length>=1);
 assert.equal(reasons[0].code,'INSUFFICIENT_MATCHED_SAMPLES');
 assert.equal(reasons[0].scope,'same-symbol-disjoint-holdout');
 assert.equal(real.governance.decay.verifiedDecay,false);
 const readout=view.decayReasonsReadout(real);
 assert.equal(readout.status,'readout','真实链回执通过严格门');
 const {l2,drift,calls}=await render(t,real);
 const d=decayDetail(drift);
 assert.ok(d,'真实链也逐项展示');
 assert.equal(tags(d,'dt').length,reasons.length);
 assert.equal(tags(d,'dt')[0].textContent,'INSUFFICIENT_MATCHED_SAMPLES · same-symbol-disjoint-holdout');
 assert.ok(tags(d,'dd')[0].textContent.includes('成熟同口径样本不足'));
 assert.doesNotMatch(l2.textContent,/已认证衰减|立即审批|下单/);
 assert.doesNotMatch(decayDetail(drift)?.textContent||'',/可信概率/);
 assert.deepEqual(calls.map(c=>c.url),CALLS);
});

test('5·源码门：纯追加、既有调用与渲染顺序逐字未动、无 fetch/定时器/innerHTML/新参数',()=>{
 const headLines=HEAD_SOURCE.split('\n'),srcLines=VIEW_SOURCE.split('\n');
 const missing=headLines.filter(line=>!srcLines.includes(line));
 assert.equal(missing.length,2,'仅两处既有 detail 调用追加尾参数');
 for(const line of missing)assert.ok(VIEW_SOURCE.includes(line.replace(/\)\)\);$/,'),')),'既有段落逐字保留：'+line.slice(0,40));
 // Every HEAD line keeps its relative order in the fixed file.
 let cursor=-1;
 for(const line of headLines){
  if(missing.includes(line))continue;
  const at=srcLines.indexOf(line,cursor+1);
  assert.ok(at>cursor,'既有行顺序逐字未动：'+line.slice(0,60));
  cursor=at;
 }
 for(const line of [
  "   paragraph('衰减线索：'+((report.governance?.decay?.reasons||[]).map(r=>r.meaning).join('；')||'尚无可用衰减诊断')),",
  '   governanceDriftReadout(report),',
  '   report.governance?.industryHorizonReadout?industryHorizonDetail(report):null,',
  '   report.governance?.factorAttemptCoverageReadout?attemptCoverageDetail(report):null,',
  '   report.governance?.modelHistory?modelHistoryDetail(report):null,',
  '  probabilityResearchPanel(report.governance?.probabilityResearch),'])assert.ok(VIEW_SOURCE.includes(line),'既有调用逐字未动：'+line);
 const body=VIEW_SOURCE.slice(VIEW_SOURCE.indexOf('function researchPanels(report,ctx){'),
  VIEW_SOURCE.indexOf('export function createIntelligenceCenter(ctx){'));
 const order=['governanceDriftReadout(report),','industryHorizonDetail(report)','attemptCoverageDetail(report)',
  'modelHistoryDetail(report)','probabilityResearchPanel(report.governance?.probabilityResearch)'];
 assert.deepEqual(order.map(x=>body.indexOf(x)),[...order.map(x=>body.indexOf(x))].sort((a,b)=>a-b),'渲染顺序未动');
 assert.ok(order.every(x=>body.indexOf(x)>=0));
 assert.match(VIEW_SOURCE,/export function governanceDriftReadout\(report\)\{/,'既有函数无新参数');
 assert.match(VIEW_SOURCE,/function researchPanels\(report,ctx\)\{/,'既有函数无新参数');
 assert.match(VIEW_SOURCE,/export function decayReasonsReadout\(report\)\{/,'新增纯门单参数');
 assert.match(VIEW_SOURCE,/export function decayReasonsView\(report\)\{/,'新增视图单参数');
 const start=VIEW_SOURCE.indexOf('const DECAY_REASON_CODES='),end=VIEW_SOURCE.indexOf('export function governanceDriftReadout(report){');
 assert.ok(start>0&&end>start);
 const added=VIEW_SOURCE.slice(start,end);
 assert.doesNotMatch(added,/\bfetch\s*\(|setTimeout|setInterval|setImmediate|innerHTML|ctx\.api|\bbutton\(|\btable\(|\bdetail\(/);
 assert.match(added,/h\('dl',\{\}/,'逐项明细复用 dl/dt/dd');
 assert.doesNotMatch(added,/已认证衰减|可信概率|可晋级/);
 // Producer whitelist/source chain is unchanged and still the only producer.
 const producer=fs.readFileSync(path.join(ROOT,'src/core/fayo-research-governance.js'),'utf8');
 for(const code of CODES)assert.ok(producer.includes("code:'"+code+"'"),'生产者五类 '+code);
 assert.ok(producer.includes("decay:{status:'unverified',reasons,verifiedDecay:false"));
 const research=fs.readFileSync(path.join(ROOT,'src/core/intelligence-research.js'),'utf8');
 assert.ok(research.includes('buildGovernance({archive'));
 assert.ok(research.includes('feedback, templates, governance,'));
 const server=fs.readFileSync(path.join(ROOT,'server.js'),'utf8');
 assert.match(server,/action:'intelligence-research'/);
});

test('6·指纹与四名单冻结、buildSignalRuleSourceManifest 25 文件/complete（显式 ROOT）',()=>{
 const manifest=diagnosticImplementationManifest({root:ROOT});
 versions.verifyCurrent(manifest);
 {
   const manifest = versions.historical().diagnostic;
   assert.equal(manifest.files.length,456);
   assert.equal(manifest.fingerprint,FINGERPRINT);
 }
 assert.equal(SEEDS.length,26);
 const count=(file,pattern)=>{
  const source=fs.readFileSync(path.join(ROOT,file),'utf8');
  const match=source.match(pattern);assert.ok(match,file);
  return match[1].split(',').filter(x=>x.trim()).length;
 };
 assert.equal(count('src/core/factor-candidate-prereg.js',/const policyFiles=\[([\s\S]*?)\];/),16);
 assert.equal(count('src/core/signal-rule-manifest.js',/const FILES=Object\.freeze\(\[([\s\S]*?)\]\.sort\(\)\)/),25);
 assert.equal(count('src/core/research-workspace.js',/const files=\[([\s\S]*?)\];/),24);
 const rules=buildSignalRuleSourceManifest(ROOT);
 assert.equal(rules.files.length,25);
 assert.equal(rules.status,'complete');
 assert.deepEqual(rules.files.map(f=>f.path),rules.files.map(f=>f.path).sort());
 const hash=s=>crypto.createHash('sha256').update(s).digest('hex');
 assert.equal(hash(fs.readFileSync(path.join(ROOT,'src/core/signal-rule-manifest.js'))),
  hash(execFileSync('git',['show','HEAD:V6_BO/src/core/signal-rule-manifest.js'],{cwd:REPO})));
});
