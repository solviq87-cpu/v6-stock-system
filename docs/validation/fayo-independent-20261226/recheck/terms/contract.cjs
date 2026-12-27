// Offline checks of numerical limits and lineage. No login, HTTP or external call.
const fs=require('fs'),path=require('path'),assert=require('assert/strict'),crypto=require('crypto'),os=require('os');
const repo=path.resolve(process.argv[2]),core=path.join(repo,'V6_BO/src/core');
assert.deepEqual(fs.readFileSync('/proc/net/dev','utf8').trim().split('\n').slice(2).map(x=>x.split(':')[0].trim()),['lo']);
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'quota-local-'));
process.env.V6_MARKET_REQUEST_STATE_DIR=dir;
const sha=p=>crypto.createHash('sha256').update(fs.readFileSync(path.join(core,p))).digest('hex');
async function main(){
 const {createMarketRequestGovernor}=require(core+'/market-request-governor');
 const {registeredSourceRows,resolveEvidenceUpstream,validateRegistry}=require(core+'/data-source-lineage');
 const {REFRESH_LAYERS,SOURCE_CADENCE_MS}=require(core+'/refresh-cadence');
 const {reserveIfindCells}=require(core+'/ifind-free-budget');
 const {createBudgetedIfindQuote}=require(core+'/ifind-stock-quote');
 const now=Date.parse('2026-12-22T01:40:50.440Z');
 const rates=[];
 for(const [http,hdr,blocked] of [[429,'4',60000],[429,'121',121000],[403,'5',900000],[403,'960',960000]]){
  const g=createMarketRequestGovernor({now:()=>now});
  let stopped=false;
  try{g.checkResponse('https://qt.gtimg.cn/',http,{'retry-after':hdr});}
  catch(e){stopped=e.code==='MARKET_RESTRICTED'&&e.resumeAt===now+blocked;}
  assert(stopped);
  const alias=g.state('https://web.ifzq.gtimg.cn/'),other=g.state('https://hq.sinajs.cn/');
  assert.equal(alias.cooldownLeftMs,blocked);assert.equal(other.cooldownLeftMs,0);
  rates.push({simulatedStatus:http,retryAfterSec:Number(hdr),sameFamilyHoldMs:alias.cooldownLeftMs,unrelatedFamilyHoldMs:other.cooldownLeftMs});
 }
 const governed=createMarketRequestGovernor();
 const hosts=Object.fromEntries(['push2.eastmoney.com','push2his.eastmoney.com','push2ex.eastmoney.com','qt.gtimg.cn','web.ifzq.gtimg.cn','hq.sinajs.cn','finance.sina.com.cn','quantapi.51ifind.com','www.10jqka.com.cn','fuyao.aicubes.cn','api.zizizaizai.com','www.szse.cn','www.sse.com.cn','www.bse.cn'].map(host=>[host,governed.state('https://'+host+'/').provider]));
 const r=validateRegistry();assert.equal(r.routeCount,126);
 const unresolved=registeredSourceRows().filter(x=>!resolveEvidenceUpstream(x.id).ok).map(x=>x.id);
 assert.equal(r.underlyingProvidersVerified,0);assert.equal(r.authorizedLiveFeedsVerified,0);
 const file=path.join(dir,'controlled.json');
 const reserve=t=>reserveIfindCells(file,t||now),make=(n,month='2026-12')=>fs.writeFileSync(file,JSON.stringify({schemaVersion:1,month,remainingCells:n}),{mode:0o600});
 const read=()=>JSON.parse(fs.readFileSync(file)).remainingCells;
 const missing=reserve();assert(!fs.existsSync(file));
 make(8);const first=reserve(),afterOne=read(),second=reserve(),afterTwo=read(),third=reserve();
 make(3000001);const aboveCap=reserve();
 make(8,'2026-11');const prior=reserve(),balance=read();
 assert.deepEqual([missing,first,afterOne,second,afterTwo,third,aboveCap,prior,balance],[false,true,4,true,0,false,false,false,8]);
 let calls=0;
 const absent=await createBudgetedIfindQuote({env:{},fetchImpl:async()=>{calls++;throw Error('unexpected external path');}})('600519',{clock:()=>now});
 assert.equal(calls,0);assert.equal(absent.requestAttempted,false);
 const hashes=Object.fromEntries(['market-request-governor.js','data-source-lineage.js','refresh-cadence.js','ifind-free-budget.js','ifind-stock-quote.js','itick-stock-quote.js','source-commercial-evidence.js','market-source-cadence.js'].map(p=>[p,sha(p)]));
 console.log(JSON.stringify({node:process.version,hashes,routeCount:r.routeCount,upstreamGroupCount:r.claimedUpstreamGroups,unresolved,underlyingProvidersVerified:r.underlyingProvidersVerified,authorizedLiveFeedsVerified:r.authorizedLiveFeedsVerified,hosts,layers:REFRESH_LAYERS,cadence:SOURCE_CADENCE_MS,rates,ifind:{absentReason:absent.reason,absentCalls:calls,testCells:8,missing,first,afterOne,second,afterTwo,third,aboveCap,prior,balance},scope:'Default local policy and controlled inputs only. Attributed to an actual request only if the caller uses this governor. No permission, numerical provider quota, bill, real account or paid adapter was tested.'},null,2));
}
main().finally(()=>fs.rmSync(dir,{recursive:true,force:true}));
