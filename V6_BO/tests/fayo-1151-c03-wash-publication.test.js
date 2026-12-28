'use strict';
// #168 C03 POOL20. Use the production scanner in its isolated provider harness.
// Feed the resulting publication into the disposable HTTP server, retaining
// the real editor gate, methods, query validation, transform and JSON writer.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createRequire}=require('node:module');
const test=require('node:test'),assert=require('node:assert/strict');
const {createFixture}=require('./helpers/v6-studio-fixture');
const file=require.resolve('./fayo-1151-wash-receipt.test.js'),raw=fs.readFileSync(file,'utf8');
const a=raw.indexOf("\ntest('"),b=raw.indexOf("\nfunction request("),c=raw.indexOf("\ntest('",b);
assert.ok(a>0&&b>a&&c>b);
const {setup,stock,request,initialTime,day,sessionDay}=Function('require','__dirname',raw.slice(0,a)+raw.slice(b,c)+
 '\nreturn {setup,stock,request,initialTime,day,sessionDay}')(createRequire(file),path.dirname(file));

test('C03 POOL20 only the owner sees a same-source dated wash count after HTTP serialization',async t=>{
 const {poolBoard}=await import('../public/nova/muse-wiring-shell.mjs');
 const {poolReportedCount,closedPoolArchiveState}=await import('../public/nova/pool-receipt.mjs');
 const panel=d=>poolBoard({'/api/wash-trend':d},'edit',{now:initialTime,expectDay:day}).find(x=>x.id==='wash');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-c03-wash-'));
 const clockFile=path.join(dir,'clock'),mode=path.join(dir,'mode'),calls=path.join(dir,'calls');
 fs.writeFileSync(clockFile,String(initialTime));fs.writeFileSync(mode,'ok');fs.writeFileSync(calls,'');
 let server;
 t.after(async()=>{try{await server?.close();}finally{fs.rmSync(dir,{recursive:true,force:true});}});
 const stocks=[stock({mktcap:90e8}),stock({code:'600002',mktcap:200e8}),stock({code:'600003',mktcap:500e8})];
 const x=setup({stocks:structuredClone(stocks)}),full=await x.scan();
 const post=await request(setup({stocks:structuredClone(stocks)}),'POST',2);
 assert.equal(full.count,3);assert.equal(post.count,2);assert.equal(post.washCoverage.matched,3);
 assert.equal(post.snapshotDay,undefined);
 const script=fs.readFileSync(require.resolve('../server.js'),'utf8');
 const marker="  if (p === '/api/wash-trend' || p === '/api/wash-trend/published') {";
 assert.equal(script.split(marker).length,2);
 const inject=`
    const probeMode=fs.readFileSync(${JSON.stringify(mode)},'utf8');
    const fixture=${JSON.stringify({stocks,full,post})};
    const result=req.method==='POST'?fixture.post:fixture.full;
    if(probeMode==='yesterday')for(const row of fixture.stocks){
      row.tradeDate='2026-11-27';row.quoteAt-=3*86400000;row.receivedAt-=3*86400000;
    }
    if(probeMode==='undated')for(const row of fixture.stocks){
      delete row.quoteAt;delete row.receivedAt;delete row.tradeDate;
    }
    if(probeMode==='revoked')for(const row of fixture.stocks)row.withdrawn=true;
    if(probeMode==='scope')result.washCoverage.stockSnapshotVersion='b'.repeat(64);
    if(probeMode==='missing')delete result.washCoverage;
    if(probeMode==='future')result.washCoverage.publishedAt=Date.now()+1;
    if(probeMode==='date')result.day='20261127';
    if(probeMode==='elapsed')result.washCoverage.publishedAt=Date.now();
    Object.assign(S,{stocks:fixture.stocks,stocksAt:fixture.full.stockSnapshotAt,
      stocksVersion:probeMode==='version'?'b'.repeat(64):fixture.full.stockSnapshotVersion});
    _washTrendCache.all={data:result,batch:S.stocks,batchAt:S.stocksAt,batchVersion:S.stocksVersion};
    const washTrendScan=async()=>{fs.appendFileSync(${JSON.stringify(calls)},'x');return result;};
 `;
 server=await createFixture({count:6,clockFile,withQuoteClock:true,serverSource:script.replace(marker,()=>marker+inject)});
 const route='/api/wash-trend?board=all&max=2';
 for(const method of ['POST','GET'])for(const token of ['',server.viewerToken]){
  const r=await server.request(route,method,null,token);
  assert.equal(r.status,token?403:200);
  assert.equal(r.body?.locked,true);assert.equal(r.body?.items,undefined);
  assert.equal(r.body?.count,undefined);

 }
 assert.equal(fs.readFileSync(calls,'utf8'),'');
 const probes=['ok','elapsed','version','undated','yesterday','revoked','scope','missing','future','date'];
 for(const probe of probes)for(const method of ['GET','POST']){
  fs.writeFileSync(clockFile,String(initialTime+(probe==='elapsed'?1200:0)));

  fs.writeFileSync(mode,probe);
  const r=await server.request(route,method,method==='POST'?{}:null);
  const d=r.body,view=panel(d);
  const reported=poolReportedCount(d,'wash',closedPoolArchiveState(d,day));
  assert.equal(r.status,200);assert.match(r.headers['cache-control'],/no-store/);
  const id=method+' '+probe;
  if(['ok','elapsed'].includes(probe)){
   assert.equal(d.snapshotDay,sessionDay,id);
   assert.equal(d.washCoverage.matched,3,id);assert.equal(d.items.length,2,id);
   assert.equal(reported,method==='GET'?3:2,id);
   assert.equal(view.state,'ready',id);assert.equal(view.meta.reportedCount,reported,id);
   assert.equal(view.count,2,id);
   assert.deepEqual(view.rows.map(row=>row.code),d.items.map(row=>row.code),id);
   for(const row of view.rows){
    assert.equal(row.repairSignal.canTrade,false,id);assert.equal(row.repairSignal.canNotify,false,id);
   }
  }else{
   assert.equal(d.snapshotDay,undefined,id);assert.deepEqual(d.items,[],id);
   assert.equal(d.count??null,null,id);assert.equal(reported,null,id);
   assert.equal(view.count,null,id);assert.equal(view.meta?.reportedCount??null,null,id);
  }
 }
 assert.equal(fs.readFileSync(calls,'utf8').length,probes.length);
});
