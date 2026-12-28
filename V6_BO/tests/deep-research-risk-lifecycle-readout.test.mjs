import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {renderDeepRiskObservations} from '../public/nova/deep-research.js';
const require=createRequire(import.meta.url);
const {projectDeepRisks,RISK_LEVELS}=require('../src/core/deep-research-workspace');
const source=readFileSync(new URL('../public/nova/deep-research.js',import.meta.url),'utf8');
// Same minimal DOM harness as deep-research-shrinkage-readout.test.mjs:8-17.
class Element {
 constructor(tag){this.tagName=tag;this.children=[];this.dataset={};this.attrs={};this.text='';this.listeners={};}
 replaceChildren(...nodes){this.children=nodes;this.text='';}
 addEventListener(name,handler){this.listeners[name]=handler;}
 dispatch(name){this.listeners[name]?.({currentTarget:this,target:this});}
 append(...nodes){this.children.push(...nodes);}
 setAttribute(key,value){this.attrs[key]=value;}
 get textContent(){return this.text+this.children.map(child=>child instanceof Element?child.textContent:String(child)).join(' ');}
 set textContent(value){this.text=String(value);this.children=[];}
}
function render(t,result){
 const saved={document:globalThis.document,Node:globalThis.Node,fetch:globalThis.fetch};
 let fetches=0;
 globalThis.Node=Element;
 globalThis.document={createElement:tag=>new Element(tag),createTextNode:text=>Object.assign(new Element('#text'),{textContent:text})};
 globalThis.fetch=()=>{fetches++;throw Error('意外的额外请求');};
 t.after(()=>{globalThis.document=saved.document;globalThis.Node=saved.Node;globalThis.fetch=saved.fetch;});
 const host=renderDeepRiskObservations(result);
 assert.equal(fetches,0,'只读展示不发起额外请求');
 return host;
}
function find(node,tag){
 const found=[];
 const walk=x=>{if(!(x instanceof Element))return;if(x.tagName===tag)found.push(x);for(const c of x.children)walk(c);};
 walk(node);return found;
}
function serialize(node){return node instanceof Element?'('+node.tagName+':'+node.text+'['+node.children.map(serialize).join('|')+'])':'#text:'+String(node);}
function details(node,label){
 return find(node,'details').filter(x=>x.children[0]?.tagName==='summary'&&x.children[0].textContent===label);
}
function factMap(dl){
 const out={};
 for(const div of dl.children){
  const dt=div.children.find(c=>c.tagName==='dt'),dd=div.children.find(c=>c.tagName==='dd');
  if(dt&&dd)out[dt.textContent]=dd.textContent;
 }
 return out;
}
// Exact whole-tree snapshot of the original eight-field table produced by
// `git show HEAD:V6_BO/public/nova/deep-research.js` with the same fixture.
const HEAD_TABLE_TREE='(table:[(thead:[(tr:[(th:[(#text:程度[])])|(th:[(#text:风险与对象[])])|(th:[(#text:依据与限制[])])])])|(tbody:[(tr:[(td:[(#text:积累[])])|(td:[(#text:主题成交拥挤 · 600000、000001[])])|(td:[(details:[(summary:[(#text:查看条件[])])|(dl:[(div:[(dt:[(#text:原始时点[])])|(dd:[(#text:2026/12/24 09:59:00[])])])|(div:[(dt:[(#text:触发[])])|(dd:[(#text:主题成交集中度上升[])])])|(div:[(dt:[(#text:升级[])])|(dd:[(#text:更多独立证据成立[])])])|(div:[(dt:[(#text:解除[])])|(dd:[(#text:原依据不再成立且重新核对[])])])|(div:[(dt:[(#text:限制[])])|(dd:[(#text:仅供研究核对[])])])])|(div:[(details:[(summary:[(#text:主题成交拥挤观察[])])|(div:[(dl:[(div:[(dt:[(#text:来源[])])|(dd:[(#text:research-archive[])])])|(div:[(dt:[(#text:事件[])])|(dd:[(#text:主题成交拥挤观察[])])])])])])])])])])|(tr:[(td:[(#text:触发[])])|(td:[(#text:决策对输入敏感 · 600000[])])|(td:[(details:[(summary:[(#text:查看条件[])])|(dl:[(div:[(dt:[(#text:原始时点[])])|(dd:[(#text:2026/12/24 09:59:30[])])])|(div:[(dt:[(#text:触发[])])|(dd:[(#text:估计偏移使结论反转[])])])|(div:[(dt:[(#text:升级[])])|(dd:[(#text:原后台风控明确触发[])])])|(div:[(dt:[(#text:解除[])])|(dd:[(#text:补充证据重新验证[])])])|(div:[(dt:[(#text:限制[])])|(dd:[(#text:仅供研究核对；实际动作须经原权限、15秒报价、T+1、停牌与流动性检查[])])])])|(div:[(details:[(summary:[(#text:决策敏感观察[])])|(div:[(dl:[(div:[(dt:[(#text:来源[])])|(dd:[(#text:decision-archive[])])])|(div:[(dt:[(#text:事件[])])|(dd:[(#text:决策敏感观察[])])])])])])])])])])])])';
const HEAD_TABLE_SHA='88f09a41394395d6b303300a99c99ba26d165f7d455e11b542f3dd65f16ff1cd';
const HEAD_HEADER_TEXT='渐进风险观察 预警、送达与成交分别核对。研究观察本身不提交订单。';
const label='渐进风险级别条件与生命周期六态（只读）';
const BOUNDARY='研究观察本身不提交订单；预警/送达/成交分别由原后台门禁回执确认，六态未确认不等于未发生或已发生；不改变原风险阈值或交易权限';
const STATES=[['displayed','展示'],['queued','排队'],['delivered','送达'],['executionIntent','执行意图'],['orderSubmitted','委托提交'],['fillConfirmed','成交确认']];
const now=Date.parse('2026-12-24T10:00:00+08:00');
function report(){
 const riskObservations=projectDeepRisks([
  {id:'risk-theme-crowding',task:72,kind:'theme-crowding',level:2,affected:['600000','000001'],observedAt:now-60000,
   evidence:[{source:'research-archive',title:'主题成交拥挤观察'}],
   triggerCondition:'主题成交集中度上升',escalationCondition:'更多独立证据成立',releaseCondition:'原依据不再成立且重新核对',
   currentRestriction:'仅供研究核对',uncertainty:'研究观察不构成已处置或收益结论'},
  {id:'risk-decision-fragility',task:75,kind:'decision-fragility',level:3,affected:['600000'],observedAt:now-30000,
   evidence:[{source:'decision-archive',title:'决策敏感观察'}],status:'resolved',
   triggerCondition:'估计偏移使结论反转',escalationCondition:'原后台风控明确触发',releaseCondition:'补充证据重新验证',
   uncertainty:'样本有限，未认证收益结论'}
 ],{now,generatedAt:now});
 return {riskLevels:RISK_LEVELS.map(row=>({...row})),riskObservations};
}
function unknownBlock(t,result,{headIdentical=true}={}){
 const host=render(t,result),block=details(host,label)[0],text=block.textContent;
 assert.ok(block,'生命周期只读段落始终存在');
 assert.match(text,/渐进风险级别条件与生命周期六态未知；/);
 assert.match(text,/不产指标、不补零，也不把未知写成送达或成交/);
 assert.equal(find(block,'dl').length,0,'不合格时不产指标');
 assert.equal(find(block,'table').length,0,'不合格时四级条件也不展示');
 assert.doesNotMatch(text,/已成交|已送达/);
 const table=find(host,'table')[0];
 assert.deepEqual(find(table,'th').map(x=>x.textContent),['程度','风险与对象','依据与限制'],'原八字段列文本与顺序不变');
 // A forged level changes the original table's own first column, so only
 // untouched fixtures can be compared with the exact HEAD tree snapshot.
 if(headIdentical)assert.equal(serialize(table),HEAD_TABLE_TREE,'原八字段表格整树仍与 HEAD 基线一致');
 return {host,block,text};
}

