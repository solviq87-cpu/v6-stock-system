'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {localCloseReview,reviewSecurity}=require('../src/core/local-close-review');
const {auditClose}=require('../src/core/local-close-breadth');
const {quantHistoryConditions}=require('../src/core/quant-history-conditions');
const day='2025-03-03',at=Date.parse(day+'T15:15:00+08:00');
const q={quoteSource:'tencent',tradeDate:day,priceBasis:'unadjusted',volumeUnit:'lots',
  amountUnit:'CNY',canTrade:false,canNotify:false,code:'600000',name:'测试银行',price:104,
  preClose:100,turnover:6,pct:4,volume:150,quoteAt:at,receivedAt:at+100,floatCap:42e8};
const dates=[];
for(let t=Date.parse(day);dates.length<21;t-=86400000){
  if(![0,6].includes(new Date(t).getUTCDay()))dates.unshift(new Date(t).toISOString().slice(0,10));
}
const rows=dates.map((date,i)=>{
  const price=i===20?104:81+i;
  return {date,open:price,close:price,low:price,high:price,volume:i===20?150:100,turnover:4};
});
const k={rows,receivedAt:at+100,src:'tx',adjust:'qfq',volumeUnit:'lots',code:q.code};

test('formal shrink, turnover and breakout rules retain strict bounds and prior windows',()=>{
  const a=quantHistoryConditions(rows,4,6);
  assert.deepEqual([a.shrink,a.moderate,a.expansion,a.breakout],[false,true,true,true]);
  assert.equal(a.volume5,100);
  assert.equal(a.high20,100);
  assert.equal(quantHistoryConditions(rows,3.1,6).moderate,false);
  assert.equal(quantHistoryConditions(rows,5.01,6).expansion,false);
  const withVol=v=>quantHistoryConditions([...rows.slice(0,-1),{...rows.at(-1),volume:v}],4,6);
  assert.equal(withVol(130).breakout,false);
  assert.equal(withVol(99).shrink,true);
});

test('missing turnover history is unknown and conflicting or withdrawn inputs cannot be reviewed',()=>{
  const result=reviewSecurity(q,{...k,rows:rows.map(r=>({...r,turnover:null}))},day,at+200);
  assert.deepEqual(result.rules.map(r=>r.state),['unknown','miss','unknown','unknown','unknown','hit']);
  for(const edit of [{code:'600001'},{price:102},{volume:149},{simulated:true},{canTrade:true}])
    assert.equal(reviewSecurity({...q,...edit},k,day,at+200),null);
  for(const edit of [{adjust:'hfq'},{receivedAt:at+202},{receivedAt:at-600000},{revoked:true},{src:'unknown'}])
    assert.equal(reviewSecurity(q,{...k,...edit},day,at+200),null);
});

test('read-only route evidence keeps sample, market and execution scopes distinct',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pool-close-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const entries=Array.from({length:4000},(_,i)=>({code:String(600000+i)}));
  const roster={source:'sina-hs_a',entries,coverage:{expectedTotal:entries.length},rosterComplete:true,fetchedAt:at+10};
  const report={...auditClose(roster,entries.map(e=>({...q,...e})),day),roster};
  fs.writeFileSync(path.join(dir,day+'.json'),JSON.stringify(report));
  fs.writeFileSync(path.join(dir,q.code+'.json'),JSON.stringify(k));
  const state={marketClock:{trading:false},closeSession:{day,archiveOnlyRead:true}};
  const read=(quotes=[q])=>localCloseReview(state,dir,quotes,dir);
  const r=read();
  const previous=process.env.V6_LOCAL_READONLY_MARKET;
  try {
    process.env.V6_LOCAL_READONLY_MARKET="1";
    assert.equal(require("../src/core/local-close-breadth").localReviewContext(state,dir),null,"cached unpinned source cannot enter local-only review");
  } finally {
    if(previous===undefined)delete process.env.V6_LOCAL_READONLY_MARKET;else process.env.V6_LOCAL_READONLY_MARKET=previous;
  }
  assert.deepEqual([r.observed,r.reviewed,r.fullMarketVerified,r.completeForScope,r.canTrade,r.canNotify],[4000,1,false,false,false,false]);
  assert.equal(r.rows[0].rules.length,6);
  assert.equal(r.stocks,undefined);
  assert.equal(read([{...q,pct:3.99}]).reviewed,0);
  assert.equal(read([q,q]),null);
  state.marketClock.trading=true;
  assert.equal(read(),null);
});

