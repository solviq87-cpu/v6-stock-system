// Retrospective, exact bar closes only. Interval extrema are never stamped as tick prices.
import {readFileSync as read,writeFileSync} from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
const [v6,raw,out]=process.argv.slice(2).map(x=>path.resolve(x));
const json=f=>JSON.parse(read(f));
const sha=f=>createHash('sha256').update(read(f)).digest('hex');
const {MOD060302_SPECS}=await import(v6+'/public/nova/muse-semantics-mod060302.mjs');
const {dispatchP1bSimple}=await import(v6+'/public/nova/muse-p1b-handler-complete.mjs');
const {projectIntradayResponseChain}=createRequire(import.meta.url)(v6+'/src/core/observed-market-timing.js');
const file=out+'/order.csv';
const sheet=read(file,'utf8').trim().split('\n').map(l=>l.split(','));
const hash=sha(file);
const cols=sheet.shift();
const records=sheet.map(a=>Object.fromEntries(cols.map((c,i)=>[c,a[i]])));
const prior=json(out+'/overnight.json');
const lastVenue=Math.max(...json(out+'/cross-venue.json').receipts.map(r=>Date.parse(r.received)));
const decide=Date.now(),results=[],controls={},events=[];
const input=read(out+'/order-inputs.csv','utf8').trim().split('\n').slice(1).map(s=>s.split(','));
for (const r of records) {
 const c=r.symbol,d=r.day,label=d+'-'+c;
 const priorMatch=prior.extremes.filter(i=>i.day===d && i.symbol===c);
 assert.equal(priorMatch.length,1);
 const {upper,lower}=priorMatch[0];
 const f=raw+'/'+c+'-'+r.scale+'.json',receipt=json(f+'.receipt');
 assert.equal(sha(f),receipt.sha256);
 assert.equal(receipt.sha256,input.find(a=>a[0]===c&&a[1]===r.scale)[7]);
 const a=json(f).result.data.filter(x=>x.day.startsWith(d));
 const path=a.filter(x=>Number(x.volume)>0).map(x=>({at:Date.parse(x.day.replace(' ','T')+'+08:00'),knownAt:receipt.receivedAt,code:c,price:Number(x.close)}));
 const states=path.map(x=>x.price===upper/100?'upper':x.price===lower/100?'lower':'interior');
 const u=states.indexOf('upper'),l=states.indexOf('lower');
 const claimedType=u<0||l<0?'none':u<l?'sky-to-floor':'floor-to-sky';
 const known=Math.max(receipt.receivedAt,lastVenue);
 const p={code:c,day:d,path,limitUpPrice:upper/100,limitDownPrice:lower/100,claimedType,firstKnownAt:known,decisionAt:decide,pattern:'limit-reversal',source:'late-sina-bar-closes-and-szse-daily'};
 const run=x=>MOD060302_SPECS['18.a'].check({id:'18.a'},x);
 const a1=run(p),a2=dispatchP1bSimple('18.a',p);
 assert.equal(a1.state,'partial',a1.reason);assert.equal(a2.state,'partial');
 assert.equal(a2.canTrade,false);assert.equal(a2.canNotify,false);
 for(const key of ['firstUp','firstDown','type','firstObservedAwayAt','signalFlip','transition'])assert.equal(a1.computed[key],a2.evidence[key]);
 assert.equal(a1.computed.type,claimedType);assert.equal(a1.computed.firstUp,u);assert.equal(a1.computed.firstDown,l);
 assert.equal(a1.computed.signalFlip,null);
 const first=claimedType==='none'?-1:Math.min(u,l);
 const left=first<0?-1:states.findIndex((s,i)=>i>first&&s!==states[first]);
 assert.equal(a1.computed.firstObservedAwayAt,path[left]?.at??null);
 const expected=r.order==='upperFirst'?'sky-to-floor':'floor-to-sky';
 const pair={...p,path:structuredClone(path)};pair.path[1].knownAt=decide+1;
 for (const [name,bad] of Object.entries({lateArrival:{...p,decisionAt:known-1},wrongStock:{...p,path:path.map((x,i)=>i?x:{...x,code:'600000'})},
   futurePoint:pair,duplicateClock:{...p,path:[path[0],...path]},wrongType:{...p,claimedType:claimedType==='none'?expected:'none'},
   unknownProviderConflict:{...p,path:path.map((x,i)=>i?x:{...x,sourceConflict:true})}})) {
  assert.equal(run(bad).state,'rejected');assert.equal(dispatchP1bSimple('18.a',bad).state,'rejected');
  controls[name]=(controls[name]??0)+1;
 }
 results.push({day:d,symbol:c,scale:Number(r.scale),observedCloses:states.length,
     intervalExtrema:expected,closePoints:claimedType,match:claimedType===expected,
     departureObserved:left!==-1,signals:a1.computed.signalFlip});
 events.push({eventId:label,stateSequence:states});
}
// Only bar-close state strings are supplied. Missing event clocks must remain unknown.
const chain=projectIntradayResponseChain(events,{asOf:decide});
assert.equal(chain.status,'descriptive-unverified');assert.equal(chain.canTrade,false);assert.equal(chain.canNotify,false);
assert.ok(chain.events.every(e=>e.status==='partial-chain-unknown-segments'));
assert.ok(Object.values(chain.segmentSummary).every(x=>x.count===0 && x.medianMs===null && x.maxMs===null));
assert.equal(chain.stateChanges.totalChanges,events.reduce((n,e)=>n+e.stateSequence.filter((s,i,a)=>i>0&&s!==a[i-1]).length,0));
const o={head:execFileSync('git',['-C',v6,'rev-parse','HEAD'],{encoding:'utf8'}).trim(),node:process.version,asOf:new Date(decide).toISOString(),
 scope:'Late receipt only. 18.a semantics and P1-B get the actual bar closes only. Price changes are not original Radar invalidations. No latency or trading evidence.',
 input:hash,modules:Object.fromEntries(['public/nova/muse-semantics-mod060302.mjs','public/nova/muse-p1b-handler-complete.mjs','public/nova/radar-card-check.mjs','src/core/observed-market-timing.js'].map(f=>[f,sha(v6+'/'+f)])),
 series:results.length,matching:results.filter(r=>r.match).length,notObservedAtCloses:results.filter(r=>r.closePoints==='none').length,
 oppositeAtCloses:results.filter(r=>!r.match&&r.closePoints!=='none').length,controls,
 priceStateTransitions:chain.stateChanges,segmentSummary:chain.segmentSummary,signalFlipsVerified:0,results};
writeFileSync(out+'/order-runtime.json',JSON.stringify(o,null,1)+'\n');
console.log(o.series,o.matching,o.notObservedAtCloses,o.oppositeAtCloses,o.priceStateTransitions);
