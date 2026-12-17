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
