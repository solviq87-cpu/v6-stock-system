'use strict';
// Occupy the actual governor namespace without a wire call, then rotate only
// a local test credential during the queue wait. Do not mock a reservation.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),cp=require('node:child_process'),assert=require('node:assert/strict');
const base=path.resolve(process.env.REVIEW_ROOT||'base/V6_BO');
const core=file=>path.join(base,'src/core',file);
if(process.argv.length===2){
 const run=async (scope,scenario)=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pending-'));
  try{
   const result=await require('node:util').promisify(cp.execFile)(process.execPath,[__filename,scope,scenario,dir]);
   return JSON.parse(result.stdout);
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
 };
 (async()=>{
  let all=[];
  for(const event of ['stable','key-change','route-disabled']){
   const group=await Promise.all(['history','prices','auction'].map(scope=>run(scope,event)));
   all=all.concat(group);
   for(const r of group)console.log(JSON.stringify(r));
  }
  const outcomes=all.filter(q=>!q.passed);
  console.error(JSON.stringify({total:all.length,failed:outcomes.length}));if(outcomes.length)process.exitCode=1;
 })();
}else{
 const [, ,scope,scenario,dir]=process.argv;
 const at=Date.parse('2026-12-24T'+({history:'16:26',prices:'10:15',auction:'09:26'})[scope]+':00+08:00');
 const file=path.join(dir,'budget.json'),symbol='600519',keydir=path.join(dir,'hithink-finance'),key=path.join(keydir,'credentials.env');
 fs.mkdirSync(keydir,{mode:0o700});
 fs.writeFileSync(key,'HITHINK_FINANCE_API_KEY=fixture-key-1\n',{mode:0o600});
 fs.writeFileSync(file,JSON.stringify({schemaVersion:1,zeroCostOnly:true,validFrom:at-5000,validUntil:at+60000,maxRequests:2,remainingRequests:2,scopes:['history','prices','auction'],codes:[symbol],last:{}}),{mode:0o600});
 assert.equal(process.env.HITHINK_FINANCE_API_KEY,undefined);
 Object.assign(process.env,{V6_MARKET_REQUEST_STATE_DIR:path.join(dir,'state'),FAYO_HITHINK_CODES:symbol,FAYO_HITHINK_BUDGET_FILE:file,HITHINK_FINANCE_ENABLED:'1',XDG_CONFIG_HOME:dir});
 let sends=0,usedRotatedKey=false;
 globalThis.fetch=async (url,opts)=>{sends++;usedRotatedKey=opts.headers['X-api-key']==='fixture-key-2';return Response.json({code:0,data:null})};
 const {fetchCloseFlags}=require(path.join(base,'src/research/close-stock-details'));
 const {createMarketSourceCadence}=require(core('market-source-cadence'));
 const {createHithinkCandidate}=require(core('hithink-candidate'));
 const {marketRequests}=require(core('market-request-governor'));
 const slot='https://fuyao.aicubes.cn/api/a-share/prices/snapshot';
 const clock=()=>at;
 (async()=>{
  let release;
  const blocker=marketRequests.run(slot,()=>new Promise(resolve=>{release=resolve}));
  const work=scope==='history'?fetchCloseFlags(symbol,'2026-12-24',{clock,history:async()=>({status:'unavailable',stock:null})}):
   createHithinkCandidate({session:t=>({day:'20261224',openDay:true,trading:true,minute:Math.floor((t+28800000)/60000)%1440}),primary:()=>true,stocks:()=>[],clock,cadence:createMarketSourceCadence(clock)}).tick();
  await new Promise(resolve=>setImmediate(resolve));
  const {active,queued}=marketRequests.state(slot);assert.equal(active,1);assert.equal(queued,1);
  if(scenario==='key-change')cp.execFileSync(process.execPath,['-e',"const f=require('node:fs'),p=process.argv[1];f.writeFileSync(p+'.next','HITHINK_FINANCE_API_KEY=fixture-key-2',{mode:0o600});f.renameSync(p+'.next',p)",key]);
  if(scenario==='route-disabled'){
   if(scope==='history')delete process.env.HITHINK_FINANCE_ENABLED;
   else delete process.env.FAYO_HITHINK_CODES;
  }
  release();await Promise.all([work,blocker]);
  const remaining=JSON.parse(fs.readFileSync(file)).remainingRequests;
  const expected=scenario==='stable'?1:0;
  console.log(JSON.stringify({scope,scenario,active,queued,usedRotatedKey,sends,expected,remaining,passed:sends===expected&&remaining===2-expected}));
 })();
}
