import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {freezeCohort,evaluateForward,HORIZONS}=require('../src/core/forward-signal-observer');
const {freezeFeatureEpisode}=require('../src/core/factor-shadow-evolution');
const {auditFactorHorizonSeries}=require('../src/core/factor-industry-multihorizon');
const {pairedFactorDiagnostics}=require('../src/core/fayo-research-governance');
const {buildIntelligenceResearch}=require('../src/core/intelligence-research');
const view=await import('../public/nova/intelligence-view.mjs');
const {industryHorizonReadoutView,HORIZONS:VIEW_HORIZONS}=await import('../public/nova/industry-horizon-readout.mjs');
// Element/DOM harness pattern from tests/intelligence-view-governance-drift-readout.test.mjs:8-37.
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
const TITLE='行业多期限 IC 冻结诊断（只读）',PANEL='L2 · 策略健康与模型治理';
const HEAD_L2_TEXT='L2 · 策略健康与模型治理 研究诊断不改变原生产参数。独立样本、连续权益或执行依据不足时保持未验证。 衰减线索：独立窗口 IC 下滑，仅为因子表现复核线索 模型资料库：源码、权重与数据许可分列 源码固定版本 2 项；权重及训练数据许可尚未独立认证，不代表可安装或运行。 原目录及逐项许可声明 {\n  "codeVersionPinned": 2\n} 同口径因子体检 因子 训练 IC 时间外 IC 样本外 IC 样本外交易日 覆盖 冗余 复核状态 F-01 0.500 0.300 -1.000 10 100.0% 未确认 复核关联下降 当前模型与前瞻候选对照 原批准版本 3 · 已结算配对 12 条 · 增益未建立 未成交、未平仓与无效引用计入覆盖缺口。完整队列、固定试验收口与原风险回执未齐时保留当前版本。 升级证据：尚未齐备 原模型版本、费用压力与逐日对照 {\n  "currentVersion": 3,\n  "pairedRows": 12,\n  "descriptiveGain": false,\n  "approvalEligible": false\n} 原市场环境与适用范围 沿原冻结计划的环境与策略标签分组。不同分组不是同一队列的因果对照，也不改变原风险阈值。 尚无可核对的同环境原结算样本。 环境、情绪与适用范围原始统计 {\n  "byRegime": {},\n  "byStrategy": {}\n} 费用、净结算与尚未归因项目 {} 规则分不是概率；历史频率与模型事件估计分别标注。无独立校准认证不得显示为可信概率。 概率展示合同 {}';
const at=(day,time='16:00:00')=>Date.parse(day+'T'+time+'+08:00');
function weekdays(n){
 const days=[];let t=Date.parse('2026-05-04T00:00:00Z');
 while(days.length<n){
  const d=new Date(t);
  if(d.getUTCDay()!==0&&d.getUTCDay()!==6)days.push(d.toISOString().slice(0,10));
  t+=86400000;
 }
 return days;
}
// Real frozen audit fixture from tests/governance-industry-horizon-readout.test.js:13-77.
const dates=weekdays(100),ids=['sector_heat','leader_strength'],
 source={source:'imported',provider:'synthetic-price-only',
  datasetId:'unadjusted-unit',priceBasis:'unadjusted'},
 factorFeed={source:'imported',provider:'synthetic-factor-only',datasetId:'factor-unit'};
