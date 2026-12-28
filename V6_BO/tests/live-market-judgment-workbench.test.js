'use strict';
// Red-to-green evidence for the original /research.html live-market workbench:
// the /api/research/live-market reply spreads result fields at the top level,
// so data.analysis||data.result used to be {} and every card read "不可用".
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const hash=text=>require('node:crypto').createHash('sha256').update(text).digest('hex');
const {researchLiveMarket}=require('../src/core/live-market-research');
const {createBreadthDailyTracker}=require('../src/core/market-breadth-daily');
const root=path.join(__dirname,'..'),repo=path.join(root,'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const html=read('public/research.html');
const workbench=read('public/assets/research-workbench.js');
const summary=read('public/assets/market-judgment-summary.js');
const viewSource=read('public/nova/market-judgment-view.mjs');
// Independent pre-bridge byte anchors from 566500c5aee25213bb5719e3efa5ad55cee98e8a.
const originalWorkbench='4820945befe7ee5883f8d7428be79f7b2dc03edfff8afc8f95925900e0de90b2';
const originalScripts='11c687c9a2244880bb1c6f1e807516309d27df8214e309c5ef23b569cbc8b420';
let projectMarketJudgment=null;
const projectionReady=(async()=>{projectMarketJudgment=(await import('../public/nova/market-judgment-view.mjs')).projectMarketJudgment;})();

// Reuse tests/market-phenomena-breadth-daily-display.test.mjs:23-40 receipts():
// researchLiveMarket + createBreadthDailyTracker for real same-capture phenomena
// and daily breadth accumulation, including a noted gap and persistence.
const DATES=['2026-12-08','2026-12-09','2026-12-10'];
const capture=(date,pcts)=>({date,source:'eastmoney-clist-unverified-live',universeSize:pcts.length,
 retrievedAt:date+'T02:05:00.000Z',startedAt:date+'T02:04:00.000Z',
 sourceCoverage:{monetaryUnit:'provider-CNY-unverified'},
 stocks:pcts.map((pctChange,i)=>({code:String(i+1).padStart(6,'0'),pctChange,amount:100*(i+1),
  mainNetInflow:10,mainNetInflowPct:5,vendorQuoteAt:Date.parse(date+'T02:04:59.000Z')}))});
async function receipts(){
 const tracker=createBreadthDailyTracker();let calls=0,out;
 for(const [i,date] of DATES.entries()){
  if(i===1){tracker.noteGap(date,'blocked-capture');continue;}
  out=await researchLiveMarket({now:Date.parse(date+'T02:05:02.000Z'),
   breadthDailyTracker:tracker,breadthExpectedDates:DATES,
   fetchSnapshot:async()=>{calls++;return capture(date,[1,-1,2]);}});
 }
 return {result:out,market:{phenomena:out.phenomena,breadthDaily:out.breadthDaily},calls};
}
// Exact server shape: reply(200,{ok:true,...result,candidateInputScope:...}).
const flat=result=>({ok:true,...result,candidateInputScope:{}});

// Isolated DOM harness over the real research-workbench.js and the new bridge.
function harness({reply,project,loadSummary=true,source=workbench}){
 const elements=new Map(),calls=[];
 class Element{
  constructor(id){this.id=id;this._text='';this._html='';this.children=[];this.value='';this.disabled=false;this.hidden=false;this.files=[];}
  addEventListener(){}
  appendChild(child){this.children.push(child);return child;}
  replaceChildren(...children){this.children=children.flat(Infinity).filter(x=>x!=null);}
  insertAdjacentHTML(){}
  setAttribute(){}
  get classList(){return {add(){},remove(){}};}
  get textContent(){return this._text+this.children.flat(Infinity).map(x=>x instanceof Element?x.textContent:String(x)).join(' ');}
  set textContent(value){this._text=String(value);this.children=[];}
  get innerHTML(){return this._html;}
  set innerHTML(value){this._html=String(value);this.children=[];}
 }
 const get=id=>{if(!elements.has(id))elements.set(id,new Element(id));return elements.get(id);};
 const sandbox={document:{getElementById:get,createElement:()=>new Element()},
  fetch:async(url,options={})=>{calls.push({url,options});
   return url==='/api/research/live-market'?{ok:true,json:async()=>reply}:{ok:true,json:async()=>({ok:false})};},
  prompt:()=>'',console,setTimeout:()=>{},clearTimeout:()=>{},
  AbortController:class{constructor(){this.signal={};}abort(){}}};
 if(project)sandbox.V6MarketJudgmentProjection=project;
 const context=vm.createContext(sandbox);
 vm.runInContext(source,context,{filename:'research-workbench.js'});
 if(loadSummary)vm.runInContext(summary,context,{filename:'market-judgment-summary.js'});
 return {get,calls};
}
async function click(h){await h.get('fetchLiveMarket').onclick();return h;}

test('original page mounts the same-origin projection bridge without disturbing existing scripts',()=>{
 assert.match(html,/<div id="liveMarketJudgment" aria-live="polite"><\/div>/);
 assert.match(html,/<script type="module">import \{projectMarketJudgment\} from '\/nova\/market-judgment-view\.mjs'; globalThis\.V6MarketJudgmentProjection=projectMarketJudgment;<\/script>/);
 assert.match(html,/<script src="\/assets\/market-judgment-summary\.js"><\/script>/);
 assert.ok(html.indexOf('/assets/market-judgment-summary.js')>html.indexOf('/assets/research-workbench.js'));
 assert.ok(html.indexOf('id="liveMarketJudgment"')>html.indexOf('id="liveMarketSummary"'));
 assert.ok(html.indexOf('id="liveMarketJudgment"')<html.indexOf('id="liveMarketCandidates"'));
 const scripts=text=>[...text.matchAll(/<script src="([^"]+)"><\/script>/g)].map(x=>x[1]);
 assert.equal(scripts(html).filter(x=>x==='/assets/market-judgment-summary.js').length,1);
 const newScripts=scripts(html).filter(x=>x!=='/assets/market-judgment-summary.js');
 assert.equal(hash(JSON.stringify(newScripts)),originalScripts,'existing script order and v= versions stay verbatim');
 assert.match(workbench,/data\.analysis\|\|data\.result\|\|\(data\.ok===true\?data:\{\}\)/);
 assert.match(workbench,/globalThis\.V6MarketJudgmentSummary\?\.render\?\.\(r\)/);
 assert.doesNotMatch(summary,/innerHTML|fetch\(|XMLHttpRequest/);
 assert.doesNotMatch(viewSource,/fetch\(|XMLHttpRequest|WebSocket/);
});

 const oldLine='  const r=data.analysis||data.result||{},b=r.breadth||{},regime=r.regime||{},join=r.candidateIntersection||{},meta=r.snapshotMetadata||{};';
 const newLine='  const r=data.analysis||data.result||(data.ok===true?data:{}),b=r.breadth||{},regime=r.regime||{},join=r.candidateIntersection||{},meta=r.snapshotMetadata||{};';
 const headWorkbench=workbench.replace(newLine,oldLine).replace('  globalThis.V6MarketJudgmentSummary?.render?.(r);\n','');
 assert.equal(hash(headWorkbench),originalWorkbench);
test('minimal source delta: only the flat-reply line and one guarded bridge call differ from the pre-bridge source',()=>{
 const anchor="  if(!b.usable)status.textContent+=' 市场宽度不可用：'";
 const expected=headWorkbench.replace(oldLine,newLine).replace(anchor,
  '  globalThis.V6MarketJudgmentSummary?.render?.(r);\n'+anchor);
 assert.equal(workbench,expected,'all existing cards, status text, failure handling, 4-key whitelist and placeholders stay verbatim');
});

test('flat reply fills the four cards and the read-only projection appears with no extra request',async()=>{
 await projectionReady;
 const {result,calls}=await receipts();
 assert.equal(calls,2,'receipts still use two explicit captures');
 const reply=flat(result);
 const h=await click(harness({reply,project:projectMarketJudgment}));
 const cards=h.get('liveMarketSummary').innerHTML;
 assert.doesNotMatch(cards,/不可用/);
 assert.match(cards,/100\.0%/);
 assert.match(cards,/2 \/ 1 \/ 0/);
 assert.match(cards,/0 只/);
 for(const label of ['市场覆盖率','上涨 / 下跌 / 平盘','市场环境','候选行情匹配'])assert.ok(cards.includes(label),label);
 const judgment=h.get('liveMarketJudgment').textContent;
 assert.match(judgment,/同源采样现象与日广度积累观察/);
 assert.match(judgment,/仅为描述性只读观察/);
 assert.match(judgment,/不补零/);
 assert.match(judgment,/不显示概率或成功率/);
 assert.match(judgment,/不生成交易、通知或晋级入口/);
 assert.match(judgment,/同源采样观察：2 项/);
 assert.match(judgment,/缺项与未知原因/);
 assert.match(judgment,/日广度连续观察段（描述性）/);
 assert.equal(projectMarketJudgment(reply).status,'descriptive-unverified');
 // Existing status/risk/candidates wording is the HEAD wording, verbatim.
 const status=h.get('liveMarketStatus').textContent,risk=h.get('liveMarketRisk').innerHTML,candidates=h.get('liveMarketCandidates').textContent;
 assert.match(status,/^行情来源 /);
 for(const phrase of ['（不是逐股报价日期）。','未经交易所认证，不替代K线、公告和可成交性验证，候选评分未修改。','市场环境：'])
  assert.ok(status.includes(phrase)&&headWorkbench.includes(phrase),phrase);
 assert.ok(status.includes('市场环境：'+result.regime.reason));
 assert.ok(risk.includes('<th>股票</th><th>原评分</th><th>风险状态</th><th>缺失证据 / 说明</th>')&&headWorkbench.includes('<th>股票</th><th>原评分</th>'));
 assert.ok(risk.includes(result.riskEvidence.warning));
 assert.match(candidates,/没有匹配到已有候选股票；不会自动创建候选。/);
 assert.equal(h.calls.filter(x=>x.url==='/api/research/live-market').length,1,'no second request');
 assert.equal(h.calls.length,2,'only capabilities + live-market');
});

test('forged captureFingerprint or forwardFilled collapses the whole readout to unknown without values',async()=>{
 await projectionReady;
 const {result}=await receipts();
 const cases=[
  r=>({...r,phenomena:{...r.phenomena,captureFingerprint:'z'.repeat(64)}}),
  r=>({...r,breadthDaily:{...r.breadthDaily,forwardFilled:true}}),
  r=>({...r,breadthDaily:{...r.breadthDaily,recoverySequence:{...r.breadthDaily.recoverySequence,gapBreaksRun:false}}})
 ];
 for(const mutate of cases){
  const h=await click(harness({reply:flat(mutate(result)),project:projectMarketJudgment}));
  const text=h.get('liveMarketJudgment').textContent;
  assert.match(text,/未知/);
  assert.match(text,/投影状态为 unknown|未通过核验/);
  assert.doesNotMatch(text,/同源采样观察：/);
  assert.doesNotMatch(text,/连续观察段/);
  assert.doesNotMatch(text,new RegExp(result.phenomena.captureFingerprint));
  assert.doesNotMatch(text,/[0-9]/,'unknown readout must not show numeric values');
  assert.equal(h.get('liveMarketSummary').innerHTML.includes('不可用'),false,'the flat-reply fix still holds');
 }
});

test('missing bridge leaves the original flow intact and says explicitly unknown',async()=>{
 await projectionReady;
 const {result}=await receipts(),reply=flat(result);
 const bridged=await click(harness({reply,project:projectMarketJudgment}));
 const bare=await click(harness({reply,project:null}));
 for(const [element,prop] of [['liveMarketStatus','textContent'],['liveMarketRisk','innerHTML'],
  ['liveMarketCandidates','textContent'],['liveMarketSummary','innerHTML']])
  assert.equal(bare.get(element)[prop],bridged.get(element)[prop],element+' unchanged without bridge');
 assert.match(bare.get('liveMarketJudgment').textContent,/未知 · 缺少同源投影桥接函数 V6MarketJudgmentProjection，未产出指标/);
 assert.doesNotMatch(bare.get('liveMarketJudgment').textContent,/同源采样观察：/);
 assert.equal(bare.calls.filter(x=>x.url==='/api/research/live-market').length,1);
 const noSummary=await click(harness({reply,project:projectMarketJudgment,loadSummary:false}));
 assert.equal(noSummary.get('liveMarketSummary').innerHTML,bridged.get('liveMarketSummary').innerHTML);
 assert.equal(noSummary.get('liveMarketJudgment').textContent,'','no summary asset means no projection DOM writes');
});
