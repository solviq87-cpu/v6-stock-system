'use strict';
const path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const {randomBytes,createHash}=require('node:crypto');
const root=process.cwd();
const {createFixture}=require(path.join(root,'tests/helpers/v6-studio-fixture.js'));
const {createPrivateMailboxFixture}=require(path.join(root,'tests/helpers/v6-private-mailbox-fixture.js'));
const result=event=>console.log(JSON.stringify(event));
async function main(){
 assert.ok(Object.values(os.networkInterfaces()).flat().every(x=>x.internal));
 let wrongHash;
 for(const privateRoute of [false,true]){
  const fixture=privateRoute?await createPrivateMailboxFixture():await createFixture({count:0});
  try {
   const s=await fixture.request('/api/lock/status');
   assert(s.body.role==='edit' && s.body.pushRole==='primary');
   result({privateRoute,authorized:true,http:s.status});
   for(const action of ['unlock','trust'])for(const correct of [false,true]){
    const input={role:'edit',fp:randomBytes(15).toString('hex'),password:correct?fixture.password:randomBytes(19).toString('hex')};
    const r=await fixture.request('/api/lock/'+action,'POST',input,'');
    const keys=Object.keys(r.body).sort();
    assert(r.body.ok===false && keys.every(k=>['ok','code','error','purpose'].includes(k)));
    assert(![input.fp,input.password,fixture.password,fixture.token].some(x=>JSON.stringify(r.body).includes(x)));
    if(correct)assert(r.body.code===(privateRoute?'OTP_REQUIRED':'OTP_CHANNEL_UNAVAILABLE'));
    else {
     const digest=createHash('sha256').update(JSON.stringify(r.body)).digest('hex');
     if(!wrongHash)wrongHash=digest;
     assert(wrongHash===digest);
    }
    result({privateRoute,action,correct,http:r.status,code:r.body.code||'rejected',keys,localRecovery:false,privateFields:false});
   }
   const status=await fixture.request('/api/lock/status');
   assert(status.body.role==='edit');
   if(privateRoute)assert.equal(fixture.readDeliveries().length,0);
   result({privateRoute,originalDeviceStillAuthorized:true,issued:false,privateDeliveryRequests:privateRoute?0:null});
  }finally{await fixture.close();}
 }
 result({wrongPasswordReplyIdentical:true,outbound:false,passed:true});
}
main().catch(e=>{console.error(JSON.stringify({passed:false,type:e.name,line:Number(e.stack?.match(/off-host\.cjs:(\d+)/)?.[1])||null}));process.exitCode=1;});
