'use strict';
// C03 / POOL21 / FD214–220. Node 22, run in V6_BO. Only local fixture
// inputs are exercised, including the two closed-session learning readers.
const path=require('node:path');
const {fixture,now,day,receivedAt,priorAt,compact}=require(path.resolve('tests/helpers/fayo-1151-preseal-fixture'));
const {currentClosedLimitPool,currentRelayRows}=require(path.resolve('src/core/learning-outcome-integrity'));
const targets=['row','receipt','researchEvidence','factEvidence','poolEvidence'];
const faults=[{quality:{revoked:true}},{sourceReceipt:{quality:{firstKnownAt:receivedAt+1}}},
 {feed:{quality:{sourceConflict:true}}},{asOf:receivedAt+1},{feed:{expiresAt:receivedAt-1}},
 {batchId:4},{sourceReceipt:{tradeDate:'2026-11-13'}},{currentSourceConfirmed:false}];
const result={controlled:true,naturalMarket:false,validControls:0,denied:0,
 incorrect:{preseal:0,closed:0,relay:0,event:0,card:0}};
const closed=f=>currentClosedLimitPool(f.S,day,now);
const relays=f=>currentRelayRows('yier',[f.card],f.S,compact,now).length;
for(const change of [()=>{},f=>f.row.feed={knownAt:receivedAt},f=>f.receipt.sourceReceipt={quality:{batchId:3}},
 f=>f.event.quality={expiresAt:priorAt},f=>f.row.factEvidence.quality={firstKnownAt:receivedAt}]){
 const f=fixture(3);change(f);const data=f.read();
 if(data.sealedN===3&&data.preN===1&&data.preRate===33.3&&closed(f)&&relays(f)===1)result.validControls++;
}
for(const target of targets)for(const fault of faults){
 const f=fixture(3);Object.assign(f[target]||f.row[target],fault);
 result.denied++;
 if(f.read().preN!=null)result.incorrect.preseal++;
 if(closed(f))result.incorrect.closed++;
 if(relays(f))result.incorrect.relay++;
}
for(const edit of [
 f=>f.S.ztPool.push({...f.row}),f=>f.row.symbol='600002',f=>f.row.factEvidence.source='other',
 f=>f.row.researchEvidence.receivedAt--,f=>f.row.factEvidence.observedAt--,
 f=>f.receipt.requestedTradeDate='2026-11-13',f=>f.row.poolEvidence.requestedDay='20261113'
]){
 const f=fixture(3);edit(f);result.denied++;
 if(f.read().preN!=null)result.incorrect.preseal++;
 if(closed(f))result.incorrect.closed++;
 if(relays(f))result.incorrect.relay++;
}
for(const edit of [{sourceReceipt:{revoked:true}},{firstKnownAt:priorAt+1},{feed:{quality:{withdrawn:true}}},
 {feed:{availableAt:priorAt+1}},{validUntil:priorAt-1},{sourceReceipt:{symbol:'600002'}}]){
 const f=fixture();Object.assign(f.event,edit);result.denied++;
 if(f.read().preN!==0)result.incorrect.event++;
}
for(const edit of [{quality:{revoked:true}},{sourceReceipt:{quality:{sourceConflict:true}}},
 {feed:{quality:{knownAt:now+1}}},{symbol:'600002'},{tradeDate:'2026-11-13'}]){
 const f=fixture();Object.assign(f.card,edit);result.denied++;
 if(relays(f))result.incorrect.card++;
}
console.log(JSON.stringify(result));
if(result.validControls!==5||Object.values(result.incorrect).some(Boolean))process.exitCode=1;
