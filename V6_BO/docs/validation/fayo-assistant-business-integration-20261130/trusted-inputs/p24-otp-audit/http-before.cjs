'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const repo='/workspace/scratch/d1231d228727/fayo-integrated/V6_BO';
const {createFixture}=require(repo+'/tests/helpers/v6-studio-fixture');
const output=path.join(__dirname,'http-before.json');
const source=fs.readFileSync(repo+'/server.js');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'p24-audit-clock-')),clockFile=path.join(dir,'clock');
let current=Date.now();fs.writeFileSync(clockFile,String(current));
const advance=ms=>{current+=ms;fs.writeFileSync(clockFile,String(current));};
async function main(){
  const app=await createFixture({count:1,clockFile,serverSource:source.toString('utf8')});
  try{
    assert.equal(typeof app.deviceToken,'string');
    const editor=app.deviceToken;
    const request=async(fp)=>{
      const r=await app.request('/api/lock/unlock','POST',{
        role:'view',password:app.password+'-viewer',fp,name:'isolated pending device'},'');
      assert.equal(r.status,200);assert.equal(r.body.ok,true);assert.equal(r.body.pending,true);
      assert.equal(typeof r.body.req,'string');return r.body.req;
    };
    const count=async()=>{
      const r=await app.request('/api/lock/devices','GET',null,editor);
      assert.equal(r.body.ok,true);return r.body.items.filter(x=>x.role==='view').length;
    };
    const decide=async(req,allow)=>{
      const r=await app.request('/api/lock/pending-approve','POST',{req,allow},editor);
      return {httpStatus:r.status,ok:r.body?.ok===true,state:r.body?.state||null};
    };
    const consume=async(req)=>{
      const r=await app.request('/api/lock/pending-status?req='+encodeURIComponent(req),'GET',null,'');
      return {httpStatus:r.status,ok:r.body?.ok===true,state:r.body?.state||null,tokenPresent:typeof r.body?.token==='string'};
    };
    const cases=[];
    {
      const req=await request('isolated-denied-device'),before=await count();
      assert.equal((await decide(req,false)).state,'denied');
      const second=await decide(req,true),after=await count();
      cases.push({case:'denied-original-request-approved-again',expected:'reject already processed request',actual:second,newViewDevices:after-before});
      await consume(req);
    }
    {
      const req=await request('isolated-repeat-device');assert.equal((await decide(req,true)).ok,true);
      const before=await count(),second=await decide(req,true),after=await count();
      cases.push({case:'allowed-original-request-approved-again',expected:'no second device token or notification',actual:second,newViewDevices:after-before});
      const first=await consume(req),secondRead=await consume(req);
      cases.push({case:'already-consumed-request-control',expected:'no second token',first,second:secondRead});
    }
    {
      const req=await request('isolated-expired-device'),before=await count();advance(24*3600000+1);
      const approved=await decide(req,true),after=await count();
      cases.push({case:'pending-request-older-than-24h-approved-without-list-or-sweep',ageMs:24*3600000+1,expected:'reject expired request',actual:approved,newViewDevices:after-before});
      await consume(req);
    }
    const result={scope:'actual original HTTP handlers in disposable no-external-network fixture',
      sourceSha256:crypto.createHash('sha256').update(source).digest('hex'),sourceModified:false,privateProductionStateRead:false,
      externalGatewayCalls:0,secretValuesPrinted:false,cases};
    fs.writeFileSync(output,JSON.stringify(result,null,2)+'\n');
    console.log(JSON.stringify(result));
  }finally{await app.close();}
}
main().catch(error=>{console.error(JSON.stringify({auditFailed:true,name:error?.name,code:error?.code||null}));process.exitCode=1;})
  .finally(()=>fs.rmSync(dir,{recursive:true,force:true}));
