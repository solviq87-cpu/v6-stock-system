'use strict';
const assert=require('node:assert/strict'),cp=require('node:child_process'),fs=require('node:fs'),path=require('node:path');
const root='/workspace/next-cohort/V6_BO',proj='/workspace/private-prod-evidence/';
const src='src/core/learning-outcome-integrity.js',head='14e9af14b2ae62d3430983409a8a5ccf8fe5aed3',prev='33752792';
const read=(rev,f=src)=>cp.execFileSync('git',['show',rev+':V6_BO/'+f],{cwd:root,encoding:'utf8',maxBuffer:10e6});
process.env.V6_TRADING_CALENDAR_FILE=root+'/config/research-calendar-2026.json';
const load=rev=>{
 const exports={},mod={exports};
 new Function('require','module','__dirname',read(rev))(require('node:module').createRequire(path.join(root,src)),mod,path.join(root,'src/core'));
 return mod.exports;
};
const before=load(prev),after=load(head);
for(const k of ['validNext','temporalNext','validSameDay','hasOutcome','nextDay','tradeDay','usableBars','usableSameDayBar'])assert.equal(before[k].toString(),after[k].toString());
function unchangedBody(rev) {
 let s=read(rev,'server.js');
 for(const [name,type] of [['pushYiEr','yier'],['pushLianbanRelay','lianban']]){
  const i=s.indexOf('function '+name+'() {'),j=s.indexOf('\n}\n',i);
  const v=s.slice(i,j);
  if(rev===head){
   const line="  // Historical dated observations retain their original display date.\n  const current = require('./src/core/learning-outcome-integrity').currentRelayRows('"+type+"',toPush,S,ds,Date.now());\n";
   assert(v.includes(line));s=s.slice(0,i)+v.replace(line,'').replace('of current)','of toPush)').replace('items: current.map','items: toPush.map')+s.slice(j);
  }
 }
 return s;
}
assert(unchangedBody(prev)===unchangedBody(head));
const report={};
for(const name of ['legacy-auction-learning-research-projection','legacy-zt-learning-private-research-projection']){
 const {rows}=JSON.parse(fs.readFileSync(proj+name+'.json'));
 const saved=JSON.stringify(rows);
 const old=before.status(rows,{}),recent=after.status(rows,{});
 const relay=recent.evidenceReview.relayBase;delete recent.evidenceReview.relayBase;
 assert.deepEqual(old,recent);
 const negative=rows.filter(s=>s.type!=='auczt' && s.originalIntegrity.validSameDay && !s.resolved.limitUp);
 for(const r of rows){
  for(const I of [before,after]){
   for(const fn of ['validSameDay','validNext'])assert.equal(I[fn](r),r.originalIntegrity[fn]);
   assert.equal(I.hasOutcome(r),r.originalIntegrity[r.type==='auczt'?'validSameDay':'validNext']);
   assert.deepEqual(before.status([r],{}).counts,after.status([r],{}).counts);
  }
 }
 for(const r of negative){
  assert.equal(r.nd.limitUp,false);assert(after.validNext(r)&&after.hasOutcome(r));assert.equal(after.status([r],{}).counts.matured,1);
 }
 assert.equal(JSON.stringify(rows),saved);
 report[name]={oldStatusMatches:true,counts:recent.counts,relay,retainedNegative:negative.length};
}
const day='2026-12-07',now=Date.parse(day+'T17:00+08:00'),close=Date.parse(day+'T15:00+08:00');
let probes=0;
for(const [type,level] of [['yier',1],['lianban',2],['lianban',3]]){
 const r={tradeDate:day,source:'em',receivedAt:close};
 const x={code:'000001',level,price:11,researchEvidence:{...r}};
 const z={code:x.code,src:'em',price:x.price,limitUpCount:level,sourceTradeDate:day,tradeDate:day,receivedAt:close,researchEvidence:{...r}};
 const s={ztDay:'20261207',[type+'AsOf']:'20261207',ztPoolFetchOk:true,ztPoolFetchedAt:close,ztPool:[z],ztPoolSourceStatus:{status:'ready',requestedTradeDate:day,sourceTradeDate:day,receivedAt:close}};
 function check(count,card=x,state=s,t=now) {
  const old=JSON.stringify([card,state]);
  assert.equal(after.currentRelayRows(type,[card],state,'20261207',t).length,count);
  assert.equal(JSON.stringify([card,state]),old);probes++;
 }
 check(1);check(0,x,s,now+86400000);check(0,x,s,close-1);
 check(0,{...x,researchEvidence:{...r,tradeDate:'2026-12-04'}});
 check(0,{...x,researchEvidence:{...r,receivedAt:close+1}});
 check(0,x,{...s,ztPoolFetchedAt:close+1});check(0,x,{...s,ztPool:[z,z]});
 check(0,x,{...s,ztPoolSourceStatus:{...s.ztPoolSourceStatus,status:'unavailable'}});
 check(0,x,{...s,ztPool:[{...z,receivedAt:undefined}]});
 check(0,x,{...s,ztPool:[{...z,sourceTradeDate:'2026-12-04'}]});
 check(0,x,{...s,ztPool:[{...z,limitUpCount:level+1}]});
 for(const at of [close-1,now+1]){
  const re={...r,receivedAt:at};
  check(0,{...x,researchEvidence:re},{...s,ztPool:[{...z,receivedAt:at,researchEvidence:re}],ztPoolFetchedAt:at,ztPoolSourceStatus:{...s.ztPoolSourceStatus,receivedAt:at}});
 }
 const re={...r,source:'tencent'},d={...z,src:'derive',researchEvidence:re,quoteSource:'tencent',quoteAt:close};
 check(1,{...x,researchEvidence:re},{...s,ztPool:[d]});
 check(0,{...x,researchEvidence:re},{...s,ztPool:[{...d,quoteAt:close-1}]});
 check(0,{...x,researchEvidence:re},{...s,ztPool:[{...d,quoteAt:null}]});
}
console.log(JSON.stringify({head,before:prev,probes,report},null,2));
