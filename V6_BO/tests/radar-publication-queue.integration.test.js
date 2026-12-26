'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const calendar=require('../src/core/a-share-calendar'),coverage=require('../src/core/radar-publication-coverage'),rules=require('../src/core/radar-rule-execution');
// Exercise the exact existing server queue function, not a second implementation.
// Provider, clock, journal transport and immediate scheduling use substitutes.
const server=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8');
const start=server.indexOf('let _radarEvaluatedQuotes=new Map()'),end=server.indexOf('function observeOpportunityRadar(',start);
if(start<0||end<0)throw Error('original radar queue source missing');
const day='2026-12-04',at=Date.parse(day+'T10:00:00+08:00'),codes=['600001','600002','600003'],h=c=>c.repeat(64);
function setup(onEvent=()=>{}){
 let now=at,open=true,fail=false,roster=true,work=null,observeCalls=0;
 const tasks=[];
 const radar={setWork(w){work={...w,asOf:now}},observe(){observeCalls++;if(fail)throw Error('injected original observe failure');return false;}};
 const modules={
  './src/core/a-share-calendar':calendar,'./src/core/radar-publication-coverage':coverage,
  './src/core/radar-rule-execution':rules,'./src/core/stock-measurements':require('../src/core/stock-measurements'),
  './src/core/quote-observation-view':{quoteUseEligibility:q=>({canNotify:q.allow!==false}),baseQuoteEligibility:q=>({screeningEligible:q.allow!==false})},
  './src/strategy/opportunity-observations':{createOpportunityEvaluator:()=>({prepare:q=>({key:JSON.stringify([q.quoteAt,q.price]),run:()=>[]})})}
 };
 const names=['require','Date','setImmediate','isReplica','isContinuousTrading','SCAN_YIELD_EVERY','opportunityRadar','exchangeRoster','sseSend','S','console','reviewRecommendationNews'];
 const make=new Function(...names,server.slice(start,end)+'\nreturn {observePublicRadarQuotes};');
 const api=make(p=>{if(!Object.hasOwn(modules,p))throw Error('unexpected '+p);return modules[p]}, {now:()=>now},
  cb=>{tasks.push(cb)},()=>false,()=>open,1,()=>radar,{forDay:()=>roster?{day,receivedAt:at-1000,sha256:h('a'),codes:new Set(codes)}:null},
  onEvent,{klines:new Map(),fundDays:new Map(),candidatePool:[]},{warn(){}},()=>({status:'unknown'}));
 const q=(code,patch={})=>({code,quoteAt:now,price:10,...patch});
 const publication=(rows,version='b')=>api.observePublicRadarQuotes(rows,'all-market-publication',{receivedAt:now,snapshotVersion:h(version)});
 const monitor=rows=>api.observePublicRadarQuotes(rows,'original-monitor');
 const view=()=>coverage.projectPublicationCoverage(work?.publicationCoverage,{day,now});
 const startWork=()=>tasks.shift()();
 async function finish(p){while(tasks.length){tasks.shift()();await Promise.resolve();}await p;}
 return {q,publication,monitor,view,startWork,finish,advance:()=>now++,setOpen:v=>open=v,setFail:v=>fail=v,setRoster:v=>roster=v,calls:()=>observeCalls,work:()=>work};
}
test('actual original queue counts its own group only, not monitor replacement',async()=>{
 const x=setup();x.publication([x.q(codes[0]),x.q(codes[1])]);a.equal(x.view().counts.pending,2);
 const running=x.startWork();a.equal(x.view().evaluatedListed,1);a.equal(x.view().counts.pending,1);
 x.advance();x.monitor([x.q(codes[1])]);a.equal(x.view().counts.superseded,1);
 await x.finish(running);const r=x.view();a.equal(r.evaluatedListed,1);a.equal(r.counts.superseded,1);a.equal(r.missingListed,1);a.equal(r.evaluatedPct,33.33);a.equal(x.calls(),2);
});
test('later original publication owns a new denominator and actual cache reuse separately',async()=>{
 const x=setup(),first=x.q(codes[0]),second=x.q(codes[1]);x.publication([first,second]);const running=x.startWork();
 x.advance();x.publication([first,x.q(codes[1]),x.q(codes[2])],'c');a.equal(x.view().snapshotVersion,h('c'));a.equal(x.view().counts.pending,3);a.equal(x.view().evaluatedListed,0);
 await x.finish(running);const r=x.view();a.equal(r.counts.reused,1);a.equal(r.evaluatedListed,2);a.equal(r.evaluationAccountedPct,100);a.equal(r.allRulesCertified,false);
});
test('quote gate, duplicate and failure do not count as evaluator executions',async()=>{
 const x=setup();x.publication([x.q(codes[0]),x.q(codes[0]),x.q(codes[1],{allow:false}),x.q(codes[2])]);const running=x.startWork();
 await x.finish(running);const r=x.view();a.equal(r.counts.duplicate,1);a.equal(r.counts['quote-blocked'],1);a.equal(r.evaluatedListed,1);a.equal(r.processedListed,3);a.equal(r.evaluatedPct,33.33);
 const failed=setup();failed.publication([failed.q(codes[0]),failed.q(codes[1])]);failed.setFail(true);await failed.finish(failed.startWork());
 a.equal(failed.view().counts.abandoned,2);a.equal(failed.view().evaluatedListed,0);a.equal(failed.work().failed,'observation-failed');
});
test('session close abandons queued original members and a new publication with no roster clears old coverage',async()=>{
 const x=setup();x.publication([x.q(codes[0]),x.q(codes[1])]);const running=x.startWork();x.setOpen(false);await x.finish(running);
 a.equal(x.view().counts.abandoned,1);a.equal(x.view().evaluatedListed,1);a.equal(x.view().counts.pending,0);
 x.setOpen(true);x.advance();x.setRoster(false);x.publication([x.q(codes[0])],'c');a.equal(x.view(),null);await x.finish(x.startWork());a.equal(x.view(),null);
});
test('older original group not admitted to pending queue remains superseded, never borrowed from newer monitor data',async()=>{
 const x=setup();x.advance();x.monitor([x.q(codes[0])]);
 x.publication([x.q(codes[0],{quoteAt:at-1}),x.q(codes[1])]);
 a.equal(x.view().counts.superseded,1);await x.finish(x.startWork());a.equal(x.view().counts.superseded,1);a.equal(x.view().evaluatedListed,1);
});
test('public batch changes are visible on admission and interruption, without per-row broadcasts',async()=>{
 const messages=[],x=setup((kind,data)=>messages.push([kind,data]));
 x.publication(codes.map(c=>x.q(c)));
 a.equal(messages.length,1);
 const running=x.startWork();a.equal(messages.length,1);
 x.setOpen(false);await x.finish(running);
 a.equal(x.view().counts.abandoned,2);
 a.deepEqual(messages,Array(2).fill(['signal',{opportunityRadarChanged:true}]));
});
test('broken progress transport does not interrupt the original queue',async()=>{
 const x=setup(()=>{throw Error('offline');});
 x.publication(codes.map(c=>x.q(c)));await x.finish(x.startWork());
 a.equal(x.view().evaluatedListed,3);a.equal(x.view().counts.abandoned,0);
});
