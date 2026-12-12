'use strict';
// Only persistence-size estimator counterexample; never calls original capacity API.
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib'),Module=require('node:module'),assert=require('node:assert/strict'),crypto=require('node:crypto');
if(process.argv.length!==3||process.env.DTL40_METADATA_CONTROL!=='bounded-once')throw Error('bounded estimator control only');
const PRIVATE=process.argv[2],current=require('./consumer.cjs');
const raw=zlib.gunzipSync(fs.readFileSync(path.join(__dirname,'consumer-v2.cjs.gz'))),virtual=path.join(__dirname,'consumer-v2-frozen-memory.cjs');
const old=new Module(virtual,module);old.filename=virtual;old.paths=module.paths;old._compile(raw.toString('utf8'),virtual);
const before=old.exports;const sha=x=>crypto.createHash('sha256').update(x).digest('hex');
const input={eventCount:0,storedBytes:0,base:{type:'synthetic-estimator-only'},config:current.settingsFor(),partition:{groups:[{id:'synthetic-only',members:[{symbol:'600000'}]}]},
 joined:[{feature:{signalId:'synthetic-signal',symbol:'600000',signalAt:Date.parse('2026-11-09T16:00:00+08:00'),baselineClose:10},size:{symbol:'600000',valueYuan:1e9},prior:{date:'2026-11-06',source:'synthetic-estimator-not-vendor',dataVersion:'small-v1',availableAt:Date.parse('2026-11-06T16:00:00+08:00'),priceBasis:'unadjusted',turnoverBasis:'original-turnover',volume:100000,amount:1000000}}]};
const result={schemaVersion:1,classification:'pure-persistence-estimator-control-explicitly-synthetic',status:'running',controls:[],failure:null,capacityCalls:0,realHistoricalSamples:0,
 oldV2SourceSha256:sha(raw),currentSourceSha256:sha(fs.readFileSync(path.join(__dirname,'consumer.cjs'))),oldGroupsRerun:false,newFees:0};
try{
 const normalOld=before.reservation(input),normalNew=current.reservation(input);assert.equal(normalOld.ok,true);assert.equal(normalNew.ok,true);
 result.controls.push({id:'small-metadata-reserve-still-available',passed:true,old:normalOld,current:normalNew});
 const large=structuredClone(input);large.joined[0].prior.turnoverBasis='x'.repeat(1100*1024);
 const oldEstimate=before.reservation(large),newEstimate=current.reservation(large);
 result.controls.push({id:'long-turnover-basis-duplicate-metadata',passed:false,priorTurnoverBasisUtf8Bytes:1100*1024,old:oldEstimate,current:newEstimate});
 assert.equal(oldEstimate.ok,true);assert.equal(newEstimate.ok,false);assert.equal(newEstimate.reason,'SINGLE_EVENT_RESERVE_EXCEEDED');
 assert.ok(newEstimate.copiedMetadataBytes>1100*1024);result.controls.at(-1).passed=true;
 result.status='completed-new-pure-estimator-controls';
 result.limit='The turnoverBasis acceptance/copy path is established by frozen original API source inspection, not an executed capacity call. This runs old/new reserve estimation only, not market/strategy research.';
}catch(e){result.status='failed-preserved';result.failure={name:e.name,message:e.message,stack:e.stack};}
fs.writeFileSync(path.join(PRIVATE,'metadata-result.json'),JSON.stringify(result,null,2)+'\n',{flag:'wx',mode:0o600});console.log(JSON.stringify(result));process.exitCode=result.failure?1:0;
