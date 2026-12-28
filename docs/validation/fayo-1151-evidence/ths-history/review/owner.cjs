'use strict';
// Run the exact server setup, saved-role epoch and dispatch paths. No full
// service, network, owner account, mutable settings or real credential.
const cp=require('node:child_process'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const base=path.resolve(process.env.REVIEW_ROOT||'base/V6_BO');
if(process.argv.length===2){
 const probe=async(scope,mode)=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'switch-'));
  try{
   const out=await require('node:util').promisify(cp.execFile)(process.execPath,[__filename,scope,mode,dir],{timeout:20000});
   return JSON.parse(out.stdout);
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
 };
 (async()=>{
  const rows=[];
  for(const mode of ['active','demotion','demotion-return']){
   const q=await Promise.all(['history','prices','auction'].map(scope=>probe(scope,mode)));
   for(const r of q){console.log(JSON.stringify(r));rows.push(r);}
  }
  if(!rows.every(r=>r.passed))process.exitCode=1;
 })();
}else{
 const [,,scope,mode,dir]=process.argv;
 const day='2026-12-24',start=Date.parse(day+'T'+({history:'18:00',prices:'10:00',auction:'09:27'})[scope]+':00+08:00');
 const initial=performance.now();Date.now=()=>start+Math.floor(performance.now()-initial);
 const code='600519',grant=path.join(dir,'grant.json'),file=path.join(dir,'close.json');
 fs.writeFileSync(grant,JSON.stringify({schemaVersion:1,zeroCostOnly:true,validFrom:start-1,validUntil:start+50000,maxRequests:2,remainingRequests:2,scopes:['history','prices','auction'],codes:[code],last:{}}),{mode:0o600});
 fs.writeFileSync(file,JSON.stringify({format:1,state:{history:[],sources:[],referenceDay:day,phase:'partial',lastAttemptAt:start-1000,nextRetryAt:start+600000,closeWatch:{day,knownAt:start-1000,complete:true,items:[{code,mainInflow:1}]}}}),{mode:0o600});
 Object.assign(process.env,{V6_MARKET_REQUEST_STATE_DIR:path.join(dir,'state'),HITHINK_FINANCE_ENABLED:'1',HITHINK_FINANCE_API_KEY:'ephemeral-local-credential',FAYO_HITHINK_CODES:code,FAYO_HITHINK_BUDGET_FILE:grant,V6_MARKET_RECOVERY_FILE:file});
 const requireHere=require('node:module').createRequire(path.join(base,'server.js'));
 let attempted=0,ordinary=0;
 globalThis.fetch=async (url,opts)=>{assert.equal(new URL(url).hostname,'fuyao.aicubes.cn');attempted++;return Response.json({code:0,data:null});};
 const source=fs.readFileSync(path.join(base,'server.js'),'utf8');
 const cut=(a,b)=>{const start=source.indexOf(a),end=source.indexOf(b,start);assert.ok(start>0&&end>start);return source.slice(start,end)};
 const parts=[
  cut('const saveCfg = () => {','// ================= 法定节假日'),
  cut('const MARKET_HOLIDAYS = new Set([','// 存量迁移执行点'),
  cut('const isReplica = () => S.config?.pushRole', '\n'),
  cut('function marketDisplaySession(now=Date.now()) {','function sessionAuctionDisplay('),
  cut('function centerEvidenceEnabled(){','let decisionEvidenceRuntime'),
  cut('let shortlineSourceReader,shortlinePressureReader,publicMarketRecovery','const readDrawerMinutes='),
  cut('const readMarketSource = require(', 'async function refreshLimitReviewEvidence(')
 ];
 const fingerprint=require('node:crypto').createHash('sha256').update(parts.join('\n')).digest('hex');
 const store={persist:()=>1};
 const S={config:{pushRole:'primary'},stocks:[]};
 requireHere('./src/research/public-history-fallback').fetchResearchHistory=async()=>{ordinary++;return {status:'unavailable',stock:null}};
 const details=requireHere('./src/research/close-stock-details');
 details.fetchCloseFlow=async()=>null;
 const {marketRequests}=requireHere('./src/core/market-request-governor');
 const {noticeAuthorityVersion}=requireHere('./src/research/shortline-notice-scheduler');
 const setup=new Function('require','__dirname','fs','path','S','userConfigStore','latestResearchClose',"'use strict';\n"+parts.join('\n')+'\nreturn {saveCfg,marketRecovery,hithinkCandidate};');
 const server=setup(requireHere,base,fs,path,S,store,()=>day);
 (async()=>{
  const slot='https://fuyao.aicubes.cn/api/a-share/prices/snapshot';
  let release;const blocker=marketRequests.run(slot,()=>new Promise(resolve=>{release=resolve}));
  const prior=noticeAuthorityVersion();
  const job=scope==='history'?server.marketRecovery().tick():server.hithinkCandidate.tick();
  await new Promise(r=>setImmediate(r));
  const {queued,active}=marketRequests.state(slot);
  assert.equal(active,1);assert.equal(queued,1);
  if(mode!=='active'){S.config.pushRole='replica';assert.equal(server.saveCfg(),true);}
  if(mode==='demotion-return'){S.config.pushRole='primary';assert.equal(server.saveCfg(),true);}
  const delta=noticeAuthorityVersion()-prior;
  release();await Promise.all([job,blocker]);
  while(marketRequests.state(slot).queued||marketRequests.state(slot).active)await new Promise(r=>setTimeout(r,10));
  const remaining=JSON.parse(fs.readFileSync(grant)).remainingRequests;
  const expected=mode==='active'?1:0;
  const passed=delta===(mode==='active'?0:1)&&attempted===expected&&remaining===2-expected&&ordinary===(scope==='history'?1:0);
  console.log(JSON.stringify({scope,mode,active,queued,finalRole:S.config.pushRole,epochIncrement:delta,ordinary,attempted,remaining,passed,serverSnippetSha256:fingerprint}));
 })();
}