test('合法回执的生命周期六态保持未知并展示严格校验后的四级 condition',t=>{
 const r=report(),host=render(t,r),block=details(host,label)[0];
 assert.ok(block,'relations 页的既有消费者接到了生命周期只读段落');
 const text=block.textContent;
 assert.ok(text.includes(BOUNDARY),'固定边界说明逐字展示');
 for(const {level,condition} of r.riskLevels){assert.ok(text.includes(level));assert.ok(text.includes(condition),'四级条件取自 report.riskLevels');}
 const dls=find(block,'dl');
 assert.equal(dls.length,r.riskObservations.length);
 for(const [index,dl] of dls.entries()){
  const facts=factMap(dl),row=r.riskObservations[index];
  for(const [,name] of STATES)assert.equal(facts[name],'未知','第'+(index+1)+'行 '+name+' 保持未知');
  assert.equal(facts['状态'],row.status);
  assert.equal(facts['不确定性'],row.uncertainty);
 }
 assert.equal(find(block,'table').length,1,'四级程度与条件表只读展示');
 assert.doesNotMatch(host.textContent,/已成交|已送达/,'没有任何送达或成交的误导措辞');
 assert.ok(details(host,'四级程度与条件').length===1);
});

test('原八字段表格整树文本与 HEAD 基线 IDENTICAL',t=>{
 const host=render(t,report()),tables=find(host,'table');
 assert.ok(tables.length>=1,'原八字段表仍在');
 assert.equal(serialize(tables[0]),HEAD_TABLE_TREE);
 assert.equal(createHash('sha256').update(serialize(tables[0])).digest('hex'),HEAD_TABLE_SHA);
 assert.deepEqual(find(tables[0],'th').map(x=>x.textContent),['程度','风险与对象','依据与限制'],'八字段列的文本与顺序不变');
 assert.ok(find(host,'header')[0].textContent.includes(HEAD_HEADER_TEXT),'原标题与说明不变');
});

