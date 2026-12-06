'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {createOpportunityRadar}=require('../src/server/opportunity-radar');

test('original radar keeps the public batch distinct from later private observation',()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-radar-scan-'));
  let now=Date.parse('2026-12-04T02:30:00Z');
  const day='2026-12-04';
  try{
    const radar=createOpportunityRadar({root,clock:()=>now});
    radar.setWork({pending:3,scope:'coalesced-original-public-input'});
    radar.observe({publicOnly:true,quotes:[{code:'600001'}]});
    now+=1000;
    radar.observe({publicOnly:false,quotes:[{code:'600002'},{code:'600003'}]});
    const r=radar.view({day,now});
    assert.equal(r.scanReceipt.received,2);
    assert.equal(r.scanProgress.lastBatch.received,1);
    assert.equal(r.scanProgress.work.pending,3);
    assert.equal(r.scanProgress.progressPercent,null);
    assert.equal(r.scanProgress.canTrade,false);
    assert.equal(radar.view({day:'2026-12-03',now}).scanProgress.lastBatch,null);
    assert.equal(radar.view({day:'2026-12-03',now}).scanProgress.work.pending,null);
    now+=15000;
    assert.equal(radar.view({day,now}).scanProgress.work.status,'pending-unconfirmed');
  }finally{fs.rmSync(root,{recursive:true,force:true});}
});
