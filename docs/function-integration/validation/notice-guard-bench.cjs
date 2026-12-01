const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const m=require(path.resolve('V6_BO/src/server/repair-pattern-delivery.js'));
const now=Date.parse('2026-11-17T10:00:00+08:00'),root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-receipt-time-'));
const journal=m.createRepairNoticeJournal({root:path.join(root,'notices'),clock:()=>now,isPrimary:()=>true});
const eventId='repair-event-'+'a'.repeat(28),signalId='repair-'+'b'.repeat(28);
const e={eventId,signalId,previousSignalId:null,code:'600000',kind:'confirmed',at:now,signal:{signalId,code:'600000',strategyVersion:'private-timing',evidenceFingerprint:'c'.repeat(64),evaluatedAt:now,state:'repair_confirmed',lifecycle:'active',validUntil:now+86400000}};
try{
 const reservation=journal.reserve(e);assert.equal(reservation.reserved,true);assert.equal(journal.recordReceipt(reservation,{status:'unknown'}).recorded,true);
 const samples=[];
 for(let i=0;i<83;i++){const t=process.hrtime.bigint();assert.equal(journal.read(eventId).revision,2);
  if(i>=3)samples.push(Number(process.hrtime.bigint()-t)/1e6);}
 const sorted=[...samples].sort((a,b)=>a-b);
 console.log(JSON.stringify({at:new Date().toISOString(),node:process.version,count:samples.length,warmups:3,unit:'ms',
  median:sorted[39],p95:sorted[75],maximum:sorted.at(-1),samples}));
}finally{fs.rmSync(root,{recursive:true,force:true});}