test('伪造 delivered / fillConfirmed 不展示且整块 unknown',t=>{
 for(const mutate of [
  r=>{r.riskObservations[0].lifecycle.delivered=now;},
  r=>{r.riskObservations[0].lifecycle.delivered=true;},
  r=>{r.riskObservations[1].lifecycle.fillConfirmed=now;},
  r=>{r.riskObservations[1].lifecycle.fillConfirmed='已成交';},
  r=>{r.riskObservations[0].lifecycle.orderSubmitted=1;},
  r=>{delete r.riskObservations[0].lifecycle.queued;},
  r=>{r.riskObservations[0].lifecycle.added=null;}
 ]){
  const r=report();mutate(r);r.reason='lifecycle-receipt-unverified';
  const {text}=unknownBlock(t,r);
  assert.match(text,/生命周期六态未保持六键全未知/);
  assert.match(text,/原回执原因：lifecycle-receipt-unverified/);
  assert.doesNotMatch(text,/四级程度与条件|观察 1 ·/);
 }
});

test('result.riskLevels 严格校验后才展示四级 condition',t=>{
 const r=report(),valid=details(render(t,r),label)[0].textContent;
 assert.ok(valid.includes(r.riskLevels[1].condition));
 for(const mutate of [
  r=>{r.riskLevels=r.riskLevels.slice(0,3);},
  r=>{r.riskLevels.push({level:'多一级',condition:'伪造条件'});},
  r=>{r.riskLevels[2].level='警戒';},
  r=>{r.riskLevels[2].condition='';},
  r=>{r.riskLevels[2].condition=null;},
  r=>{r.riskLevels[0].extra='x';},
  r=>{r.riskLevels=null;},
  r=>{r.riskLevels='苗头,积累,触发,紧急防御';},
  r=>{r.riskLevels[2]={level:'伪造级别',condition:'伪造的四级条件，不得展示'};}
 ]){
  const changed=report();mutate(changed);
  const {text}=unknownBlock(t,changed);
  assert.match(text,/风险级别清单缺失或不是原四项|风险级别标签或条件与原四级不一致/);
  assert.doesNotMatch(text,/伪造的四级条件，不得展示/);
  assert.doesNotMatch(text,/四级程度与条件/);
 }
});

test('逐行级别/状态/不确定性/只读权限合同任一不符则整块 unknown',t=>{
 for(const mutate of [
  r=>{r.riskObservations[0].level='警戒';},
  r=>{r.riskObservations[0].status='filled';},
  r=>{r.riskObservations[0].uncertainty='';},
  r=>{r.riskObservations[0].uncertainty=null;},
  r=>{r.riskObservations[0].researchOnly=false;},
  r=>{r.riskObservations[0].canTrade=true;},
  r=>{r.riskObservations[0].canNotify=true;},
  r=>{r.riskObservations[0].lifecycle=null;}
 ]){
  const r=report();mutate(r);
  const {text}=unknownBlock(t,r,{headIdentical:r.riskObservations[0].level==='积累'});
  assert.match(text,/第1行/,'可核原因定位到具体行');
 }
});

test('只读增量不新增请求、innerHTML、阈值或可操作控件',t=>{
 assert.doesNotMatch(source,/innerHTML/);
 assert.doesNotMatch(source,/fetch\s*\(/);
 const start=source.indexOf('const RISK_LEVEL_TERMS'),end=source.indexOf('// Runtime summaries');
 assert.ok(start>0&&end>start);
 const block=source.slice(start,end);
 assert.doesNotMatch(block,/innerHTML|fetch\s*\(|XMLHttpRequest|WebSocket|onChange|onClick|<button|<select|crypto\.randomUUID/);
 assert.ok(block.includes(BOUNDARY));
 assert.ok(block.includes('renderDeepRiskObservations(report)')===false,'不改 :406 调用点');
});
