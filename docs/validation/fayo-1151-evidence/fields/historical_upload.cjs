#!/usr/bin/env node
'use strict';
// #168 FN103/104 STR08. Original owner POSTs into an isolated studio.
// Node 22 from V6_BO, loopback only. Each variant changes the same bar
// of the existing 32-session ledger fixture or its enclosing batch.
// Check a fully valid upload after each denial group. No real account.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createRequire}=require('node:module'),req=createRequire(path.resolve('server.js'));
const file=path.resolve('tests/ledger-upload66.test.js'),src=fs.readFileSync(file,'utf8');
const end=src.indexOf("\ntest('");assert.ok(end>0);
const {history}=Function('require',src.slice(0,end)+
 '\nreturn {history}')(createRequire(file));
const {createFixture}=req('./tests/helpers/v6-studio-fixture');
const store=req('./src/core/research-workspace-store');
const layers=['bar','bar.quality','bar.feed','bar.feed.quality','bar.sourceReceipt','bar.sourceReceipt.quality','stock','stock.feed'];
function input(layer,key,value){
 const b=history();b.strictLedgerEvidence=true;
 const stock=b.stocks[0],bar=stock.bars[26];
 stock.feed.timestamp=Date.now()-2000;
 if(layer){
  const chain=layer.split('.');let target={bar,stock}[chain.shift()];
  for(const part of chain)target=target[part]??={};
  target[key]=value==='future'?stock.feed.timestamp+86400000:value==='known'?bar.knownAt:value;
 }
 return b;
}
async function main(){
 const host=await createFixture({count:0});
 const report={synthetic:true,dispatch:false,requests:0,rolesDenied:0,controls:0,adverse:0,failures:[],routes:[]};
 const root=path.join(host.tmp,'data','research-workspace');
 const screens=()=>store.readEventReceipt(root).rows.filter(e=>e.kind==='screen');
 try{
  for(const op of ['scan','ledger']){
   const missed=[],hits=[],cases=[],url='/api/research/'+op;
   const denied=await host.request(url,'POST',input(),host.viewerToken);
   assert.equal(denied.status,403);
   report.rolesDenied++;report.requests++;
   async function run(label,b,positive){
    const old=screens(),reply=await host.request(url,'POST',b),payload=reply.body,r=payload.result;
    report.requests++;
    assert.equal(reply.status,200);
    assert.ok(!reply.raw.includes(host.tmp)&&!reply.raw.includes(host.token));
    const after=screens();
    assert.deepEqual(after.slice(0,old.length).map(e=>e.hash),old.map(e=>e.hash));
    if(payload.ok){
     assert.equal(payload.verifiedLive,false);
     assert.equal(payload.provenance,'user-uploaded-unverified');
    }
    const row=r?.items?.[0],attached=r?.workspace?.status==='saved';
    const accepted=op==='scan'?payload.ok===true&&row?.quality?.usable===true&&!!row.strategy:
      payload.ok===true&&Array.isArray(r?.equity)&&r.equity.length>0;
    if(!positive){
     report.adverse++;
     if(accepted||op==='scan'&&(row?.tradable===true||row?.strategy||row?.quality?.usable))hits.push(label);
    }else{
     report.controls++;
     if(!accepted)missed.push(label);
     else if(op==='scan')assert.ok(attached);
     else{
      assert.equal(payload.strictLedgerEvidence,true);
      assert.equal(r.dataProvenance.historicalEvidence.strictHistoricalStatus,true);
      assert.equal(r.equity.length,5);
     }
    }
    if(attached){
     assert.equal(after.length,old.length+1);
     assert.equal(after.at(-1).hash,r.workspace.runId);
    }else assert.equal(after.length,old.length);
    return accepted;
   }
   await run('original',input(),true);
   for(const layer of layers){
    for(const [k,v] of Object.entries({withdrawn:true,revoked:true,firstKnownAt:'future',publishedAt:'future',receivedAt:'future',availableAt:'future'})){
     cases.push(layer+'.'+k);await run(cases.at(-1),input(layer,k,v),false);
    }
    await run(layer+'.restored',input(layer,'firstKnownAt','known'),true);
   }
   await run('original-again',input(),true);
   report.routes.push({op,adverse:cases.length,acceptedInvalid:hits.length,missed,hits});
   if(hits.length||missed.length)report.failures.push(op);
  }
  console.log(JSON.stringify(report));
  assert.deepEqual(report.failures,[]);
 }finally{await host.close();}
}
main().catch(e=>{console.error(e.name,e.message?.slice(0,94),e.stack?.split('\n').slice(1,3));process.exitCode=1;});
