'use strict';
// Original archived quotes are never re-authorized. Faults below exercise only
// the publication comparator on detached copies. No broker, ledger or sender.
const fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {executionFacts,cacheAction,select,redundantRetry}=require('../src/core/quote-publication-order');
const {quoteUseEligibility}=require('../src/core/quote-observation-view');
const [source,output]=process.argv.slice(2);
const raw=fs.readFileSync(source),hash=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const {summary,snapshot}=JSON.parse(raw),rows=snapshot.stocks,day=summary.date;
assert.equal(day,'2026-12-21');
assert.equal(new Set(rows.map(r=>r.code)).size,rows.length);
const seen=JSON.stringify(rows),totals={observed:0,previous:0,volume:0,lots:0,shares:0,blocked:0};
const controls={numericText:0,contradictions:0,heldOlder:0,sparse:0};
const records=[];
for(const row of rows){
 assert.equal(row.quoteSource,'tencent');
 assert.equal(row.tradeDate,day);
 assert.equal(row.canTrade,false);
 assert.equal(row.canNotify,false);
 const facts=executionFacts(row);
 const tick={p:row.price,quoteAt:row.quoteAt,executionFacts:facts};
 totals.observed++;
 assert.equal(facts.preClose,row.preClose);
 totals.previous++;
 if(facts.volumeShares!=null){
  assert.ok(['lots','shares'].includes(row.volumeUnit));totals[row.volumeUnit]++;
  assert.equal(facts.volumeShares,row.volumeUnit==='lots'?Math.round(row.volume*100):row.volume);
  totals.volume++;
 }
 const view=quoteUseEligibility(row,row.receivedAt);
 assert.equal(view.canTrade,false);
 assert.equal(view.canNotify,false);
 totals.blocked++;
 records.push([row.code,row.quoteAt,row.receivedAt,facts.preClose,facts.volumeShares]);
 const repeat={...row,preClose:String(row.preClose)};
 assert.equal(cacheAction(tick,repeat),'same');controls.numericText++;
 assert.equal(cacheAction(tick,{...row,preClose:(row.preClose+0.01).toFixed(2)}),'conflict');controls.contradictions++;
 assert.equal(cacheAction(tick,{...row,quoteAt:row.quoteAt-1}),'hold');controls.heldOlder++;
 // Keep original archive restrictions on every copy, including sparse ones.
 assert.equal(redundantRetry(row,{...repeat,volume:undefined}),false);controls.sparse++;
}
assert.equal(select({stocks:rows},Math.max(...rows.map(r=>r.receivedAt)),quoteUseEligibility).size,0);
assert.equal(JSON.stringify(rows),seen);
fs.writeFileSync(output,JSON.stringify({day,provider:'tencent',sourceSHA256:hash(raw),projectionSHA256:hash(JSON.stringify(records)),
 original:totals,controls,live:false,orders:0,notifications:0,unchanged:true},null,2)+'\n',{flag:'wx'});
