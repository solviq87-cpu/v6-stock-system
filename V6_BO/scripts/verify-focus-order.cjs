'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const root='../src/core/';
const {createFastStockMoves}=require(root+'fast-stock-moves');
const {quoteUseEligibility}=require(root+'quote-observation-view');
const sha=b=>require('node:crypto').createHash('sha256').update(b).digest('hex');
// The two local JSONL files cover public seats and admission decisions
// recorded just before publishFastStockMoves, with no external calls.
const [focus,dispatch]=process.argv.slice(2);
const read=name=>fs.readFileSync(name==='focus'?focus:dispatch);
const load=name=>read(name).toString().trim().split('\n').map(s=>JSON.parse(s));
const ticks=load('focus'),reviews=load('dispatch');
assert.ok(ticks.length&&reviews.length);
const stats={requested:0,returned:0,verified:0,eligible:0,repeats:0,older:0,advances:0,noDispatch:0};
const byCode=new Map(),rounds=[];
for(const [index,t] of ticks.entries()){
 let usable=0;
 stats.requested+=t.packets.length;
 for(const pkt of t.packets){
  if(!pkt.raw)continue;
  stats.returned++;
  const r=pkt.raw;
  assert.equal(r.code,pkt.code);
  if(!(pkt.dispatchAt>=t.startedAt&&pkt.dispatchAt<=r.receivedAt&&r.receivedAt<=t.now)){
    stats.noDispatch++;continue;
  }
  stats.verified++;
  const v=quoteUseEligibility(r,t.now);
  if(!v.canNotify)continue;
  assert(t.now-r.quoteAt<=15000);
  stats.eligible++;usable++;
  if(!byCode.has(r.code))byCode.set(r.code,[]);
  const history=byCode.get(r.code);
  const last=history.at(-1);
  if(last&&last.index===index-1&&last.q.quoteSource===r.quoteSource){
   if(r.quoteAt>last.q.quoteAt)stats.advances++;
   else if(r.quoteAt===last.q.quoteAt)stats.repeats++;
   else stats.older++;
  }
  history.push({index,q:r,at:t.now,dispatchAt:pkt.dispatchAt,startedAt:t.startedAt});
 }
 rounds.push([t.startedAt,t.now,t.packets.length,t.probes,t.continued,usable]);
}
// Deliver only the first two real receipts out of order. Never change a
// price, time, permission or provider, or treat the replay as a live run.
const control={tested:0,invalid:0,afterGap:0,resumed:0};
let example=null;
for(const [code,observations] of byCode){
 for(let i=0;i+3<observations.length;i++){
  const four=observations.slice(i,i+4);
  const [a,b,c,d]=four;
  if(!four.every((x,j)=>!j||x.q.quoteAt>four[j-1].q.quoteAt&&x.q.quoteSource===a.q.quoteSource))continue;
  if(d.q.quoteAt-c.q.quoteAt<5000||d.q.quoteAt-c.q.quoteAt>60000||b.at-a.q.quoteAt>15000||!quoteUseEligibility(a.q,b.at).canNotify)continue;
  const observe=createFastStockMoves();
  const run=(x,at=x.at)=>observe([code],[x.q],at);
  assert.equal(run(b).observed,1);
  const old=run(a,b.at);
  const after=run(c),again=run(d);
  assert.equal(old.observed,0);assert.equal(old.cadence.invalid,1);
  assert.equal(after.comparable,0);assert.equal(after.count,0);
  assert.equal(again.comparable,1);
  control.tested++;control.invalid+=old.cadence.invalid;control.afterGap+=after.comparable;control.resumed+=again.comparable;
  if(!example||a.q.price<b.q.price)example={code,source:a.q.quoteSource,received:four.map(x=>[x.startedAt,x.dispatchAt,x.q.quoteAt,x.q.receivedAt,x.at,x.q.price]),replayOrder:[1,0,2,3]};
  break;
 }
}
const nomination=reviews.map(r=>{
 const m=r.confirmation;
 assert.equal(m.nominated,r.packets.length);
 assert.equal(m.admitted,r.packets.filter(p=>p.admitted).length);
 assert.equal(m.withdrawn,r.packets.filter(p=>p.withdrawn).length);
 assert.equal(m.nominated,m.withdrawn+m.pending+m.admitted);
 const fresh=r.packets.filter(p=>p.dispatchAt>=r.startedAt&&p.dispatchAt<=p.receivedAt&&p.receivedAt<=r.now&&p.quoteAt>p.baseAt&&r.now-p.quoteAt<=15000);
 assert(r.packets.filter(p=>p.admitted).every(p=>fresh.includes(p)));
 return {version:r.version,publishedAt:r.publishedAt,startedAt:r.startedAt,...m,laterFresh:fresh.length,missingSpeed:fresh.filter(p=>p.speed==null).length};
});
assert.ok(control.tested>0);
console.log(JSON.stringify({stats,control,example,nomination,rounds,hashes:{ticks:sha(read('focus')),reviews:sha(read('dispatch'))}},null,2));
