'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createStockPoolFixture,readPublishedQueue}=require('./helpers/stock-observation-pool-fixture.cjs');
const {readStockObservationQueue}=require('../src/core/stock-observation-queue');

// Keep the real /api/refresh route, original viewer/editor resolution, task
// guards, shared publication methods, private intake and queue. Only seed the
// upstream rows. The pool case replaces its expensive scanner at the producer
// boundary; its real route authorization and private side effect remain real.
function refreshSource(){
 const source=process.env.FAYO_STOCK_POOL_SOURCE?fs.readFileSync(process.env.FAYO_STOCK_POOL_SOURCE,'utf8'):fs.readFileSync(require.resolve('../server'),'utf8');
 const anchor="  if (p==='/api/research/stock-observation-status') {";
 const seed=`  if(p==='/api/refresh'&&req.method==='POST'){
    const refreshFixtureInput=JSON.parse(body||'{}');
    S.ztDay='20261130';
    scanYiEr=()=>[{code:'600000',name:'隔离原共享池',price:10.4}];
    scanLianbanRelay=()=>[{code:'600001',name:'隔离原连板池',price:10.5}];
    marketDisplaySession=()=>({day:'20261130',openDay:true,trading:refreshFixtureInput.module==='pool'});
    if(refreshFixtureInput.module==='pool')rebuildPool=async()=>{
      S.candidatePool=[{code:'600002',name:'隔离精选上游',price:10.6}];
      await queuePublishedStockObservations('candidate-pool',S.candidatePool,'2026-11-30');
    };
  }
`;
 assert.ok(source.includes(anchor));return source.replace(anchor,seed+anchor);
}
for(const role of ['viewer','editor'])for(const module of ['yier','lianban','all','pool']){
 test('L23 actual /api/refresh '+module+' requires the owner for refresh and private observations, tested as '+role,{timeout:30000},async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'pool-refresh-authority-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const f=await createStockPoolFixture(root,{serverSource:refreshSource()});t.after(()=>f.close());
  const queueRoot=path.join(root,'queue');assert.equal(readStockObservationQueue(queueRoot).counts.total,0);
  const response=await f.request('/api/refresh','POST',{module},role==='viewer'?f.viewerToken:f.token);
  if(role==='viewer'){
   assert.equal(response.status,403);assert.equal(response.body.locked,true);assert.equal(response.body.cached,undefined);
  }else{
   assert.equal(response.status,200);assert.equal(response.body.ok,true);assert.deepEqual(response.body.errors,[]);
   assert.deepEqual(response.body.skipped,[]);assert.deepEqual(response.body.cached,[]);
  }
  // The publisher yields before disk I/O; this separate real HTTP read occurs
  // after publication admission without awaiting a supplier or changing limits.
  const status=await readPublishedQueue(f);assert.equal(status.status,200);
  const counts=status.body.queue.counts;
  assert.equal(counts.total,role==='viewer'?0:module==='all'?2:1,JSON.stringify({role,module,counts}));
  const life=status.body;
  if(role==='viewer'){assert.equal(counts.attempts,0);assert.equal(life.running,false);}
  t.diagnostic(JSON.stringify({route:'/api/refresh',module,role,refresh:response.body.ok,observations:counts.total,attempts:counts.attempts,production:false}));
 });
}