test('UI verifies score components, sample counts, date and no trading authority',async()=>{
 const {scanScoreLines}=await import('../public/nova/scan-score-readout.mjs');
 const row=reviewSecurity(q,k,day,at+200);
 const report={kind:'local-close-review',day,knownAt:at+100,fullMarketVerified:false,completeForScope:false,
   canNotify:false,canTrade:false,decisionUsable:false,requested:1,reviewed:1,matched:1,observed:1,total:2,rows:[row],
   ruleCoverage:row.rules.map(r=>({id:r.id,hits:+(r.state==='hit'),misses:+(r.state==='miss'),unknown:+(r.state==='unknown')}))};
 assert.equal(row.scoreEvidence.observedRaw,64+row.scoreEvidence.adjustment);
 assert.equal(scanScoreLines(report,day).length,3);
 for(const patch of [{matched:0},{day:'2025-03-02'},{canTrade:true},{rows:[row,row]},{ruleCoverage:[]}]){
   assert.deepEqual(scanScoreLines({...report,...patch},day),[]);
 }
 row.scoreEvidence.observedRaw++;
 assert.deepEqual(scanScoreLines(report,day),[]);
});

test('market pass records missing history, partial score inputs and true hits separately',t=>{
 const {buildCloseScan}=require('../src/core/close-market-scan');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'market-close-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const entries=Array.from({length:4000},(_,i)=>({code:String(600000+i)}));
 const roster={source:'sina-hs_a',entries,coverage:{expectedTotal:entries.length},rosterComplete:true,fetchedAt:at+10};
 const stocks=entries.map((e,i)=>({...q,...e,open:104,high:104,low:104,floatCap:i<2?42e8:20e8}));
 fs.writeFileSync(path.join(dir,day+'.json'),JSON.stringify({...auditClose(roster,stocks,day),roster}));
 const bars=rows.map((r,i)=>({...r,amount:r.volume*r.close*100,turnover:i===20?6:4}));
 const write=(code,price)=>fs.writeFileSync(path.join(dir,code+'.json'),
  JSON.stringify({...k,amountUnit:"CNY",amountMethod:"reported",code,rows:[...bars.slice(0,-1),{...bars.at(-1),close:price}]}),{mode:0o600});
 write(q.code,104);
 const scan=buildCloseScan(dir,[dir],day,at+1000);
 assert.equal(scan.counts.missingHistory,1);
 assert.equal(scan.counts.excludedByPolicy,3998);
 assert.equal(scan.counts.evaluated,1);
 assert.deepEqual(scan.items[0].hit.map(x=>x.id),[3,4,6]);
 assert.equal(scan.candidates[0].turnoverRank2d,null);
 const {reportedHistory}=require('../src/core/close-market-scan');
 assert.equal(reportedHistory(scan,[dir],q.code).rows.at(-1).amount,1560000);
 assert.equal(reportedHistory(scan,[dir],'600001'),null);
 write(q.code,103);
 assert.throws(()=>reportedHistory(scan,[dir],q.code),/归档已变化/);
 write(q.code,104);
 write('600001',105);
 assert.equal(buildCloseScan(dir,[dir],day,at+1000).counts.invalidHistory,1);
 write('600001',104);
 const final=buildCloseScan(dir,[dir],day,at+1000);
 assert.equal(final.counts.turnoverInputs,2);
 assert.equal(final.candidates[0].turnoverRank2d,1);
 assert.notEqual(scan.snapshotId,final.snapshotId);
 // Unknown roster members can still precede any observed stock.
 const excludedQuotes=[{...stocks.at(-1),price:null}];
 fs.writeFileSync(path.join(dir,day+'.json'),JSON.stringify({...auditClose(roster,[...stocks.slice(0,-1),...excludedQuotes],day),roster,excludedQuotes}));
 const partial=buildCloseScan(dir,[dir],day,at+1000);
 assert.equal(partial.counts.marketTurnoverInputs,2);
 assert.equal(partial.counts.unobserved,1);
 assert.deepEqual(partial.candidates.map(r=>r.marketRankRange),final.candidates.map(r=>r.marketRankRange));
 assert.equal(Math.max(...partial.candidates.map(r=>r.marketRankRange[1])),entries.length);
});

