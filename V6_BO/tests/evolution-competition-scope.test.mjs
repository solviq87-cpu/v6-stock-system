import test from 'node:test';
import assert from 'node:assert/strict';
import {competitionPanel} from '../public/nova/evolution-view.js';
import {buildEvolutionReport} from '../src/core/intelligence-evolution.js';
import {strategyCompetition} from '../src/core/evolution-research-statistics.js';
import {digest} from '../src/core/research-workspace-store.js';
import {SYSTEMS} from '../src/core/independent-strategy-attribution.js';
import {dates,at} from './helpers/research-workspace-fixtures.js';

// Isolated input rows for the original report builder. These values are never
// added to an archive, used for performance claims or attached to the app.
const scope={asOf:at(50),horizon:5};
function rows(index=0,regime='index-up'){
 const quality={schemaVersion:1,status:'observed-unverified',basis:'same-day-shanghai-index-change-direction',regime,
  indexCode:'000001',shanghaiChangePct:regime==='index-up'?1:-1,tradeDate:dates[index],marketTradeDate:dates[index],
  source:'eastmoney',knownAt:at(index),frozenAt:at(index),bundleHash:'a'.repeat(64),observationHash:'b'.repeat(64),
  reason:null,environmentCertified:false,longTermAdvantageClaim:false,
  meaning:'同日上证涨跌方向分组，不是市场环境认证、行情因果或生产市场择时'};
 return SYSTEMS.map((system,j)=>({system,symbol:'600000',provider:'tencent',priceBasis:'unadjusted',
  version:'native-v1',horizon:5,status:'paper-estimate',verdict:j===0?'pass':'fail',priceReturnPct:-2,netReturnPct:-2.5,
  signalDate:dates[index],entryDate:dates[index+1],exitDate:dates[index+6],
  signalAt:at(index),recordedAt:at(index)+1,outcomeKnownAt:at(index+6),
  regime,regimeEvidence:{...quality,evidenceHash:digest(quality)},costFingerprint:digest('cost'),scopeFingerprint:digest('scope')}));
}
function dom(t){
 class Element{
  constructor(tag){this.tag=tag;this.children=[];this.attributes={};this.listeners={};}
  setAttribute(key,value){this.attributes[key]=value;}
  addEventListener(key,callback){this.listeners[key]=callback;}
  get textContent(){return this.children.map(x=>x.textContent).join('');}
  append(...items){this.children.push(...items);}
  replaceChildren(...items){this.children=items;}
  choose(value){this.value=value;this.listeners.change();}
 }
 const prior={Node:globalThis.Node,document:globalThis.document};
 globalThis.Node=Element;
 globalThis.document={createElement:tag=>new Element(tag),createTextNode:textContent=>({textContent,children:[]})};
 t.after(()=>Object.assign(globalThis,prior));
}
const all=n=>[n,...n.children.flatMap(all)];
const body=n=>all(n).find(x=>x.attributes?.['aria-live']==='polite');
test('actual evolution report presents the four limits before any professional disclosure and switches within its own group',async t=>{
 dom(t);
 const report=await buildEvolutionReport({archive:{},code:'600001',asOf:scope.asOf,options:{rows:[...rows(),...rows(10,'index-down')]}});
 const c=report.statistics.competition,before=JSON.stringify(c);
 assert.ok(c.groups.every(g=>g.systems.every(s=>s.rank===null)));
 const panel=competitionPanel(c,scope),[groups,systems]=all(panel).filter(x=>x.tag==='select');
 const read=()=>body(panel).textContent;
 for(const field of ['适用范围','失效条件','风险暴露','统计不确定性'])assert.ok(read().includes(field));
 assert.match(read(),/腾讯行情 · 不复权 · 1 只证券/);
 assert.match(read(),/仅限同日上证上涨。未覆盖上证平盘/);
 assert.match(read(),/证据.*日期冲突或被撤回/);assert.match(read(),/策略本身何时失效尚未确认/);
 assert.match(read(),/1 个共同样本，跨 1 个信号日，1 个不重叠区间/);
 assert.match(read(),/30 个共同样本和 10 个信号日/);
 assert.match(read(),/通过 1 \/ 1（100.00%）/);assert.match(read(),/最大回撤 2.50%/);
 assert.match(read(),/平均净变化 -2.50%/);assert.doesNotMatch(read(),/排名第|长期领先/);
 systems.choose('bazi');assert.match(read(),/八字口诀.*通过 0 \/ 1（0.00%）.*最大回撤 0.00%.*没有通过样本/);
 for(const [key,name] of [['gpt','GPT 五策略'],['python','Python 三轮']]){
  systems.choose(key);assert.ok(read().includes(name));
 }
 groups.choose('1');assert.match(read(),/仅限同日上证下跌/);assert.doesNotMatch(read(),/上证上涨/);
 assert.equal(JSON.stringify(c),before);assert.ok(all(panel).some(x=>x.attributes?.['data-fy-professional']==='true'));
});
test('empty, unknown, legacy, conflicting and missing fields stay explicit without inventing applicability or zero exposure',t=>{
 dom(t);
 const read=rows=>competitionPanel(strategyCompetition(rows,scope),scope);
 assert.match(read([]).textContent,/缺少同版本.*积累同窗/);
 const legacy=rows().map(({regimeEvidence,...r})=>r);
 assert.match(body(read(legacy)).textContent,/环境未知或原始证据不全/);
 assert.match(body(read(legacy.map(r=>({...r,regime:'unknown'})))).textContent,/补齐同日上证/);
 const altered=rows();altered[0].regimeEvidence.shanghaiChangePct=-9;
 assert.equal(body(read(altered)),undefined);
 const partial=strategyCompetition(rows(),scope),s=partial.groups[0].systems[0];
 s.riskExposure.pathMaxDrawdownPct=null;s.riskExposure.selectedTailMean5Pct=null;s.statisticalUncertainty.commonDates=null;
 const missing=body(competitionPanel(partial,scope)).textContent;
 assert.match(missing,/回撤未知.*无法判断稳定性/);assert.doesNotMatch(missing,/待证据|回撤 0.00%/);
 delete s.riskExposure;
 const view=body(competitionPanel(partial,scope)).textContent;
 assert.match(view,/缺少同口径纸面观察/);assert.doesNotMatch(view,/0.00%/);
});
test('mismatched cutoff, future evidence, horizon and unreconciled counts cannot disclose competition values',t=>{
 dom(t);
 for(const change of [c=>c.asOf++,c=>c.groups[0].regimeEvidence.knownAtRange[1]=scope.asOf+1,
  c=>c.groups[0].horizon=20,c=>c.denominator.reconciled=false,c=>c.canTrade=true]){
  const c=strategyCompetition(rows(),scope);change(c);
  const panel=competitionPanel(c,scope);
  assert.equal(body(panel),undefined);
  assert.match(panel.textContent,/暂不能判断适用范围/);
  assert.doesNotMatch(panel.textContent,/native-v1|专业指标|100.00%/);
 }
});
test('a stale regime label without full frozen evidence never becomes the environment in the selector',t=>{
 dom(t);
 const legacy=rows().map(({regimeEvidence,...r})=>r);
 for(const [input,status] of [[legacy,'unknown'],[[...rows(2),...legacy],'partial']]){
  const c=strategyCompetition(input,scope);
  assert.equal(c.groups[0].regime,'index-up');
  assert.equal(c.groups[0].regimeEvidence.status,status);
  const panel=competitionPanel(c,scope),selector=all(panel).find(el=>el.attributes?.['aria-label']==='环境分组');
  assert.match(selector.textContent,/环境未核实/);
  assert.doesNotMatch(selector.textContent,/上证上涨/);
  assert.match(body(panel).textContent,/环境未知或原始证据不全/);
 }
 const c=strategyCompetition(rows(),scope);
 assert.deepEqual(c.groups[0].regimeEvidence.sources,['eastmoney']);
 const panel=competitionPanel(c,scope);
 assert.match(all(panel).find(el=>el.attributes?.['aria-label']==='环境分组').textContent,/上证上涨/);
 assert.match(body(panel).textContent,/个股行情 · 腾讯行情 · 不复权/);
});
