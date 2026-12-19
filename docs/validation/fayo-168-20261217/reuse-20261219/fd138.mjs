// node fd138.mjs <backend checkout> <frontend checkout> [--baseline]
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const [base, front]=process.argv.slice(2,4).map(p=>resolve(p,'V6_BO'));
const baseline=process.argv.includes('--baseline');
const f=createRequire(base+'/server.js');
const {sinaIndices}=f('./src/core/session-index-feed.js');
const {dashboardView}=f('./src/core/dashboard-view.js');
const {latestIndexObservations}=f('./src/core/closing-card-snapshot.js');
const {dispatchIntegrated}=await import(front+'/public/nova/muse-integration-hub.mjs');
const {feedP2A52FromProducers}=await import(front+'/public/nova/muse-p2a-producer-feed.mjs');
const {adaptWire08}=await import(front+'/public/nova/muse-batch72-wire08.mjs');
const {parseSinaQuote}=await import(front+'/public/nova/muse-closure-batch4.mjs');
const archive=readFileSync(front+'/test/muse-real-fix-d.test.mjs','utf8');
const raw=archive.match(/var hq_str_(?:sh000001|sz399001|sz399006)="[^"]*";/g).join('\n');
const bytes=execFileSync('iconv',['-f','utf8','-t','gb18030'],{input:raw});
const ctx={tradeDay:'2026-12-18',now:Date.parse('2026-12-19T12:00:00+08:00'),roster:['600000']};
const project=(now,count=3,stocksAt)=>dashboardView({
  stocksAt,idxRt:{at:now-500,items:sinaIndices(bytes,now-500).slice(0,count)}
},null,now);
const history=project(ctx.now), projected=history.indices;
assert.deepEqual(projected.map(r=>r.code),['1.000001','0.399001','0.399006']);
assert.deepEqual(projected.map(r=>r.price),[3619.74,10722.548,2338.389]);
const q=parseSinaQuote(raw,ctx.tradeDay);
const mapped=Object.entries(q).map(([key,r])=>({key,code:r.code,name:r.name,price:r.price,prevClose:r.prevClose,date:r.date,tradeDay:r.date,at:Date.parse(r.date+'T'+r.time+'+08:00'),priceType:'close'}));
function check(label,input,opts=ctx){
 const dashboard=Array.isArray(input)?{indices:input,rows:[]}:input;
 const d=dispatchIntegrated('FD138',{'/api/state':{dashboard,tradeDay:opts.tradeDay}},opts);
 const w=adaptWire08(dashboard,opts).find(v=>v.id==='FD138');
 console.log(label,{hub:d.state,wire:w.state,errors:w.issues.slice(0,4)});
 return [d.state,w.state];
}
assert.deepEqual(check('historical projection',history),['rejected',baseline?'invalid':'stale']);
// Controlled receipt & review clocks to verify the boundary, never live evidence.
const now=projected[0].quoteAt+15000;
const first=project(now,1);
assert.deepEqual(check('clock at 15s',first,{...ctx,now}),baseline?['blocked','invalid']:['consumed','ok']);
const feed=feedP2A52FromProducers({quote:first},{...ctx,now});
const replay=feed.rows.find(row=>row.id==='FD138');
const indexTime=feed.payloadByRoute['/api/state'].dashboard.indexObservedAt;
console.log('producer replay',{supplied:replay.supplied,deep:replay.deepState,indexTime});
assert.equal(indexTime,baseline?undefined:first.indexObservedAt);
assert.equal(replay.convertibleCandidate,!baseline);
assert.equal(feed.countsAsReal,false);
assert.equal(feed.responseVerified,false);
assert.deepEqual(check('clock at 15s + 1ms',first,{...ctx,now:now+1}),baseline?['blocked','invalid']:['stale','stale']);
const indices=latestIndexObservations([],first.indices,now);
assert.equal(indices.length,1);
const overlay={...first,indices,indexObservedAt:Math.max(...indices.map(r=>r.receivedAt))};
assert.deepEqual(check('session overlay',overlay,{...ctx,now}),baseline?['blocked','invalid']:['consumed','ok']);
assert.deepEqual(check('older stock scan',project(now,1,now-86400000),{...ctx,now}),
  baseline?['blocked','invalid']:['consumed','ok']);
for(const indexObservedAt of [now+1,first.indices[0].receivedAt-1,null]){
 const status=check('batch clock '+indexObservedAt,{...first,indexObservedAt},{...ctx,now});
 assert.notEqual(status[0],'consumed');
 assert.notEqual(status[1],'ok');
}
for(const source of ['mock',first.source+' demo']){
 assert.notEqual(check(source,{...first,source},{...ctx,now})[0],'consumed');
}
assert.deepEqual(check('archive contract',mapped),['consumed','ok']);
assert.deepEqual(check('empty',[]),['missing','missing']);
for(const fields of [{quoteSource:'sina-index',quoteAt:ctx.now+86400000},{code:'600000'},{at:ctx.now+86400000},{sourceConflict:true},{quoteStatus:'invalid'}]){
 const states=check(Object.keys(fields).join('/'),[{...mapped[0],...fields},...mapped.slice(1)]);
 assert.deepEqual(states,baseline?['consumed','ok']:['invalid','invalid']);
}