test('STAR turnover keeps exact odd shares and normalizes only the strategy input to lots',()=>{
 const star={...q,code:'688328',volume:15023,volumeUnit:'shares'};
 const history={...k,code:star.code,rows:[...rows.slice(0,-1),{...rows.at(-1),reportedVolumeShares:15023}]};
 const r=reviewSecurity(star,history,day,at+1000);
 assert.equal(r.volume,150);
 assert.equal(r.reportedVolume,15023);
 assert.equal(reviewSecurity({...star,volume:15024},history,day,at+1000),null);
 assert.equal(reviewSecurity({...star,volume:150,volumeUnit:'lots'},history,day,at+1000),null);
});

test('half lot requires exact shares, matching OHLC and independently reported rounded amounts',()=>{
 const {evaluate}=require('../src/core/close-market-scan');
 const quote={...q,open:104,high:104,low:104,amount:1570000,amountMethod:'reported'};
 const bar={...rows.at(-1),volume:151,reportedVolumeShares:15050,turnover:6.011,amount:1565200};
 const read=(patch={},override={})=>evaluate({...quote,...override},{...k,src:'ths',sharesPerLot:100,
  amountUnit:'CNY',amountMethod:'reported',rows:[...rows.slice(0,-1),{...bar,...patch}]},day,at+1000);
 assert.equal(read().halfLot.shares,15050);
 for(const patch of [{reportedVolumeShares:15049},{reportedVolumeShares:15051},{volume:152},{turnover:6.012},
  {amount:1564900},{high:105}])assert.equal(read(patch),null);
 assert.equal(read({},{amountMethod:'estimated'}),null);
});

test('short listings may provide turnover evidence without satisfying the full strategy window',()=>{
 const {comparableHistory}=require('../src/core/local-close-review');
 const short={...k,rows:rows.slice(-9)};
 assert.equal(comparableHistory(q,short,day,at+200),null);
 assert.equal(comparableHistory(q,short,day,at+200,['tx'],true).length,9);
 assert.equal(comparableHistory(q,{...k,rows:rows.slice(-4)},day,at+200,['tx'],true),null);
 assert.equal(comparableHistory(q,{...short,simulated:true},day,at+200,['tx'],true),null);
});

test('snapshot-bound 36-rule detail forbids cross-scope or ambiguous batch ids',()=>{
 const {closeQuery}=require('../src/strategy/research36-close');
 const params={symbol:'000001',date:day,snapshot:'1'.repeat(24)};
 const read=obj=>closeQuery(new URLSearchParams(obj));
 assert.equal(read(params).snapshot,params.snapshot);
 assert.equal(read({...params,snapshot:'no'}),null);
 assert.equal(read({...params,basis:'szse-turnover'}),null);
 const dup=new URLSearchParams(params);dup.append('snapshot',params.snapshot);
 assert.equal(closeQuery(dup),null);
});

