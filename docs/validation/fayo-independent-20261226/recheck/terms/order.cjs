const path=require('path'),fs=require('fs'),crypto=require('crypto'),assert=require('assert/strict');
const root=path.resolve(process.argv[2]),core=path.join(root,'V6_BO/src/core'),hashes={};
function read(name){const b=fs.readFileSync(path.join(root,name));hashes[name]=crypto.createHash('sha256').update(b).digest('hex');return b;}
const get=name=>JSON.parse(read('docs/validation/fayo-1149-'+name+'.json'));
const q=get('quick-declaration'),d=get('focus-comparison');
const before=q.rows[0].observation,when=Date.parse(d.checkedAt);
assert.deepEqual(q.rows[1].observation,before);
const after=d.sources.filter(o=>o.status==='eligible-for-comparison').map(o=>({code:d.code,quoteSource:o.provider,quoteAt:o.quoteAt,price:o.observedPrice,receivedAt:o.receivedAt,priceBasis:'unadjusted'}));
const [tx,sina]=after;
const {createMarketBatchEvidence}=require(core+'/market-batch-evidence.js'), {baseQuoteEligibility}=require(core+'/quote-observation-view.js');
const roster={day:d.checkedAt.slice(0,10),codes:new Set([d.code]),receivedAt:before.receivedAt,sha256:crypto.createHash('sha256').update(d.code).digest('hex')};
const version=crypto.createHash('sha256').update(JSON.stringify([before,sina])).digest('hex');
const calendar=JSON.parse(read('V6_BO/config/research-calendar-2026.json')).sessions;
const ref=get('declared-position-pm').views[0].original;
const next={code:ref.symbol,quoteSource:ref.quoteSource,price:ref.price,quoteAt:ref.quoteAt,receivedAt:ref.receivedAt};
for(const file of ['market-batch-evidence.js','quote-observation-view.js','market-snapshot-quote-time.js','stock-measurements.js'])read('V6_BO/src/core/'+file);
const utc=t=>new Date(t).toISOString();
const sessionAt=ms=>{const day=utc(ms+28800000).slice(0,10);return {day:day.replaceAll('-',''),openDay:calendar.find(s=>s.date===day).open};};
assert.equal(before.code,d.code);assert.equal(next.code,d.code);
assert.equal(sina.quoteSource,'sina');assert.equal(tx.quoteSource,'tencent');assert.equal(before.quoteSource,'tencent');
assert.equal(sina.quoteAt-before.quoteAt,426000);assert(sina.price!==before.price);
assert.equal(sina.quoteAt,tx.quoteAt);assert.equal(sina.price,tx.price);
const summarize=row=>({provider:row.quoteSource,quoteAt:utc(row.quoteAt),receivedAt:utc(row.receivedAt),ageMs:when-row.quoteAt});
const name=x=>x===before?'earlierTencent':x===sina?'laterSina':x===tx?'laterTencent':'nextDayTencent';
async function test(seq,last,cutoff=when){
 let clock=before.receivedAt;
 const st=createMarketBatchEvidence({clock:()=>clock,active:()=>true,candidates:()=>[],prior:()=>null,readFunds:()=>null,readHistory:()=>new Map(),sessionAt});
 for(const item of seq){
  clock=Math.min(cutoff,Math.max(clock,item.receivedAt));
  await st.onBatch([item],{provider:item.quoteSource,requested:1});await st.finish();
 }
 clock=cutoff;
 const {prepared,result:r}=st.commit([last],version,clock,roster);
 const individual=baseQuoteEligibility(last,clock);
 assert.equal(r.errors,0);assert.equal(r.fullMarketCertified,false);assert.equal(r.canNotify,false);
 return {order:seq.map(name),submitted:name(last),cutoff:utc(cutoff),individualEligible:individual.eligible,reason:individual.missingReason,
   conflicts:r.rosterQuality.conflict,baseEligible:r.base10m.eligible,prepared:prepared.size,assessment:r.assessedInBatches,instantTiming:r.withinWindowAtPublication};
}
(async()=>{
 const controls=[await test([before],before),await test([sina],sina)];
 assert(controls.every(t=>t.individualEligible&&t.baseEligible===1&&t.conflicts===0&&t.assessment===1));
 assert.equal(controls[0].instantTiming,0);assert.equal(controls[1].instantTiming,1);
 const orders=[];
 for(const other of [sina,tx])for(const seq of [[before,other],[other,before]]){
  const older=await test(seq,before),newer=await test(seq,other);
  assert(older.individualEligible&&older.conflicts===1&&older.baseEligible===0&&older.assessment===0);
  assert(newer.individualEligible&&newer.conflicts===0&&newer.baseEligible===1&&newer.assessment===1);
  orders.push({older,newer});
 }
 const late=[];
 for(const [item,at] of [[sina,sina.receivedAt-1],[next,when]]){
  const seq=[before,item];
  const rejected=await test(seq,item,at),previous=await test(seq,before,at);
  assert.equal(rejected.reason,'invalid-original-clock');
  assert.equal(rejected.baseEligible,0);assert.equal(rejected.assessment,0);
  assert.equal(previous.baseEligible,1);assert.equal(previous.conflicts,0);
  late.push({rejected,previous});
 }
 const cross=baseQuoteEligibility(sina,next.receivedAt);
 assert.equal(cross.missingReason,'different-trade-date');
 const proposal='A newer admissible observation supersedes an older one in the same morning batch, even if delivered out of order. A later receipt, a future trading day and a prior-day carry cannot replace an already admissible observation at an earlier cutoff.';
 const scope='Original 600519 timestamps, prices and provider labels. Offline one-code batch with controlled order and cutoff. Tencent and Sina are original sources, with unadjusted basis set per public price contract. Duplicate screen readings deduplicated. Batch thresholds are observations only. No live Eastmoney failback, continuous trading approval, or strategy result.';
 console.log(JSON.stringify({item:'MD07',hashes,symbol:d.code,checkedAt:utc(when),original:[before,tx,sina,next].map(summarize),differentEarlierPrice:before.price!==sina.price,controls,orders,late,nextDayRejectsEarlier:cross.missingReason,proposal,scope},null,2));
})();
