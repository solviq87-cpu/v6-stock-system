'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const src=fs.readFileSync(require.resolve('../server.js'),'utf8');
const block=src.slice(src.indexOf('function klineMaOf('),src.indexOf('\n}',src.indexOf('function briefOfDay('))+2);
function run(signals=[],paper=false){
 const trades=[{code:'000001',side:'买入',price:30,t:1}];
 const scope={S:{signals},PAPER_CFG:{x:{}},PAPER:{x:{positions:{},trades}},dayKeyOf:()=> '20261224'};
 vm.runInNewContext(block,scope);
 const rows=Array.from({length:24},(_,i)=>({date:'202612'+(i+1+'').padStart(2,'0'),close:10+i,high:11+i,low:9+i}));
 const marks=scope.klineMarksOf('000001',rows,paper);
 return {marks,brief:props=>scope.briefOfDay([...rows.slice(0,-1),{...rows.at(-1),...props}],23,marks)};
}
test('viewer cannot read private fills from nested focus or brief',()=>{
 const v=run(),e=run([],true);
 assert.equal(v.brief().trades.length,0);assert.doesNotMatch(v.brief().brief,/模拟盘/);
 assert.equal(e.brief().trades.length,1);assert.match(e.brief().brief,/模拟盘买入/);
});
test('a later signal does not label earlier MA20 candles',()=>{
 const {marks}=run([{code:'000001',date:'20261224',type:'pool'}]);
 assert.equal(marks.algo.lock.length,1);assert.equal(marks.algo.lock[0].date,'20261224');
});
test('unknown OHLCV does not silently become 0 and legitimate zero survives',()=>{
 const {brief}=run();
 assert.match(brief({close:null,turnover:null}).brief,/收 未知（涨跌幅未知） · 量 未知 · 换手 未知/);
 assert.match(brief({pct:0,volume:0,turnover:0}).brief,/\+0.00%.*量 0手 · 换手 0%/);
 assert.match(brief({volume:1200,volumeUnit:'shares',turnover:0.002}).brief,/1200股 · 换手 0.002%/);
});
test('same-sized replacement roster cannot reuse listing identity from previous snapshot',()=>{
 const start=src.indexOf('let _ldIdx =');
 const scope={S:{stocks:[{code:'000001',listedDate:'20260101'}],stocksVersion:1}};
 vm.runInNewContext(src.slice(start,src.indexOf('A.setNoLimitFn',start)),scope);
 assert.equal(scope.listedDateOf('000001'),'20260101');
 scope.S.stocks=[{code:'000002',listedDate:'20261217'}];
 assert.equal(scope.listedDateOf('000001'),0);assert.equal(scope.listedDateOf('000002'),'20261217');
 scope.S.stocks[0].listedDate='20261101';scope.S.stocksVersion++;
 assert.equal(scope.listedDateOf('000002'),'20261101');
});

test('Muse trend readout requires the same stock, cutoff and rounded total for three-session funds',()=>{
 const code=fs.readFileSync(require.resolve('../public/nova/muse-live.js'),'utf8');
 const read=vm.runInNewContext(code.slice(code.indexOf('function trendDetails('),code.indexOf('function poolReadout('))+';trendDetails',
  {kv:JSON.stringify,stamp:n=>String(n),dateOf:s=>s,text:s=>String(s??'未知').replaceAll('<','&lt;'),num:n=>Number.isFinite(n)?String(n):'未知'});
 const quoteAt=Date.parse('2026-12-04T10:00:00+08:00');
 const days=[0,10000,25000].map((main,i)=>({main,date:'2026-12-0'+(i+1),source:'eastmoney',unit:'CNY',retrievedAt:quoteAt-500}));
 const r={code:'600001',quoteAt,why:'<unsafe>',fund3dSum:4,trendEvidence:{code:'600001',quoteAt,computedAt:quoteAt+200,historyThrough:days[2].date,days}};
 const html=read(r);
 assert.match(html,/2026-12-01 · eastmoney · 0/);
 assert.ok(!html.includes('<unsafe>'));
 for(const patch of [{code:'600002'},{quoteAt:quoteAt-1},{fund3dSum:3},{trendEvidence:null}]){
  const result=read({...r,...patch});
  assert.ok(!result.includes('eastmoney'));assert.match(result,/缺同股同报价/);
 }
 days[0].retrievedAt=quoteAt+1;
 assert.ok(!read(r).includes('eastmoney'));
});