test('a partial five-session turnover window stays unknown without suppressing independent breakouts',()=>{
 for(const turnover of [null,undefined,0,-1,'4',NaN,Infinity]){
  const bars=rows.map((b,i)=>i===rows.length-6?{...b,turnover}:b);
  const x=quantHistoryConditions(bars,4,6);
  assert.deepEqual([x.turnoverRatio,x.moderate,x.expansion,x.breakout],[null,null,null,true]);
 }
 const partial=rows.map((b,i)=>i===rows.length-2?{...b,turnover:null}:b);
 const reviewed=reviewSecurity(q,{...k,rows:partial},day,at+200);
 assert.equal(reviewed.turnoverRatio,null);
 assert.deepEqual(reviewed.rules.slice(2,4).map(r=>r.state),['unknown','unknown']);
 assert.deepEqual(reviewed.scoreEvidence.hitIds,[6]);
 assert.equal(quantHistoryConditions(rows,4,0).turnoverRatio,0);
 assert.equal(quantHistoryConditions(rows.slice(-5),4,6).turnoverRatio,null);
});

test('a balanced empty daily directory produces diagnostics only and recovers on the next generation',async t=>{
 const {createCloseScanRuntime,page}=require('../src/server/close-scan-runtime');
 const {localCloseBreadth}=require('../src/core/local-close-breadth');
 const {closeGapFacts,closeUrl}=await import('../public/nova/close-scan-panel.mjs');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'empty-daily-'));
 const entries=Array.from({length:4000},(_,i)=>({code:String(600000+i)}));
 const roster={source:'sina-hs_a',entries,coverage:{expectedTotal:entries.length},rosterComplete:true,fetchedAt:at+10};
 const stocks=entries.map((e,i)=>({...q,...e,open:104,high:104,low:104,floatCap:i<2?42e8:20e8}));
 fs.writeFileSync(path.join(dir,day+'.json'),JSON.stringify({...auditClose(roster,stocks,day),roster}));
 const state={marketClock:{trading:false},closeSession:{day,archiveOnlyRead:true}};
 const breadth=localCloseBreadth(state,dir),warnings=[];
 const runtime=createCloseScanRuntime({directory:dir,histories:[dir],dayOf:()=>day,warn:r=>warnings.push(r)});
 t.after(()=>{runtime.close();fs.rmSync(dir,{recursive:true,force:true});});
 async function wait(read){
  const end=Date.now()+20000;
  while(Date.now()<end){
   const result=read();
   if(result)return result;
   await new Promise(resolve=>setTimeout(resolve,50));
  }
  assert.fail('generation timed out '+JSON.stringify(warnings));
 }
 const gap=await wait(()=>runtime.display(state,breadth).closeInputGap);
 assert.equal(gap.counts.missingHistory,2);
 assert.equal(runtime.read(),null);assert.equal(runtime.chart(q.code,day),null);
 assert.equal(page(gap,'matches').ok,false);
 assert.deepEqual(runtime.display(state,{...breadth,adv:1}),{});
 const route='/api/v6/matches',input={...state,localCloseBreadth:breadth,closeInputGap:gap};
 assert.match(closeGapFacts(input,route),/缺日线 2/);
 assert.equal(closeUrl(route,input,day),null);
 for(const change of [{counts:{...gap.counts,matched:0}},{counts:{...gap.counts,observed:1}},
   {canNotify:true},{canTrade:true},{items:[]},{knownAt:Date.now()+60000}])
  assert.equal(closeGapFacts({...input,closeInputGap:{...gap,...change}},route),null);
 assert.equal(closeGapFacts({...input,marketClock:{trading:true}},route),null);
 const bars=rows.map((r,i)=>({...r,amount:r.volume*r.close*100,turnover:i===20?6:4}));
 fs.writeFileSync(path.join(dir,q.code+'.json'),JSON.stringify({...k,amountUnit:'CNY',amountMethod:'reported',rows:bars}),{mode:0o600});
 assert.deepEqual(runtime.display(state,breadth),{});
 runtime.refresh();
 const scan=await wait(()=>runtime.read());
 assert.equal(scan.counts.evaluated,1);assert.equal(scan.counts.missingHistory,1);
 const clock=t.mock.method(Date,'now',()=>scan.knownAt-1);
 try {
  assert.equal(runtime.read(),null);
  assert.equal(localCloseBreadth(state,dir),null);
 } finally {clock.mock.restore();}
 assert.equal(runtime.read(),scan);
 assert.equal(localCloseBreadth(state,dir),breadth);
 assert.equal(runtime.display(state,breadth).closeInputGap,undefined);
 // An in-place withdrawal does not touch the parent directory. No manual
 // refresh or timestamp substitution may be needed to retire the old scan.
 const file=path.join(dir,q.code+'.json'),original=fs.readFileSync(file);
 fs.truncateSync(file);
 await wait(()=>!runtime.read());
 const withdrawn=await wait(()=>runtime.display(state,breadth).closeInputGap);
 assert.equal(withdrawn.counts.invalidHistory,1);
 fs.writeFileSync(file,original);
 const recovered=await wait(runtime.read);
 assert.equal(recovered.snapshotId,scan.snapshotId);
 assert.deepEqual(warnings,[]);
});

