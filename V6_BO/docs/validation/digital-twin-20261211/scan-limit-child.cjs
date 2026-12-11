'use strict';
// One predeclared finite case, with one conditional recovery probe. No new fixture.
const assert=require('node:assert/strict'),crypto=require('node:crypto'),path=require('node:path');
const {performance}=require('node:perf_hooks');
const {stocksFor,project,implementation}=require('./scan-pressure.cjs');
const ROOT=path.resolve(__dirname,'../../../..'),NOW=Date.parse('2026-11-04T15:00:00+08:00');
const emit=(stage,body={})=>process.stdout.write(JSON.stringify({stage,...body})+'\n');
const digest=o=>crypto.createHash('sha256').update(JSON.stringify(o)).digest('hex');
function inputHash(stocks){
 // Identical serialized identity envelope to the existing unexported inputHash.
 const h=crypto.createHash('sha256');h.update('{"stocks":[');
 stocks.forEach((stock,i)=>{if(i)h.update(',');h.update(JSON.stringify(stock));});
 h.update(`],"now":${NOW},"maxAgeMs":900000,"requireReal":false}`);return h.digest('hex');
}
function main(){
 const role=process.argv[2];assert.ok(['up-9000','recovery-up-100'].includes(role));
 delete process.env.V6_OPTIONAL_RESEARCH_FILE;
 const spec={id:role,direction:'up',n:role==='up-9000'?9000:100,requireReal:false};
 emit('started',{case:spec,virtualNow:NOW,barsPerStock:61,source:'simulated',optionalResearchFileUnset:!('V6_OPTIONAL_RESEARCH_FILE' in process.env),node:process.version,execArgv:process.execArgv});
 const before=implementation();emit('implementation-before',{implementation:before});
 const start=performance.now(),{stocks,identity}=stocksFor(spec);
 assert.equal(identity.distinctBarObjects,spec.n*61);assert.equal(identity.sharedBarObjects,false);
 const fingerprint=inputHash(stocks);
 emit('input-ready',{identity,inputFingerprint:fingerprint,firstSymbol:stocks[0].symbol,lastSymbol:stocks.at(-1).symbol,buildAndHashElapsedMs:performance.now()-start});
 const {scanUniverse}=require(path.join(ROOT,'V6_BO/src/strategy/universe-scanner'));
 emit('scan-started');const scanStart=performance.now();
 const scan=scanUniverse({stocks,now:NOW,maxAgeMs:900000,requireReal:false});
 const scanElapsedMs=performance.now()-scanStart;
 emit('scan-returned',{scanElapsedMs,total:scan.total,eligible:scan.eligible,rejected:scan.rejected});
 const projected=project(scan);
 const projectionFingerprint=digest(projected.projection),after=implementation();
 assert.equal(after.fingerprint,before.fingerprint,'source changed during isolated child');
 assert.equal(projected.counts.total,spec.n);
 emit('completed',{case:spec,inputIdentity:identity,inputFingerprint:fingerprint,projectionFingerprint,
  counts:projected.counts,scanElapsedMs,implementationBefore:before,implementationAfter:after,
  canTrade:false,canNotify:false,classification:'synthetic-scan-only-not-historical-market'});
}
try{main();}catch(error){emit('caught-error',{name:error.name,message:error.message});console.error(error.stack);process.exitCode=1;}
