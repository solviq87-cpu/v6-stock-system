'use strict';
// Check the original reported CNY amounts independently of score, ranking and signal labels.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {localReviewContext}=require('../src/core/local-close-breadth');
const {selectHistory,evaluate}=require('../src/core/close-market-scan');
const {sameTencentCloseAmount}=require('../src/core/public-market');
const {resolver}=require('../src/core/close-turnover-check');

async function verify(directory,day){
 const dirs=process.env.V6_CLOSE_HISTORY_DIR.split(path.delimiter),now=Date.now();
 const {closeAmountReceipt}=await import('../public/nova/stock-close-binding.mjs');
 const ctx=localReviewContext({marketClock:{trading:false},closeSession:{day,archiveOnlyRead:true}},directory);
 const resolve=resolver(dirs,day,now,ctx.rosterCodes);
 const counts={beijing:0,others:0,belowTenThousandStep:0},pairs=[];
 for(const q of ctx.observations()){
  assert.equal(q.amountMethod,'reported');
  assert.equal(q.amountUnit,'CNY');
  if(!q.code.startsWith('920')){
   counts.others++;assert.equal(q.amount%10000,0);continue;
  }
  counts.beijing++;
  assert.equal(q.amount%100,0);
  if(q.amount%10000)counts.belowTenThousandStep++;
  const selected=selectHistory(dirs,q,day,now);
  if(selected?.k.src!=='ths')continue;
  const {dir,k}=selected,file=path.join(dir,q.code+'.json'),original=fs.readFileSync(file);
  const historyAmountYuan=k.rows.at(-1).amount;
  const m={code:q.code,amountYuan:q.amount,historyAmountYuan};
  assert(sameTencentCloseAmount(q.code,q.amount,historyAmountYuan));
  assert(closeAmountReceipt(m));
  assert.equal(Math.round(historyAmountYuan/100)*100,q.amount);
  const row=evaluate(q,k,day,now,null,null,resolve);
  assert(row&&row.historicalOnly&&!row.canTrade&&!row.canNotify);
  for(const delta of [-100,100]){
   assert.throws(()=>selectHistory(dirs,{...q,amount:q.amount+delta},day,now),/实报日线/);
   assert(!closeAmountReceipt({...m,amountYuan:q.amount+delta}));
  }
  assert(original.equals(fs.readFileSync(file)));
  pairs.push({...m,quoteAt:q.quoteAt,receivedAt:k.receivedAt,hits:row.hit.map(h=>h.id),unknown:row.unknown});
 }
 assert(pairs.length>0);
 console.log(JSON.stringify({day,counts,pairs,stepCny:100,adjacentStepRejected:true,historicalOnly:true}));
}
verify(...process.argv.slice(2)).catch(e=>{console.error(e);process.exitCode=1;});