test('daily scan uses THS precision at 3 lots, preserves both raw values, isolates 301 shares',()=>{
 const {evaluate}=require('../src/core/close-market-scan');
 const quote={...q,volume:303,open:104,high:104,low:104,amount:3120000,amountMethod:'reported'};
 const read=shares=>evaluate(quote,{...k,src:'ths',frequency:'1d',sharesPerLot:100,
  amountUnit:'CNY',amountMethod:'reported',rows:[...rows.slice(0,-1),
   {...rows.at(-1),volume:300,reportedVolumeShares:shares,turnover:6,amount:3120000}]},day,at+1000);
 const row=read(30000);
 assert.equal(row.volumeCheck.delta,300);assert.equal(row.volumeCheck.decisionStable,true);
 assert.equal(row.volumeShares,30000);assert.equal(row.reportedVolume,303);
 assert.equal(read(29999),null);
});

test('conflicting turnover preserves the original open 7% and closed 5% price bounds',()=>{
 const {evaluate}=require('../src/core/close-market-scan');
 for(const [pct,unknown] of [[7,[]],[6.99,[3]],[5,[3,4]],[3.1,[4]],[3,[]]]){
  const price=100+pct;
  const input={...q,price,pct,open:price,high:price,low:price};
  const bars=[...rows.slice(0,-1),{...rows.at(-1),open:price,high:price,low:price,close:price}];
  const result=evaluate(input,{...k,rows:bars},day,at+200,null,null,()=>({selectedSource:'tencent',turnover:6}));
  assert.equal(result.turnoverRatio,null);
  assert.deepEqual(result.unknown.filter(id=>id===3||id===4),unknown,String(pct));
  assert.ok(!result.hit.some(h=>h.id===3||h.id===4));
 }
});

test('a later excluded receipt gates cold and cached reads without redating the usable quotes',t=>{
 const {localCloseBreadth}=require('../src/core/local-close-breadth');
 const {buildCloseScan}=require('../src/core/close-market-scan');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'late-close-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const entries=Array.from({length:4000},(_,i)=>({code:String(600000+i)}));
 const roster={source:'sina-hs_a',entries,coverage:{expectedTotal:entries.length},rosterComplete:true,fetchedAt:at+10};
 const quotes=entries.map(e=>({...q,...e}));
 const late={...quotes.at(-1),receivedAt:at+500,volume:0};
 quotes[quotes.length-1]=late;
 const report={...auditClose(roster,quotes,day),roster,excludedQuotes:[late]};
 fs.writeFileSync(path.join(dir,day+'.json'),JSON.stringify(report),{mode:0o600});
 const state={marketClock:{trading:false},closeSession:{day,archiveOnlyRead:true}};
 let now=at+499;
 const clock=t.mock.method(Date,'now',()=>now);
 assert.equal(localCloseBreadth(state,dir),null);
 now++;
 const b=localCloseBreadth(state,dir);
 assert.equal(b.knownAt,at+100);
 assert.equal(b.omissionReview.knownAt,at+500);
 now--;
 assert.equal(localCloseBreadth(state,dir),null);
 clock.mock.restore();
 assert.throws(()=>buildCloseScan(dir,[dir],day),e=>e.code==='CLOSE_NO_INPUTS'&&e.gap.knownAt===at+500);
});
