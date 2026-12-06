'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto'),Module=require('node:module'),cp=require('node:child_process');
if(require.main===module){
const baseline='0960c36366759cc33ee4dc20c7018ee16c26cff2';
const source=cp.execFileSync('git',['show',baseline+':V6_BO/src/core/market-request-governor.js'],{encoding:'utf8'});
assert.equal(crypto.createHash('sha256').update(source).digest('hex'),'7417aac1a2536053626f6aa2d17f262f786119f5e64e5f68dd1df5b8ae8cae9b','baseline source identity mismatch');
const older=new Module('/workspace/v3-old-governor.js');older._compile(source,'/workspace/v3-old-governor.js');
const currentFile=path.resolve('V6_BO/src/core/market-request-governor.js'),current=require(currentFile);
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-rollback-fixture-'));fs.chmodSync(dir,0o700);
(async()=>{try{
 const stateFile=path.join(dir,'cooldown.json'),opts={stateFile,minIntervalMs:0},url='https://api.zizizaizai.com/v3/market/trade/days';
 const next=current.createMarketRequestGovernor(opts);assert.throws(()=>next.checkResponse(url,429,{'Retry-After':'120'}));
 const saved=fs.readFileSync(stateFile),previous=older.exports.createMarketRequestGovernor(opts);let calls=0;
 await assert.rejects(previous.run('https://api.worldbank.org/v2/',()=>{calls++;return 'forbidden';}));assert.equal(calls,0);assert.equal(previous.state('https://api.worldbank.org/').stateUnavailable,true);assert.deepEqual(fs.readFileSync(stateFile),saved);
 const restored=current.createMarketRequestGovernor(opts);await assert.rejects(restored.run(url,()=>{calls++;}));assert.equal(calls,0);assert.deepEqual(fs.readFileSync(stateFile),saved);
 assert.equal(await restored.run('https://api.worldbank.org/v2/',()=>42),42);
 console.log(JSON.stringify({scope:'offline-synthetic-persisted-cooldown-rollback-drill',baseline,oldSourceSha256:crypto.createHash('sha256').update(source).digest('hex'),newSourceSha256:crypto.createHash('sha256').update(fs.readFileSync(currentFile)).digest('hex'),currentStateSchemaVersion:JSON.parse(saved).schemaVersion,oldVersionRejectsCurrentStateFormat:true,oldVersionAlsoBlocksIndependentSources:true,statePreservedByteForByte:true,newVersionRestoresRestriction:true,newVersionIndependentSourceRuns:true,networkRequests:0,productionChanged:false,productionRollbackApproved:false},null,2));
}finally{fs.rmSync(dir,{recursive:true,force:true});}})().catch(e=>{console.error(e.message);process.exitCode=1;});
}