test('Muse keeps the original daily chart during brief outage and refuses a revised anchor or a late selection',async()=>{
 const ui=fs.readFileSync(require.resolve('../public/nova/muse-live.js'),'utf8');
 const select={replaceChildren(){},add(){}},body={},code='000586',date='2026-12-16';
 const bar={date,close:10.24,low:10,open:10.1,high:10.45,volumeShares:0,periodComplete:true};
 const original={ok:true,code,priceBasis:'qfq',asOf:date,focusBar:{...bar},focus:{date,brief:'same-bar'}};
 const ctx={$:s=>s==='#focusDate'?select:body,Option:class{},request:1,api:async()=>original,
  dateOf:v=>v,text:String,num:String,kv:JSON.stringify};
 vm.runInNewContext(ui.slice(ui.indexOf('let focusTurn='),ui.indexOf('function wireTrackingArchive(')),ctx);
 ctx.wireHistory(code,[bar],'shares');select.value=date;await select.onchange();
 assert.match(body.innerHTML,/same-bar/);
 for(const patch of [{priceBasis:'raw'},{code:'000585'},{asOf:'2026-12-17'},
   {focusBar:{...bar,close:10.25}},{focusBar:{...bar,volumeShares:null}},{focusBar:{...bar,symbol:'000585'}}]){
  ctx.api=async()=>({...original,...patch});await select.onchange();
  assert.doesNotMatch(body.innerHTML,/same-bar/);assert.match(body.innerHTML,/待核对/);assert.match(body.innerHTML,/10.24/);
 }
 ctx.api=async()=>{throw Error('offline')};await select.onchange();
 assert.match(body.innerHTML,/简析暂不可用/);assert.match(body.innerHTML,/10.24/);
 let done;ctx.api=()=>new Promise(resolve=>{done=resolve});
 const prior=select.onchange();ctx.request++;body.innerHTML='different-stock';done(original);await prior;
 assert.equal(body.innerHTML,'different-stock');
});
test('analysis refresh can reuse only a chart for the same stock, period, time, source and adjustment',()=>{
 const ui=fs.readFileSync(require.resolve('../public/nova/muse-live.js'),'utf8');
 const c={Date:{now:()=>1797500414167}};vm.runInNewContext(ui.slice(ui.indexOf('function sameAnalysisHistory('),ui.indexOf('async function detail(')),c);
 const code='000586',d={code,historyThrough:'2026-12-17',historySource:'tx',historyReceivedAt:1797500414067};
 const chart={code,period:'day',priceBasis:'qfq',asOf:d.historyThrough,dataQuality:{source:'tx',receivedAt:d.historyReceivedAt}};
 assert.equal(c.sameAnalysisHistory(code,d,chart),true);
 for(const receivedAt of [0,-1,1797500414168])
  assert.equal(c.sameAnalysisHistory(code,{...d,historyReceivedAt:receivedAt},{...chart,dataQuality:{source:'tx',receivedAt}}),false);
 for(const bad of [{code:'600000'},{period:'month'},{priceBasis:'raw'},{asOf:'2026-12-16'},
  {dataQuality:{...chart.dataQuality,source:'em'}},{dataQuality:{...chart.dataQuality,receivedAt:d.historyReceivedAt+1}}])
  assert.equal(c.sameAnalysisHistory(code,d,{...chart,...bad}),false);
});

test('review groups reconcile the two source populations and their intersection without treating null as zero',()=>{
 const ui=fs.readFileSync(require.resolve('../public/nova/muse-live.js'),'utf8');
 const scope={};vm.runInNewContext(ui.slice(ui.indexOf('function reviewGroupCoverage('),ui.indexOf('function sourceReviewDetails(')),scope);
 const {mergeLimitReviewPools,buildLimitReviewPool}=require('../src/core/limit-review-pool');
 const day='2026-12-17',receivedAt=Date.parse(day+'T15:30:00+08:00');
 const row=(code,src)=>({code,tradeDate:day,sourceTradeDate:day,receivedAt,src});
 const eastmoneyRows=['000001','000002'].map(c=>row(c,'em'));
 const cls={status:'available',complete:true,source:'cls',tradeDate:day,totalCount:2,fetchedCount:2,uniqueCount:2,
   items:['000002','000003'].map(c=>row(c,'cls'))};
 const {rows,meta}=mergeLimitReviewPools({tradeDate:day,eastmoneyRows,eastmoneyMeta:{totalCount:2,receivedAt},cls});
 const check=(patch={},items=rows)=>scope.reviewGroupCoverage({...meta,...patch},items,day).complete;
 assert.equal(meta.totalCount,null);assert.equal(rows.length,3);assert.equal(check(),true);
 for(const patch of [{intersectionCount:0},{partial:true},{tradeDate:'2026-12-16'},{status:'retained'},
    {sources:[meta.sources[0],meta.sources[0]]},{heldSourceRecordCount:1},{derivedCount:1}])assert.equal(check(patch),false);
 assert.equal(check({},rows.slice(1)),false);
 assert.equal(check({},[rows[0],rows[0],rows[1]]),false);
 const single=buildLimitReviewPool(eastmoneyRows,{providerMeta:{totalCount:2},tradeDate:day});
 assert.equal(scope.reviewGroupCoverage({...single.meta,status:'retained'},single.rows,day).complete,true);
});
