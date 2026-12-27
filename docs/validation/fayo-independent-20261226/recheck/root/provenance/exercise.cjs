'use strict';
// Use only an isolated working directory. No real feeds, approved trades, or rollout.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const requireV6=require('node:module').createRequire(path.resolve('server.js'));
const {makeScenario,read,at,T}=requireV6('./tests/helpers/fayo-forward-fixture.cjs');
const {adaptAuthorizedHistory}=requireV6('./src/core/factor-authorized-market-bridge');
const {runOnce}=requireV6('./scripts/factor-eod-capture');
const hash=x=>require('node:crypto').createHash('sha256').update(fs.readFileSync(x)).digest('hex');
const save=(p,data)=>fs.writeFileSync(p,JSON.stringify(data),{mode:0o600});
const c=at(T,'15:00:00'),h=at(T,'16:03:00'),p=at(T,'16:01:15'),f=at(T,'16:01:00');
const late={priceKnownAt:h+1,amountKnownAt:h+1,revisedAt:h+1,sourceTimestamp:h+1,quoteAt:h+1};
const tests=[];
const add=(k,path,props,positive=false,group='declaration')=>tests.push({k,path,props,positive,group});
for(const [key,value] of Object.entries(late))add('history','stocks.0.bars.44',{[key]:value});
for(const key of ['knownAt','firstKnownAt','availableAt','receivedAt','recordedAt','retrievedAt','observedAt','firstObservedAt'])add('history','stocks.0.bars.44',{[key]:c-1});
for(const key of ['final','complete','closed','isClosed'])add('history','stocks.0.bars.44',{[key]:false});
add('history','stocks.0.bars.44',{readOnlyBackup:true});
add('history','stocks.0.bars.44',{priceBasis:'adjusted'});
add('history','stocks.0.bars.44',{knownAt:new Date(h).toISOString().replace('.000Z','.000001Z')});
add('history','stocks.0.bars.44',{receivedAt:h,recordedAt:h-1},false,'ordering');
add('history','stocks.0.bars.44',{knownAt:c,observedAt:h,receivedAt:h,recordedAt:h,sourceTimestamp:null,quoteAt:null,firstObservedAt:c,closed:true,final:true},true);
add('history','stocks.0.bars.44',{quoteAt:c-120000,sourceTimestamp:c-120000},true);
add('history','stocks.0.bars.44',{knownAt:new Date(h).toISOString(),publishedAt:c},true);
add('picks','items.0.hit.0',{priceKnownAt:p+1});
add('picks','items.0.hit.0',{amountKnownAt:p+1});
add('picks','items.0.hit.0',{revisedAt:p+1});
add('picks','items.0.hit.0',{quoteAt:p+1});
add('picks','items.0.hit.0',{firstKnownAt:p,priceKnownAt:p,quoteAt:p,amountKnownAt:p},true);
add('picks','items.0',{receivedAt:p,recordedAt:p-1},false,'ordering');
add('factors','rows.0.industryEvidence',{revisedAt:f+1});
add('factors','rows.0.feed',{sourceTimestamp:f+1});
add('factors','rows.0.feed',{priceKnownAt:f+1});
add('factors','rows.0.feed',{factorsPublishedAt:f+1});
add('factors','rows.0.feed',{priceKnownAt:f,receivedAt:f,recordedAt:f},true);
add('factors','rows.0.industryEvidence',{publishedAt:c-86400000,revisedAt:f},true);
add('factors','rows.0.feed',{revisedAt:c-86400000,receivedAt:f,recordedAt:f},true);
add('factors','rows.0.factorEvidence.sectorHeatScore',{priceKnownAt:f+1});
add('factors','rows.0.industryEvidence',{researchOnly:false});
const directoryList=p=>fs.existsSync(p)?fs.readdirSync(p).sort():[];
const mode=process.argv[3]||'all';
assert.ok(['all','input','direct'].includes(mode));
(async()=>{
 const out=[];
 for(const test of tests){
  const s=makeScenario({root:process.cwd()});
  try{
   const {k,path:spec,props,positive,group}=test;
   const {now,history}=s.prepare(0);
   const {cycle}=s,dir=path.join(s.dir,'standalone');
   const original=cycle[k+'File'];
   const change=m=>Object.assign(spec.split('.').reduce((a,j)=>a[j],m),props);
   const raw=read(original);change(raw);save(original,raw);
   const market=adaptAuthorizedHistory(history,{now});
   if(k==='history')change(market);
   const row={kind:k,field:spec,keys:Object.keys(props),positive,group};
   if(mode!=='input'){
    save(cycle.marketFile,market);
    try{
     const d=runOnce({picksFile:cycle.picksFile,marketFile:cycle.marketFile,factorFile:cycle.factorsFile,outputDir:dir,now});
     assert.equal(d.status,'new-frozen-evidence');assert.equal(d.canTrade,false);assert.equal(d.productionWeightsChanged,false);
     row.direct=true;
    }catch(e){if(e.code==='ERR_ASSERTION'||!(e instanceof Error))throw e;row.direct=false;row.directReason=e.message.slice(0,64);}
    row.directArtifacts=directoryList(dir).length;
    assert.equal(row.directArtifacts,row.direct?3:0);
    fs.unlinkSync(cycle.marketFile);
   }
   if(mode!=='direct'){
    try{row.status=(await s.apply(now))?.status||'missing-status';}
    catch(e){if(e.code==='ERR_ASSERTION'||!(e instanceof Error))throw e;row.status='refused-before-capture';}
    row.agent=s.captures().length===1;
    row.agentArtifacts=directoryList(cycle.captureDir).filter(x=>/^(cohort|features|receipt)-.*\.json$/.test(x)).length;
    assert.equal(row.agentArtifacts,row.agent?3:0);
    if(row.agent)assert.equal(read(s.receiptFile).canTrade,false);
   }
   out.push(row);
  }finally{s.cleanup();}
 }
 const counts={positive:out.filter(x=>x.positive).length,negative:out.filter(x=>!x.positive).length};
 for(const k of ['direct','agent'])if(k in out[0]){
  counts[k+'InvalidAccepted']=out.filter(x=>!x.positive&&x[k]).length;
  counts[k+'ValidAccepted']=out.filter(x=>x.positive&&x[k]).length;
 }
 const files=['src/core/factor-forward-progress.js','src/core/factor-evidence-capture.js','src/core/factor-authorized-market-bridge.js','src/core/factor-capture-provenance.js','scripts/factor-eod-capture.js','tests/helpers/fayo-forward-fixture.cjs'].filter(x=>fs.existsSync(x));
 fs.writeFileSync(process.argv[2],JSON.stringify({date:T,node:process.version,scope:'synthetic isolated forward inputs, no observations or promotions',files:Object.fromEntries(files.map(p=>[p,hash(p)])),counts,results:out},null,1)+'\n');
 console.log(counts);
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