const auditNow=at('2026-11-10'),auditDay='2026-11-10';
function episode(index=0,{industry=true,last=60,flipH20=false,
 missingH5=false,corporateH5=false,duplicates=false,size=false}={}){
 const d=dates[index],signals=[],rows=[],stocks=[];
 for(let j=0;j<6;j++){
  const symbol='60000'+j,id=d+'-'+symbol,sector=j<3?'SW_A':'SW_B',
   within=j%3,base=j<3?-4:6,
   vals={sector_heat:j<3?20+within:80+within,
    leader_strength:j<3?80-within:20-within};
  signals.push({signalId:id,symbol,system:'manual',cohort:'industry-unit',
   provenance:'synthetic-not-stock-market',signalDate:d,
   signalAt:at(d),baselineClose:10});
  const row={signalId:id,symbol,signalDate:d,values:vals,evidence:{
   sector_heat:{source:factorFeed.provider,observedAt:at(d)},
   leader_strength:{source:factorFeed.provider,observedAt:at(d)}
  }};
  if(industry)row.industry={code:sector,source:factorFeed.provider,
   observedAt:at(d),classificationVersion:'unit-industry-2026'};
  if(size)row.sizeEvidence={symbol,tradeDate:d,source:factorFeed.provider,datasetId:factorFeed.datasetId,evidenceId:id+'-size',
   basis:'total-market-cap',unit:'CNY',valueYuan:(j+1)*1000000000,observedAt:at(d,'15:00:00'),knownAt:at(d,'15:10:00')};
  rows.push(row);
  const future=[1,5,20,60],bars=[{date:d,close:10,volume:100,suspended:false}];
  for(const h of future){
   if(index+h>=dates.length||h>last)continue;
   if(h===5&&missingH5&&j===0){bars.push({
    date:dates[index+h],close:null,volume:0,suspended:true});continue;}
   const withinComponent=h===20&&flipH20?within*.25:(2-within)*.25;
   const pct=base+withinComponent;
   bars.push({date:dates[index+h],close:10*(1+pct/100),
    volume:100,suspended:false});
  }
  stocks.push({symbol,bars,corporateActions:corporateH5&&j===0?
   [dates[index+3]]:[]});
 }
 if(duplicates){
  const duplicate={...signals[0],signalId:signals[0].signalId+'-repeat'};
  signals.push(duplicate);
  rows.push({...rows[0],signalId:duplicate.signalId});
 }
 const cohort=freezeCohort({schemaVersion:1,feed:source,signals},
  {now:at(d,'16:01:00')});
 const features=freezeFeatureEpisode({cohort,feed:factorFeed,
  factorIds:ids,rows},{now:at(d,'16:01:00')});
 const lastDate=dates[index+last];
 const market={schemaVersion:1,feed:source,
  asOf:lastDate,observedAt:at(lastDate,'16:03:00'),
  calendar:dates.slice(index,index+61),stocks};
 const report=evaluateForward(cohort,market,{now:at(lastDate,'16:04:00')});
 return {cohort,features,report,market};
}
const audit=auditFactorHorizonSeries(
 Array.from({length:15},(_,i)=>episode(i,{flipH20:true})),{now:auditNow});
