'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {parseCandidate}=require('../src/core/hithink-candidate');
const ui=import('data:text/javascript;base64,'+fs.readFileSync(require.resolve('../public/nova/market-evidence.js')).toString('base64'));
const at=Date.parse('2026-12-28T10:20:00+08:00');
function testReceipt(scope='prices'){
 const auction=scope==='auction',received=auction?at-50*60000:at;
 const data={timestamp:received-400,auction_phase:'closed',data_status:'final',
  item:[{thscode:'600123.SH',ticker:'600123',last_price:33.2,volume:8701,auction_price:33.07,auction_volume:7}]};
 const result=parseCandidate(data,{scope,stage:auction?'final':null,codes:['600123'],at:received});
 return {attemptedAt:received-100,http:200,code:0,...result};
}
function envelope(prices=testReceipt()){
 return {enabled:true,provider:'hithink-finance',researchOnly:true,verifiedLive:false,canTrade:false,canNotify:false,canTrain:false,
  halted:false,observations:{prices,auction:testReceipt('auction')}};
}
test('C12 renders existing snapshots as observation text, never as timestamped live positions',async()=>{
 const {candidateObservationNotes}=await ui;
 const notes=candidateObservationNotes(envelope(),at+900000);
 assert.ok(notes.every(n=>typeof n==='string'));
 assert.match(notes.join(' '),/600123.*33\.2 元.*8701 股/);
 assert.match(notes.join(' '),/批次最新.*10:19:59.*接收.*10:20:00/);
 assert.match(notes.join(' '),/组装.*09:29:59.*接收.*09:30:00/);
 assert.match(notes.join(' '),/33\.07 元.*量 7（单位待核）/);
 assert.doesNotMatch(notes.join(' '),/7 股|实时有效/);
 assert.deepEqual(candidateObservationNotes(undefined,at),[]);
});
test('C12 rejects future, ambiguous, privileged or incomplete observations without echoing payloads',async()=>{
 const {candidateObservationNotes}=await ui;
 for(const corrupt of [x=>x.canTrade=true,x=>x.canNotify=true,x=>x.verifiedLive=true,x=>x.canTrain=true,
  x=>x.enabled=false,x=>x.provider='private',x=>x.researchOnly=false,x=>x.halted=true]){
  const x=envelope();corrupt(x);
  assert.doesNotMatch(candidateObservationNotes(x,at).join(' '),/600123|private/);
 }
 for(const corrupt of [s=>s.code=1,s=>s.http=401,s=>s.status='private',s=>s.sourceAt=at,s=>s.receivedAt=at+1,
  s=>s.batchAt=at+1,s=>s.rows.push(s.rows[0]),s=>s.rows[0].code='private',s=>s.rows[0].priceCNY=NaN,
  s=>s.rows[0].rawVolume=-1,s=>s.rows[0].volumeUnit='lots',s=>s.rows[0].eligible15s=true,s=>s.ageMs=1,
  s=>s.batchMeaning='exchange-time',s=>s.eligible15s=true,s=>s.rows[0].sourceAt=at,s=>s.batchAt-=86400000]){
  const s=testReceipt();corrupt(s);
  assert.doesNotMatch(candidateObservationNotes(envelope(s),at).join(' '),/33\.2|8701|private/);
 }
 const x=envelope();x.observations.auction.phase='live';
 assert.doesNotMatch(candidateObservationNotes(x,at).join(' '),/33\.07/);
});
test('the optional source explicitly distinguishes missing credentials, free allowance and enforced stop',async()=>{
 const {candidateObservationNotes}=await ui;
 for(const [status,expected] of [['credential-unavailable',/凭据/],['no-free-reservation',/免费额度/],['provider-stopped',/停用/]]){
  const x=envelope({status,error:'private'});delete x.observations.auction;
  const note=candidateObservationNotes(x,at).join(' ');
  assert.match(note,expected);assert.doesNotMatch(note,/private|600123/);
 }
});
