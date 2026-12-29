'use strict';
// Synthetic provider transport and temporary devices in the socket fixture.
// Production endpoints and session checks are unchanged.
const test=require('node:test'),assert=require('node:assert/strict'),http=require('node:http');
const {createPreviewFixture,sampleRow,at}=require('./helpers/fayo-market-preview-fixture');
async function marketStream(f,token){
 const response=await new Promise((resolve,reject)=>{
  const req=http.get({hostname:'127.0.0.1',port:f.port,path:'/api/stream',agent:false,
   headers:{Authorization:'Bearer '+token}},resolve);
  req.once('error',reject);req.setTimeout(5000,()=>req.destroy(Error('stream timeout')));
 });
 assert.equal(response.statusCode,200);
 assert.match(response.headers['cache-control'],/no-store/);
 response.setEncoding('utf8');response.setTimeout(0);
 const events=[];
 let deliver;
 const firstHint=new Promise(resolve=>{deliver=resolve;});
 let body='';
 response.on('data',chunk=>{
  body+=chunk;
  while(body.includes('\n\n')){
   const pos=body.indexOf('\n\n'),frame=body.slice(0,pos);body=body.slice(pos+2);
   if(frame.startsWith('event: market\n')){
    events.push(JSON.parse(frame.split('\n')[1].slice(6)));deliver();
   }
  }
 });
 const ended=new Promise(resolve=>response.once('end',resolve));
 return {events,close:()=>response.destroy(),ended,firstHint};
}
async function within(operation){
 let timer;
 try{return await Promise.race([operation,new Promise((_,reject)=>{
  timer=setTimeout(()=>reject(Error('stream delivery timeout')),3000);
 })]);}finally{clearTimeout(timer);}
}
test('owner HTTP and device stream see a page before the atomic market; no polling requests a provider',async t=>{
 const f=await createPreviewFixture({enrolled:['preview-phone']});
 const phone=(await f.relogin('preview-phone')).body;
 const url='/api/search?codes=600000,600001,600002';
 let channel;
 t.after(async()=>{channel?.close();await f.close();});
 for(const token of ['',f.viewerToken])for(const route of [url,'/api/stream']){
  const denied=await f.request(route,'GET',null,token);
  assert.equal(denied.status,token?403:200);
  assert.equal(denied.body.ok,false);assert.equal(denied.body.locked,true);
  assert.equal(denied.body.needPassword,true);assert.equal(denied.body.items,undefined);
 }
 for(const suffix of ['&q=600000','&codes=600000',',600001',',abc']){
  const bad=await f.request(url+suffix);
  assert.equal(bad.status,400);assert.equal(bad.body.ok,false);
 }
 channel=await marketStream(f,phone.token);
 await f.step({op:'begin'});
 const one=sampleRow('600000'),two=sampleRow('600001',at,45000);
 const first=await f.step({op:'batch',rows:[one,two]});
 assert.equal(first.invocations,1);assert.equal(first.stockCount,0);
 assert.equal(first.stockVersion,null);assert.equal(first.focusCount,0);
 const reply=await f.request(url,'GET',null,phone.token);
 assert.equal(reply.status,200);assert.match(reply.headers['cache-control'],/private.*no-store/);
 assert.equal(reply.body.authenticated,true);assert.equal(reply.body.sessionRole,'edit');
 const {items,marketPreview}=reply.body;
 assert.equal(marketPreview.status,'collecting');assert.equal(marketPreview.observed,2);
 assert.equal(marketPreview.expected,f.codes.length);assert.equal(marketPreview.completeForScope,false);
 assert.equal(items[0].currentQuote.incremental,true);
 assert.equal(items[1].currentQuote,null);assert.equal(items[1].baseQuote.quoteAt,two.quoteAt);
 assert.equal(items[2].currentQuote,null);assert.equal(items[2].baseQuote,null);
 await within(channel.firstHint);
 assert.deepEqual(channel.events,[{changed:true,incremental:true}]);
 const desktop=(await f.request(url)).body;assert.deepEqual(desktop.items,items);
 const [state,mobile]=await Promise.all(['/api/state','/api/mobile-digest'].map(async p=>(await f.request(p)).body));
 for(const body of [state,mobile]){
  assert.deepEqual(body.marketPreview,marketPreview);
  assert.equal(body.dashboard?.rows?.some(r=>r?.currentQuote?.incremental===true)??false,false);
 }
 const search=(await f.request('/api/search?q=600000')).body.items[0];
 assert.equal(search.currentQuote.quoteRecordId,items[0].currentQuote.quoteRecordId);
 const detail=(await f.request('/api/analyze?code=600000')).body;
 assert.equal(detail.currentQuote.quoteRecordId,items[0].currentQuote.quoteRecordId);
 assert.equal(detail.price,one.price);assert.equal(detail.canTrade,false);assert.equal(detail.canNotify,false);
 const slow=(await f.request('/api/analyze?code=600001')).body;
 assert.equal(slow.currentQuote,null);assert.equal(slow.baseQuote.quoteAt,two.quoteAt);
 const id=require('node:crypto').createHash('sha256').update(phone.deviceToken).digest('hex');
 assert.equal((await f.request('/api/lock/revoke','POST',{id,confirm:true})).body.revoked,1);
 await within(channel.ended);
 const rest=f.codes.slice(2).map(code=>sampleRow(code,at,65000));
 await f.step({op:'batch',rows:rest,meta:{page:2}});
 assert.equal(channel.events.length,1);
 for(const token of [phone.token,phone.deviceToken]){
  const denied=await f.request(url,'GET',null,token);
  assert.equal(denied.status,403);assert.equal(denied.body?.items,undefined);
 }
 const full=await f.step({op:'complete'});
 assert.equal(full.stockCount,f.codes.length);assert.match(full.stockVersion,/^[a-f0-9]{64}$/);
 assert.equal(full.invocations,1);assert.equal(full.onDemand,0);
 const final=(await f.request(url)).body;
 assert.equal(final.marketPreview,null);assert.equal(final.items[0].currentQuote.incremental,false);
 assert.equal(final.items[0].currentQuote.quoteRecordId,items[0].currentQuote.quoteRecordId);
 f.setTime(at+15000);
 assert.equal((await f.request(url)).body.items[0].currentQuote,null);
 await f.step({op:'replica'});
 assert.equal((await f.request(url)).body.items[0].baseQuote,null);
});
test('failed sweep remains explicitly incomplete, never replacing the original market',async t=>{
 const f=await createPreviewFixture();t.after(()=>f.close());
 await f.step({op:'begin'});
 await f.step({op:'batch',rows:[sampleRow('600000')]});
 const failed=await f.step({op:'fail'});
 assert.equal(failed.stockCount,0);assert.equal(failed.stockVersion,null);
 assert.equal(failed.focusCount,0);assert.equal(failed.runtime,'failed');
 const read=async()=>(await f.request('/api/search?codes=600000')).body;
 const result=await read();
 assert.equal(result.marketPreview.status,'incomplete');assert.equal(result.marketPreview.completeForScope,false);
 assert.equal(result.items[0].currentQuote.canNotify,false);
 f.setTime(at+600001);
 assert.equal((await read()).marketPreview,null);assert.equal((await read()).items[0].baseQuote,null);
});
