// 30.d - separate historical study on fixed official series, no date backfill.
'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const file=path.resolve(process.argv[2],'V6_BO/src/core/observed-market-regime.js');
const {projectRecoveryOrder}=require(file);
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const read=name=>fs.readFileSync(path.join(__dirname,name),'utf8');
const main=JSON.parse(read('sector-series.json'));
assert.equal(sha(read('sector-contract.json')),main.planHash);
function rows(name){
 const [keys,...lines]=read(name).trimEnd().split(/\r?\n/).map(l=>l.split(','));
 return lines.map(parts=>{assert.equal(parts.length,keys.length);return Object.fromEntries(parts.map((v,i)=>[keys[i],v]))});
}
const books={idx:rows('sector-indices.csv'),market:rows('sector-market.csv')};
const fields={amountCny:'CNY',turnoverYi:'CNY-100000000',close:'index-points',changePct:'percent'};
const cases={},ranking={},summary={};
let nativeCases=0,refused=0,missingRejected=0;
for(const [name,expected] of Object.entries(main.expected)){
 const [period,id,key]=name.split('|'),ix=key!=='amountCny';
 const tradeDates=period==='original'?main.originalDays:main.extendedDays;
 const sequence=(ix?books.idx:books.market).filter(r=>tradeDates.includes(r.day)&&(ix?r.code:r.tag)===id);
 assert.deepEqual(sequence.map(r=>r.day),tradeDates);
 const scope=ix?main.indicators[id]:main.venueIndustryNames[id];
 const rows=sequence.filter(r=>key!=='changePct'||r.day>='2026-12-04').map(r=>{
  assert.equal(scope,ix?r.name:r.industry);
  const row={date:r.day,value:Number(key==='changePct'?r.changePct:r[key+'MinusFirst']),knownAt:new Date(Date.parse(r.receivedUTC)+28800000).toISOString().slice(0,10),
   source:ix?'SZSE-published-index':'SZSE-industry-statistics',scope:id+' '+scope,unit:fields[key],version:main.planHash,receiptHash:main.hashes[r.source]};
  assert(row.receiptHash&&Number.isFinite(row.value));
  return row;
 });
 const asOf=rows.map(r=>r.knownAt).sort().at(-1);
 const base=0;
 if(key!=='changePct')assert.equal(rows[0].value,0);
 const troughDate=key==='changePct'?'2026-12-04':rows.find(r=>r.value<base)?.date||null;
 const run=(rs,cutoff=asOf)=>projectRecoveryOrder({tradeDates,troughDate,asOf:cutoff,dimensions:{sector:rs},thresholds:{sector:{direction:'at-or-above',value:base}}});
 let result={status:'no-dip',recoveredDate:null,confirmedBy:null};
 if(troughDate!==null){
  nativeCases++;
  const out=run(rows);
  assert.equal(out.canTrade,false);
  if(troughDate===tradeDates.at(-1)){
   assert.equal(out.reason,'no-session-after-trough');
   result.status=out.reason;
  }else{
   const dim=out.dimensions.sector;
   assert(dim.seriesFingerprint);
   const confirmedBy=dim.recoveredDate?tradeDates[tradeDates.indexOf(dim.recoveredDate)+1]:null;
   result={status:dim.status,recoveredDate:dim.recoveredDate,confirmedBy,fingerprint:dim.seriesFingerprint};
   const already=run(rows,tradeDates.at(-1));
   assert.equal(already.dimensions.sector.status,'unknown');refused++;
   const gap=run(rows.filter(r=>r.date!==troughDate));
   assert.equal(gap.dimensions.sector.reason,'dimension-session-gap-no-interpolation');missingRejected++;
  }
 }
 assert.deepEqual([troughDate,result.status,result.recoveredDate,result.confirmedBy],expected,name);
 const group=period+'|'+key;
 const tally=summary[group]??={};
 tally[result.status]=(tally[result.status]||0)+1;
 const blocks=ranking[group]??={};
 const tag=result.recoveredDate?result.recoveredDate+' confirmed '+result.confirmedBy:result.status;
 (blocks[tag]??=[]).push(id+' '+scope);
 cases[name]={id,scope,base,troughDate,...result,asOf};
}
const latest=ranking['original|close'];
assert.equal(Object.keys(cases).length,103);
console.log(JSON.stringify({sourceSHA256:sha(fs.readFileSync(file)),planSHA256:main.planHash,nativeCases,noDipNoCall:103-nativeCases,refusedBackdated:refused,missingRejected,summary,ranking,cases,
 scope:'No claim about the sparse nine historical themes. Observation date is the actual receipt day. A no-dip case is not a recovery and does not enter the native function. This independent sector-order study creates no trading permission.'},null,2));