// Walk the real backend chain: buildIntelligenceResearch -> buildGovernance ->
// industryHorizonReadout -> report.governance.industryHorizonReadout.
const readoutOf=input=>buildIntelligenceResearch({day:auditDay,now:auditNow,industryHorizonAudit:input}).governance.industryHorizonReadout;
const validReadout=readoutOf(audit);
assert.equal(validReadout.status,'descriptive-unverified');
const unknownReadout=readoutOf(undefined);
assert.equal(unknownReadout.status,'unknown');
const tamperedReadout=readoutOf({...audit,fingerprint:'a'.repeat(64)});
assert.equal(tamperedReadout.status,'unknown');
const now=Date.parse('2026-03-01T00:00:00+08:00');
const markets=['SH','SZ'];
const codes={SH:['600001','600002','600003','600004','600005'],SZ:['000001','000002','000003','000004','000005']};
const days=(start,n)=>Array.from({length:n},(_,i)=>new Date(Date.parse(start+'T00:00:00Z')+i*86400000).toISOString().slice(0,10));
const nextDay=day=>new Date(Date.parse(day+'T00:00:00Z')+86400000).toISOString().slice(0,10);
function drift(){
 const samples=[];
 for(const [start,offset,sign] of [['2026-01-05',0,1],['2026-02-02',3,-1]])
  for(const day of days(start,10))for(const market of markets)codes[market].forEach((code,i)=>{
   samples.push({day,market,code,targetDay:nextDay(day),labelKnownAt:Date.parse(day+'T16:00:00+08:00'),
    values:{'F-01':i+1+offset},returnPct:sign*(i+1)/100,definitionFingerprints:{'F-01':'same-definition-v1'}});
  });
 const walkforward={folds:[
  {status:'evaluated',ranges:{test:{start:'2026-01-05',end:'2026-01-16'}}},
  {status:'evaluated',ranges:{test:{start:'2026-02-02',end:'2026-02-13'}}}]};
 return pairedFactorDiagnostics(samples,walkforward,{now});
}
function governance(d,r){
 return {schemaVersion:1,mode:'fayo-research-governance-readonly',asOf:now,
  decay:{status:'unverified',reasons:[{code:'FACTOR_IC_DETERIORATION',meaning:'独立窗口 IC 下滑，仅为因子表现复核线索'}],verifiedDecay:false,drift:d},
  factors:[{factorId:'F-01',trainingIC:.5,validationIC:.3,holdoutIC:-1,holdoutDays:10,coverage:1,reviewCandidate:'review-decay'}],
  modelLibraryRights:{codeVersionPinned:2},modelComparison:{currentVersion:3,pairedRows:12,descriptiveGain:false,approvalEligible:false},
  environments:{byRegime:{},byStrategy:{}},executionAttribution:{},probability:{},
  industryHorizonReadout:r,
  canTrade:false,canApprove:false,canNotify:false,productionWeightsChanged:false,writesAccount:false};
}
function make(readout=structuredClone(validReadout),mutateGovernance=()=>{}){
 const g=governance(drift(),readout);mutateGovernance(g);
 return {authority:'fayo-intelligence-research',day:'2026-03-01',generatedAt:now,governance:g,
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

test('冻结期限与 src/core/factor-industry-multihorizon.js 的 HORIZONS 完全一致',()=>{
 assert.deepEqual([...VIEW_HORIZONS],[...HORIZONS]);
 assert.deepEqual([...VIEW_HORIZONS],[1,5,20,60]);
 assert.deepEqual(validReadout.windows.map(w=>w.tradingDays),[...HORIZONS]);
});

test('合法 descriptive-unverified 时四窗口、逐因子 IC、一致性与限制确实渲染',async t=>{
 const {root,calls,l2,block}=await render(t,make());
 assert.ok(l2,'原 L2 面板仍存在');
 assert.equal(details(root,TITLE).length,1,'只读展示只出现一次');
 assert.equal(tags(block,'table').length,1);
 const text=block.textContent;
 assert.match(text,/行业多期限 IC 冻结诊断（只读）/);
 assert.match(text,/描述性未验证回执：descriptive-unverified/);
 assert.match(text,/imported-unverified/);
 assert.match(text,/冻结期限 1 \/ 5 \/ 20 \/ 60 日/);
 assert.match(text,/观察批次数 15/);
 assert.match(text,/sector_heat、leader_strength/);
 assert.match(text,new RegExp(validReadout.fingerprint));
 assert.match(text,new RegExp(validReadout.feedFingerprint));
 assert.match(text,/一致性 · sector_heat mixed-horizon-directions/);
 assert.match(text,/一致性 · leader_strength mixed-horizon-directions/);
 assert.match(text,/期限（交易日）/,'四窗口表头');
 const rows=tags(block,'tbody')[0];
 assert.ok(rows,'指标表体存在');
 assert.equal(tags(rows,'tr').length,validReadout.windows.length*validReadout.factorIds.length,'四窗口 × 两因子逐项');
 for(const horizon of [1,5,20,60])assert.match(rows.textContent,new RegExp('\\b'+horizon+'\\b'),'窗口 '+horizon);
 for(const label of ['原始 IC 均值','行业内中性 IC 天数','行业内中性 IC 均值',
  '观察信号','待到期信号','缺失或公司行动','日覆盖比例','行业中性状态','一致性'])
  assert.match(text,new RegExp(label),'列 '+label);
 assert.match(rows.textContent,/-0\.970|0\.543|descriptive-only/,'逐因子 IC 与状态');
 assert.match(text,/行业内双侧去均值IC不是行业中性化可成交净收益/);
 assert.match(text,/不自动改正式权重、原四策略或模拟盘/);
 assert.match(text,/仅为只读描述，不触发晋级/);
 assert.match(text,/行业归属在信号时点冻结/);
 assert.match(text,/跨期五日\/二十日\/六十日价格样本有重叠/);
 assert.match(text,/不按零收益填补/);
 assert.doesNotMatch(text,/可晋级|晋级结论|可信概率|概率校准|已认证/);
 assert.deepEqual(calls.map(c=>c.url),['/api/decision-center/visuals?','/api/decision-center/research'],'无额外请求');
 for(const name of ['button','a','form','input','select'])assert.equal(tags(block,name).length,0,'只读块内没有 '+name);
});

test('状态 unknown、指纹篡改、期限不符、非有限值、canTrade:true、未来 asOf 一律整块未知且给出可核原因',async t=>{
 const cases=[
  {name:'status unknown（真实 unknown 骨架）',readout:()=>structuredClone(unknownReadout),expect:/unknown|missing-industry-horizon-audit/},
  {name:'fingerprint 篡改（真实后端拒绝回执）',readout:()=>structuredClone(tamperedReadout),expect:/fingerprint/},
  {name:'fingerprint 占位串',mutate:r=>{r.fingerprint='a'.repeat(64);},expect:/fingerprint/},
  {name:'fingerprint 非 hex',mutate:r=>{r.fingerprint='z'.repeat(64);},expect:/fingerprint/},
  {name:'feedFingerprint 长度不符',mutate:r=>{r.feedFingerprint='a'.repeat(63);},expect:/feedFingerprint/},
  {name:'HORIZONS 不符',mutate:r=>{r.windows[2].tradingDays=10;},expect:/tradingDays|冻结期限/},
  {name:'windows 数量不符',mutate:r=>{r.windows.pop();},expect:/windows/},
  {name:'非有限均值',mutate:r=>{r.windows[0].factors.sector_heat.meanIndustryNeutralIC=Infinity;},expect:/均值/},
  {name:'非有限 observedFraction',mutate:r=>{r.windows[0].observedFraction=NaN;},expect:/observedFraction/},
  {name:'readout.canTrade:true',mutate:r=>{r.canTrade=true;},expect:/canTrade/},
  {name:'governance.canTrade:true',governance:g=>{g.canTrade=true;},expect:/canTrade/},
  {name:'mode 不符',governance:g=>{g.mode='other';},expect:/治理模式/},
  {name:'schemaVersion:2',governance:g=>{g.schemaVersion=2;},expect:/schemaVersion/},
  {name:'缺少 note',mutate:r=>{delete r.note;},expect:/note/},
  {name:'一致性状态不符',mutate:r=>{r.consistency.sector_heat.status='certified';},expect:/consistency/},
  {name:'未来 asOf',mutate:r=>{r.asOf=Date.now()+86400000;},expect:/asOf/},
  {name:'缺少 governance.industryHorizonReadout',absent:true}
 ];
 for(const {name,readout,mutate=()=>{},governance:mutateGovernance=()=>{},expect=/可核原因：/,absent=false} of cases){
  const value=readout?readout():structuredClone(validReadout);
  mutate(value);
  const {root,block,calls}=await render(t,make(absent?null:value,mutateGovernance));
  if(absent){assert.equal(details(root,TITLE).length,0,name+' 原 L2 不新增块');continue;}
  assert.ok(block,'整块仍显示：'+name);
  const text=block.textContent;
  assert.match(text,/行业多期限 IC 冻结诊断未知/,name);
  assert.match(text,/可核原因：/,name);
  assert.match(text,/不生成指标、不补零/,name);
  assert.match(text,expect,name);
  assert.equal(tags(block,'table').length,0,name+' 不产指标表');
  assert.doesNotMatch(text,/0\.543|-0\.970|descriptive-only|一致性 · /,name);
  assert.doesNotMatch(text,/晋级结论|可晋级|可信概率/,name);
  for(const tag of ['button','a','form','input'])assert.equal(tags(block,tag).length,0,name+' 不渲染 '+tag);
  assert.deepEqual(calls.map(c=>c.url),['/api/decision-center/visuals?','/api/decision-center/research'],name+' 无额外请求');
 }
});

// Whole-tree text of the WB-72 drift detail at HEAD; needed because HEAD_L2_TEXT
// above is the L2 panel with the drift detail removed as well.
const DRIFT_TEXT='配对漂移诊断（只读） 前序测试窗口 2026-01-05 至 2026-01-16 · 近期测试窗口 2026-02-02 至 2026-02-13。两窗口不相交；诊断状态 matched-window-diagnostics · verifiedDecay:false（衰减未验证） · canTrade:false（不授予交易权限）。 政策门槛：最少 10 个有效交易日 / 每市场最少 5 只证券 · 日覆盖门槛 80.0% · IC 下滑阈值 0.050 · 标准化位移阈值 1.000。 市场：SH、SZ · 配对证券数 10 · 配对样本行 前序 100 / 近期 100 · 配对日覆盖 前序 100.0% / 近期 100.0%。 因子 定义相容 诊断状态 IC 变化（描述性） 标准化位移 IC 下滑提示 分布变化提示 前序平均 IC 近期平均 IC 前序均值 近期均值 前序标准差 近期标准差 前序有效日 近期有效日 前序样本数 近期样本数 F-01 是 descriptive-matched -2.000 2.121 是 是 1.000 -1.000 3.000 6.000 1.414 1.414 10 10 100 100 两独立测试窗、同一因子定义与覆盖门槛下的描述性未验证配对诊断；IC 变化与标准化位移只是复核线索，不构成因果归因、衰减认证或策略晋级。 独立样本、同定义、日覆盖与有效交易日门槛只用于界定可比口径；缺项一律未知，不补零、不推算，也不改变原风险阈值、生产权重或审批与交易权限。';
test('既有 L2 面板除新增 detail 外整树文本与 detail 顺序逐字不变',async t=>{
 const base=await render(t,make());
 const driftBlock=details(base.root,'配对漂移诊断（只读）')[0];
 assert.equal(driftBlock.textContent,DRIFT_TEXT,'WB-72 漂移 detail 逐字不变');
 const baseline=textWithout(base.l2,base.block,driftBlock);
 assert.ok(base.block.textContent.length>0,'新增 detail 有内容');
 assert.equal(baseline,HEAD_L2_TEXT,'剔除新增 detail 与既有漂移 detail 后与 HEAD 原版 L2 整树文本逐字一致');
 assert.match(baseline,/研究诊断不改变原生产参数/);
 assert.match(baseline,/模型资料库：源码、权重与数据许可分列/);
 assert.match(baseline,/概率展示合同/);
 assert.deepEqual(tags(base.l2,'details').map(d=>d.children[0]?.textContent),[
  '配对漂移诊断（只读）',TITLE,'一致性、批次数、指纹与限制原始回执',
  '模型资料库：源码、权重与数据许可分列','原目录及逐项许可声明','同口径因子体检',
  '当前模型与前瞻候选对照','原模型版本、费用压力与逐日对照','原市场环境与适用范围',
  '环境、情绪与适用范围原始统计','费用、净结算与尚未归因项目','概率展示合同']);
 const variants=[
  structuredClone(validReadout),structuredClone(unknownReadout),structuredClone(tamperedReadout),
  (()=>{const r=structuredClone(validReadout);r.canTrade=true;return r;})(),
  (()=>{const r=structuredClone(validReadout);r.asOf=Date.now()+86400000;return r;})()
 ];
 for(const readout of variants){
  const r=await render(t,make(readout));
  assert.equal(textWithout(r.l2,r.block,details(r.root,'配对漂移诊断（只读）')[0]),baseline,'剔除新增 detail 后整树文本 IDENTICAL');
  assert.equal(details(r.root,TITLE).length,1);
  assert.doesNotMatch(r.block.textContent,/可晋级|晋级结论|可信概率/);
  assert.deepEqual(r.calls.map(c=>c.url),['/api/decision-center/visuals?','/api/decision-center/research']);
 }
});

test('industryHorizonReadoutView 是纯数据投影，不触碰 DOM、不补零、不产出概率或晋级结论',()=>{
 const projection=industryHorizonReadoutView(make());
 assert.equal(projection.status,'descriptive-unverified');
 assert.equal(projection.title,TITLE);
 assert.equal(projection.rows.length,validReadout.windows.length*validReadout.factorIds.length);
 assert.ok(projection.facts.every(f=>typeof f.label==='string'&&typeof f.value!=='function'));
 assert.ok(projection.limits.length>=validReadout.limitations.length);
 assert.match(projection.description,/不触发晋级/);
 assert.match(projection.limits.join(' '),/不是行业中性化可成交净收益/);
 const serialized=JSON.stringify(projection);
 assert.doesNotMatch(serialized,/晋级结论|可晋级|可信概率/);
 const bad=industryHorizonReadoutView(make(structuredClone(unknownReadout)));
 assert.equal(bad.status,'unknown');
 assert.equal(bad.rows.length,0);
 assert.equal(bad.facts[0].label,'可核原因');
 assert.match(bad.description,/冻结诊断未知/);
 assert.match(bad.facts[0].value,/missing-industry-horizon-audit/);
 const frozenReport=Object.freeze(make(Object.freeze(structuredClone(validReadout))));
 const before=JSON.stringify(frozenReport);
 assert.equal(industryHorizonReadoutView(frozenReport).status,'descriptive-unverified');
 assert.equal(JSON.stringify(frozenReport),before,'纯只读投影不修改原治理报告');
});
