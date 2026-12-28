'use strict';
// Isolated offline negative controls only; no statements about observed market data.
const crypto=require('node:crypto'), cp=require('node:child_process'), assert=require('node:assert/strict');
const run=(...args)=>cp.execFileSync('git',['-C',process.env.REPO,...args],{maxBuffer:8000000});
const SHA='7b30a02a',old='37c0300e',server='df73f623',sha=rev=>crypto.createHash('sha256').update(run('show',rev+':V6_BO/server.js')).digest('hex');
const proofs={world:'offline-only',server:{revision:sha(SHA),frozen:sha(server),lines:run('diff','--numstat',server,SHA,'--','V6_BO/server.js').toString().trim()}};
for(const name of ['devices','notifications']){
 const {serverSha256,restoredRoles,privateReadsDenied,verified}=JSON.parse(run('show',SHA+':docs/validation/fayo-1151-browser/'+name+'.json'));
 proofs.server[name]={serverSha256,restoredRoles,privateReadsDenied,verified};
 assert.equal(serverSha256,proofs.server.frozen);assert.notEqual(serverSha256,proofs.server.revision);
}
const symbol='302132',day='2026-12-25',at=Date.parse(day+'T18:00:00+08:00'),clock=()=>at;
async function check(){
 const rows=[];
 for(let t=at;rows.length<30;t-=86400000){
  const d=new Date(t);
  if(![0,6].includes(d.getUTCDay()))rows.unshift({day:d.toISOString().slice(0,10),open:10,high:12,low:9,close:11,volume:32100});
 }
 const raw=Buffer.from(JSON.stringify({result:{status:{code:0},data:rows}}));
 const {fetchSinaHistory}=require('./7b30a02a/V6_BO/src/research/public-history-fallback');
 const packet=await fetchSinaHistory({symbol,historyDays:30},{request:async()=>({raw,status:200}),clock});
 for(const rev of [old,SHA]){
  const {requestFor}=require('./'+rev+'/V6_BO/src/core/hithink-history');
  const {fetchCloseFlags}=require('./'+rev+'/V6_BO/src/research/close-stock-details');
  const p=proofs[rev]={hithink:run('rev-parse',rev+':V6_BO/src/core/hithink-history.js').toString().trim(),consumer:run('rev-parse',rev+':V6_BO/src/research/close-stock-details.js').toString().trim()};
  try{p.identity=requestFor(symbol,30,at).thscode}catch(e){p.identity=e.code;}
  for(const [label,patch] of Object.entries({control:{},wrongExchange:{exchange:'SSE'},future:{knownAt:at+1},otherStock:{symbol:'600001'},withdrawn:{withdrawn:true}})){
   const specimen=structuredClone(packet);Object.assign(specimen.stock.bars[15],patch);
   p[label]=!!(await fetchCloseFlags(symbol,day,{clock,history:async()=>specimen,hithinkEnabled:false}));
  }
 }
 console.log(JSON.stringify(proofs,null,2));
}
check();
