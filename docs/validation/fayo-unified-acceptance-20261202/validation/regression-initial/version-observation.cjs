'use strict';
const assert=require('node:assert/strict'),hash=require('node:crypto').createHash,path=require('node:path'),fs=require('node:fs');
const {createFixture}=require(path.resolve('V6_BO/tests/helpers/v6-studio-fixture'));
(async()=>{
 const fixture=await createFixture({count:0});
 try{
   const origin='http://127.0.0.1:'+fixture.port;
   const read=async route=>{const r=await fetch(origin+route);return {status:r.status,cache:r.headers.get('cache-control'),body:await r.text()};};
   const status=await read('/api/lock/status'),source=JSON.parse(status.body);
   assert.equal(status.status,200);assert.ok(typeof source.appVer==='string'&&source.appVer.length);
   assert.ok(!Object.hasOwn(source,'devPwd')&&!Object.hasOwn(source,'viewPwd'));
   const entries=[];
   for(const route of ['/','/m']){
    const r=await read(route),appVersion=r.body.match(/<meta\b[^>]*name=["']application-version["'][^>]*content=["']([^"']+)/i)?.[1];
    assert.equal(r.status,200);assert.equal(appVersion,source.appVer);
    entries.push({route,status:r.status,htmlAppVersion:appVersion});
   }
   const assets=[];
   for(const route of ['/nova/app.js','/nova/client.js','/sw.js']){
    const r=await read(route),bytes=Buffer.from(r.body);
    assert.equal(r.status,200);assert.match(r.cache,/no-store/);
    assets.push({route,httpStatus:r.status,cacheControl:r.cache,bytes:bytes.length,responseSha256:hash('sha256').update(bytes).digest('hex')});
   }
   console.log(JSON.stringify({scope:'loopback native full-server fixture; sanitized public fields only',authenticatedProductionRead:false,productionDeploymentVerified:false,physicalDeviceVerified:false,observed:new Date().toISOString(),status:{route:'/api/lock/status',httpStatus:status.status,appVer:source.appVer,noPasswordFields:true},entries,assets},null,2));
 }finally{await fixture.close();}
})().catch(e=>{console.error(e.message);process.exitCode=1;});
