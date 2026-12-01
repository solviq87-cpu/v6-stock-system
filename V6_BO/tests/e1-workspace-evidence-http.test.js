'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const S=require('../src/core/research-workspace-store'),W=require('../src/core/research-interaction-workbench');
const {handle}=require('../src/server/research-interaction-http');
test('existing editor-only workbench GET serves sealed rule evidence gaps and denies revoked reads',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'e1-http-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const roots={root:path.join(dir,'workspace'),newsRoot:path.join(dir,'news')},at=Date.now()-1000,raw='a'.repeat(64);
 const body={symbol:'600000',field:'close',value:10,source:'eastmoney',sourceTimestamp:at-10,periodEnd:null,availableAt:at,receivedAt:at,evidenceRef:raw,status:'observed-unverified',missingReason:null};
 const node={id:S.digest(body),...body},data={asOf:at,symbol:'600000',provider:'eastmoney',priceBasis:'unadjusted',tradeDate:'2026-11-25',
  sourceRefs:[{hash:raw,source:'eastmoney',receivedAt:at}],evidence:[node],conditions:[{id:'fourteen:1',system:'fourteen',version:'v1',status:'pass',value:10,evidenceIds:[node.id]}]};
 const event=S.appendEvent(roots.root,'analysis',data,{now:at,requestId:'e1_http_review_001'});
 const query='?mode=evidence-gaps&symbol=600000&runId='+event.hash+'&asOf='+at;
 let allowed=true,revoked=false;
 const call=async()=>{let status,response;await handle({method:'GET'},{writeHead:(s)=>status=s,end:x=>response=JSON.parse(x)},
  new URL('http://localhost/api/research/evidence-workbench'+query),'',{authorize:()=>allowed,primary:()=>true,sameOrigin:()=>true,roots,
   job:async p=>{const result=await W.run(p.roots,p.query,p.input);if(revoked)allowed=false;return {ok:true,result};}});return {status,response};};
 const a=await call();assert.equal(a.status,200);assert.equal(a.response.result.selected.runId,event.hash);assert.equal(a.response.result.selected.counts.support,1);assert.equal(a.response.result.canTrade,false);
 revoked=true;assert.equal((await call()).status,403);assert.equal((await call()).status,403);
 assert.equal(S.readEvents(roots.root).length,1);
});
