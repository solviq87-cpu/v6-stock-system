'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'), path=require('node:path'), os=require('node:os');
const {createFixture}=require('./helpers/v6-studio-fixture');

test('editor-only HTTP readback checks original paper snapshots and strict private sample exports',async t=>{
  const {buildSampleExport}=await import('../public/nova/muse-p1b-manifest.mjs');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'recon-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const prev=process.env.V6_RECON_HEALTH_DIR;
  let f;
  try {
    process.env.V6_RECON_HEALTH_DIR=dir;
    f=await createFixture({count:2});
  } finally {
    if(prev===undefined)delete process.env.V6_RECON_HEALTH_DIR;
    else process.env.V6_RECON_HEALTH_DIR=prev;
  }
  t.after(()=>f.close());
  const paper='/api/paper/ledger-recon-readback', research='/api/research/recon-health-readback?id=STR05';
  for(const route of [paper,research]) {
    for(const token of ['',f.viewerToken]) {
      const denied=await f.request(route,'GET',null,token);
      assert.notEqual(denied.body?.ok,true);
      assert.equal(denied.body?.amounts,undefined);
      if(token) assert.equal(denied.status,403); else assert.equal(denied.body.locked,true);
    }
    assert.equal((await f.request(route,'POST',{})).status,405);
  }
  for(const account of ['pool','pre']){
    const authority=(await f.request('/api/paper')).body.paper[account];
    const result=await f.request(paper+'?account='+account);
    assert.equal(result.status,200,result.raw);
    assert.equal(result.body.state,'balanced-readback');
    assert.equal(result.body.readback.pairs,2);
    assert.equal(result.body.amounts.cash,authority.cash);
    assert.equal(result.body.revision,authority.accounting.cashEvidence.revision);
    assert.equal(result.body.canTrade,false);
  }
  assert.equal((await f.request(paper+'?account=pool&account=pre')).status,400);
  assert.equal((await f.request(research+'&rows=[]')).status,400);
  assert.equal((await f.request(research)).status,422);
  const put=(name,obj)=>fs.writeFileSync(path.join(dir,name+'.json'),JSON.stringify(obj));
  put('thresholds',{configVersion:'test',byId:{STR05:{minSamples:30}}});
  const now=Date.now()-5000;
  const rows=Array.from({length:40},(_,i)=>({sampleId:'private-sample-'+i,source:'export-a',
    firstKnownAt:now-10,decisionAt:now,singleHit:i<16,combinedHit:i<24}));
  const data=buildSampleExport(rows,{datasetId:'STR05',source:'export-a',exportRevision:1,asOf:now}).export;
  assert.ok(data?.manifest);
  put('STR05',data);
  const r=await f.request(research);
  assert.equal(r.status,200,r.raw);
  assert.equal(r.body.manifestStrict.denominator,40);
  assert.equal(r.body.readback.reads,2);
  assert.ok(!r.raw.includes('private-sample-'));
  data.rows[0].singleHit=false;
  assert.ok(data?.manifest);
  put('STR05',data);
  const drift=await f.request(research);
  assert.equal(drift.status,422);
  assert.equal(drift.body.computed,null);
  assert.ok(!drift.raw.includes('private-sample-'));
});
