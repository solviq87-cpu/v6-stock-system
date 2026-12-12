'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createHash}=require('node:crypto'),{gzipSync}=require('node:zlib');
const {auditDatedMarket,compareDatedRosters}=require('../src/core/dated-market-coverage');
const sha=x=>createHash('sha256').update(x).digest('hex');
const from='2026-12-10',to='2026-12-11',asOf=Date.parse(to+'T10:00:00+08:00');
function setup(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'dat-roster-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 for(const day of [from,to]){
  const dir=path.join(root,day);fs.mkdirSync(dir);
  const receivedAt=Date.parse(day+'T09:00:00+08:00');
  const sources=['sse-main','sse-star','szse','szse-meta','bse'].map(label=>{
   const raw=label==='bse'?'null([{"number":0,"totalPages":1}]);':'archive';
   fs.writeFileSync(path.join(dir,label+'.gz'),gzipSync(raw));
   return {label,receivedAt:new Date(receivedAt).toISOString(),sha256:sha(raw)};
  });
  const securities={'600000':['沪市主板',day===from?'原名':'新名',from],'688001':['科创板','乙',from],
   '000001':['深市主板','丙',from],'300001':['创业板','丁',from],'920001':['北交所','戊',from]};
  if(day===from)securities['600001']=['沪市主板','仅历史',from];
  const securitiesSha256=sha(JSON.stringify(Object.keys(securities).sort().map(c=>[c,securities[c]])));
  fs.writeFileSync(path.join(dir,'roster.json'),JSON.stringify({schema:1,day,receivedAt,sources,securities,securitiesSha256}));
 }
 return root;
}
test('dated original membership survives removal, late arrival and archive damage',t=>{
 const root=setup(t),scope={root,from,to,asOf};
 const diff=compareDatedRosters(scope);
 assert.equal(diff.changes.find(x=>x.code==='600001').observation,'absent');
 assert.equal(diff.changes.find(x=>x.code==='600000').before.name,'原名');
 assert.deepEqual(compareDatedRosters({...scope,asOf:asOf-7200000}).missing,[to]);
 fs.writeFileSync(path.join(root,from,'bse.gz'),'bad');
 assert.deepEqual(compareDatedRosters(scope).missing,[from]);
});
test('15-second use clock is separate from dated breadth and per-board coverage',t=>{
 const root=setup(t),row={code:'600000',quoteSource:'tencent',quoteAt:asOf-15000,receivedAt:asOf,price:10,volume:500,pct:0,priceBasis:'unadjusted'};
 const quotes=[row,{...row,code:'920001',quoteAt:asOf-15001},{...row,code:'000001'},{...row,code:'000001'}];
 const r=auditDatedMarket({root,asOf,quotes});
 assert.equal(r.scope.listed,5);assert.equal(r.totals['沪市主板'].recent,1);
 assert.equal(r.totals['北交所'].recent,0);assert.equal(r.datedBreadth.flat,2);
 assert.equal(r.gaps.length,4);assert.equal(r.funds,null);assert.equal(r.canNotify,false);
});
test('a batch joined to a verified earlier roster stays reproducible after a later roster change',t=>{
 const {archiveFundBatch,readFundBatches}=require('../src/core/fund-batch-archive');
 const rosterRoot=setup(t),root=path.join(rosterRoot,'funds'),eligible=['600000','920001'];
 t.mock.method(Date,'now',()=>asOf+100);
 const coverage={schemaVersion:1,provider:'eastmoney',startedAt:asOf-500,finishedAt:asOf,
  status:'unavailable',requested:2,returned:0,observedMetricRows:0,completeTodayRows:0,originalTimeKnownRows:0,
  currentUseCertified:false,batches:[{index:0,codes:eligible,attempts:1,returned:0,reasonCode:'SOURCE_RESTRICTED',
   missingCodes:eligible,incompleteTodayCodes:[]}]};
 const input={root,rosterRoot,eligible,coverage};
 const result=archiveFundBatch(input);
 assert.equal(result.total.N,5);assert.equal(result.total.A,2);assert.equal(result.byExchange.BSE.N,1);
 assert.equal(result.datedRosterHash,sha(fs.readFileSync(path.join(rosterRoot,to,'roster.json'))));
 assert.equal(readFundBatches({root,day:to,asOf}).status,'not-observed');
 fs.writeFileSync(path.join(rosterRoot,to,'bse.gz'),'damaged');
 assert.throws(()=>archiveFundBatch(input),/名册/);
 assert.equal(readFundBatches({root,day:to,asOf:asOf+100}).rows[0].total.N,5);
});
