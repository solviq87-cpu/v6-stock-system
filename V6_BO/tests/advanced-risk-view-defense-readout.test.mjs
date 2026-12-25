import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {fixtures,priorDay}=require('./helpers/advanced-portfolio-fixture');
const {accountExitDiagnostics}=require('../src/core/advanced-account-risk');
const {renderAdvancedAccountRisk}=await import('../public/nova/advanced-risk-view.js');
// Element/DOM harness pattern from runtime-acceptance-view.test.mjs:1-19.
class Element {
 constructor(tag){this.tagName=tag;this.children=[];this.dataset={};this.attrs={};this.text='';this.listeners={};this.classList={remove(){},add(){}};}
 replaceChildren(...nodes){this.children=nodes;this.text='';}
 addEventListener(name,handler){this.listeners[name]=handler;}
 dispatch(name){this.listeners[name]?.({currentTarget:this,target:this});}
 append(...nodes){this.children.push(...nodes);}
 setAttribute(key,value){this.attrs[key]=value;}
 get textContent(){return this.text+this.children.map(child=>child instanceof Element?child.textContent:String(child)).join(' ');}
 set textContent(value){this.text=String(value);this.children=[];}
}
function walk(node,visit){(function go(n){if(!(n instanceof Element))return;visit(n);for(const child of n.children||[])go(child);})(node);}
function readout(root){
 const found=[];walk(root,n=>{if(n.tagName==='section'&&n.textContent.startsWith('组合攻防研究证据（只读）'))found.push(n);});
 assert.equal(found.length,1,'原风险中心只能有一处组合攻防只读展示');return found[0];
}
function tags(node,name){const out=[];walk(node,n=>{if(n.tagName===name)out.push(n);});return out;}
// The report is produced by the original core consumer, not invented here.
// A second original holding and a smaller checked receipt make the backend
// emit jointLoss pairs and an estimated-unverified additions row.
function sample(){
 const f=fixtures();
 f.book.account.positions['600001']={quantity:500,lots:[{quantity:500,buyDate:priorDay,price:9,fee:0,cost:4500,sourceEventId:'opening-600001'}]};
 f.input.portfolioContext.planChecks.pool[f.plan.id].quantity=100;
 const account=accountExitDiagnostics(f.book,f.input),report=account.portfolioEvidence;
 const data={mode:'advanced-account-risk-readonly',canTrade:false,writesAccount:false,status:'observed',accounts:[account]};
 return {f,account,report,defense:report.defense,data};
}
function render(t,mutate=()=>{}){
 const s=sample();mutate(s);
 const saved={document:globalThis.document,Node:globalThis.Node};
 globalThis.Node=Element;globalThis.document={createElement:tag=>new Element(tag),createTextNode:text=>Object.assign(new Element('#text'),{textContent:text})};
 t.after(()=>{globalThis.document=saved.document;globalThis.Node=saved.Node;});
 return renderAdvancedAccountRisk({role:'edit'},s.data);
}
const escape=x=>x.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');

test('原风险中心只读展示后端已算出的五类组合攻防证据',t=>{
 const section=readout(render(t)),text=section.textContent;
 assert.match(text,/组合攻防研究证据（只读）/);
 assert.match(text,/仅原模拟账户压力研究，非概率、非成交、非权重认证/);
 // liquidityStress.cases[]
 assert.match(text,/流动性剩余敞口研究/);assert.match(text,/历史容量比例/);
 assert.match(text,/剩余持仓敞口（元）/);assert.match(text,/最大主题剩余权重/);
 assert.match(text,/最大单券剩余权重/);assert.match(text,/未知持仓数/);
 assert.match(text,/0\.00% 15,000\.00 66\.67% 66\.67% 0 后端估计未验证/);
 // jointLoss.pairs[]
 assert.match(text,/最差十分位同日共跌比例（描述）/);assert.match(text,/最差十分位样本天数/);
 assert.match(text,/历史同日共跌比例/);assert.match(text,/申报主题对照/);
 assert.match(text,/600000 \/ 600001 100\.00% 22 23\.64% 不同申报主题/);
 // heldProfitRisk[]
 assert.match(text,/浮盈回吐观察（原账本批次成本）/);assert.match(text,/抹平浮盈所需跌幅/);
 assert.match(text,/未实现盈亏（元）/);assert.match(text,/盯市市值（元）/);
 assert.match(text,/600001 原账本观察未验证 10\.00% 500\.00 5,000\.00/);
 // additions[]
 assert.match(text,/原计划追加成本研究/);assert.match(text,/每 1% 跌幅追加损失（元）/);
 assert.match(text,/均价下降/);assert.match(text,/追加前均价/);assert.match(text,/追加后均价/);
 assert.match(text,/估计未验证，不可加仓 10\.00 否 9\.00 9\.18/);
 // pending
 assert.match(text,/未完成买单资金占用（原账户）/);
 assert.match(text,/委托数 0 剩余委托金额（元） 0\.00 估计含费冻结（元） 0\.00/);
 assert.equal(tags(section,'button').length,0);
});

test('伪造版本、证据指纹或账户版本不一致时五类证据全部保持未知',t=>{
 const forgeries=[
  s=>{s.defense.version='fayo-portfolio-defense-research-v2';},
  s=>{s.defense.accountEvidenceRef='f'.repeat(64);},
  s=>{s.report.accountEvidenceRef='e'.repeat(64);},
  s=>{s.defense.accountRevision=s.report.accountRevision+1;},
  s=>{s.defense.canNotify=true;},
  s=>{s.defense.researchOnly=false;}
 ];
 for(const forge of forgeries){
  const root=render(t,forge),text=readout(root).textContent;
  assert.match(text,/攻防证据未知/);
  assert.match(root.textContent,/原账户、版本、证据指纹或核对时间无法匹配，集中度未知/);
  for(const absent of ['15,000.00','66.67%','23.64%','9.18','每 1% 跌幅追加损失（元）','委托数 0'])
   assert.doesNotMatch(text,new RegExp(escape(absent)),'伪造后不得出现 '+absent);
 }
});

test('case.rows 的 residualCents 被剥离或为 null 时绝不按 0 显示',t=>{
 const text=readout(render(t,s=>{
  const c=s.defense.liquidityStress.cases[2];
  c.rows[0].residualCents=null;
  c.residualHoldingExposure=null;c.largestResidualWeightPct=null;c.largestThemeResidualWeightPct=null;
 })).textContent;
 assert.match(text,/0\.00% 未知 未知 未知 0 后端估计未验证/);
 assert.doesNotMatch(text,/ 0\.00% 0\.00/);
 assert.doesNotMatch(text,/15,000\.00|66\.67%/);
});

test('最差十分位共跌比例写作历史描述，不写成概率或危机标签',t=>{
 const text=readout(render(t)).textContent;
 assert.match(text,/历史同日共跌比例 \/ 最差十分位描述/);
 assert.match(text,/最差十分位同日共跌比例（描述）/);
 assert.match(text,/不是概率、危机标签、共同因子归因或独立危机认证/);
 assert.doesNotMatch(text,/共跌概率|发生概率|预测概率|概率为|概率：|危机状态|独立危机认证通过/);
});

test('canTrade=true 行不渲染数值，也不生成可操作入口',t=>{
 const section=readout(render(t,s=>{
  s.defense.additions[0].canTrade=true;
  s.defense.heldProfitRisk[1].canTrade=true;
 })),text=section.textContent;
 assert.match(text,/未知（标志不符）/);
 assert.match(text,/600001 未知 \/ 证据不足 未知 未知 未知/);
 assert.doesNotMatch(text,/9\.18|10\.00%|估计未验证，不可加仓 10\.00/);
 assert.equal(tags(section,'button').length,0);
 assert.equal(tags(section,'a').length,0);
 assert.doesNotMatch(text,/确认加仓|允许加仓|提交订单|立即加仓/);
});

test('状态或标志不符、字段缺失时逐块保持未知并保留缺项原因',t=>{
 const text=readout(render(t,s=>{
  s.defense.liquidityStress.status='estimated-unverified';
  s.defense.jointLoss.status='unknown';
  s.defense.heldProfitRisk.forEach(x=>{x.status='exposure-only';});
  s.defense.additions[0].status='exposure-only';
  delete s.defense.pending;
 })).textContent;
 assert.match(text,/情景状态、只读标志或情景字段不符合原研究合同/);
 assert.match(text,/状态、独立认证标志或证券对字段不符合原研究合同/);
 assert.match(text,/仅敞口已知，保持未知/);
 assert.match(text,/未知 \/ 证据不足/);
 assert.match(text,/未取得原待买委托证据(或字段缺项)?，保持未知/);
 assert.match(text,/委托数 未知 剩余委托金额（元） 未知 估计含费冻结（元） 未知/);
 assert.doesNotMatch(text,/15,000\.00|23\.64%|9\.18|10\.00%/);
});

test('defense 缺失时原风险中心其它 section 不受影响',t=>{
 const root=render(t,s=>{delete s.report.defense;}),all=root.textContent,text=readout(root).textContent;
 assert.match(text,/攻防证据未知/);
 assert.doesNotMatch(text,/15,000\.00|23\.64%|9\.18/);
 // 规模风格联合压力本身取自 defense.styleShock；defense 缺失时本就不该出现。
 for(const title of ['持仓集中度核对','历史风险与证据覆盖','资金规模与容量压力',
  '原计划仓位预演','继续持有与候选机会成本','保留可用现金与新增机会','现金流调整后的绩效','原账户防御控制'])
  assert.match(all,new RegExp(escape(title)),'原有 section '+title+' 不应消失');
 assert.match(all,/原账户、版本、证据指纹或核对时间无法匹配，集中度未知/);
 assert.match(all,/25,000\.00/);
});
