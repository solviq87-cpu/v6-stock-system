'use strict';
// Independent, offline, synthetic keys only. Keep the production transport selection,
// native governor, disk writer, flock, candidate clock, and original close entry.
const fs=require('node:fs'), os=require('node:os'), path=require('node:path'), cp=require('node:child_process'), assert=require('node:assert/strict');
const base=path.resolve(process.env.REVIEW_ROOT||'base/V6_BO');
const {scope,event,work}=JSON.parse(process.argv[2]||'{}');
const core=name=>path.join(base,'src/core',name);
const runOne=(scope,event,work)=>JSON.parse(cp.execFileSync(process.execPath,[__filename,JSON.stringify({scope,event,work})],{encoding:'utf8'}));
if(!scope){
 const cases=['active','last-call','expires','clock-back','cross-stop','replaced','renewed','removed','key-changed','role-lost','path-dropped','refused'];
 const results=[];
 for(const channel of ['history','prices','auction'])for(const scenario of cases){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dispatch-'));
  try{
   const result=runOne(channel,scenario,dir);
   process.stdout.write(JSON.stringify(result)+'\n');
   results.push(result);
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
 }
 const failures=results.filter(r=>!r.passed).map(r=>r.scope+'/'+r.event);
 console.error(JSON.stringify({total:results.length,failed:failures.length,failures}));
 if(failures.length)process.exitCode=1;
}else{
 const stock='600519',day='2026-12-24',start=Date.parse(day+'T'+({history:'18:00:00',prices:'10:26:00',auction:'09:27:00'})[scope]+'+08:00');
 let now=start,leader=true;
 const dir=path.join(work,'hithink-finance');
 fs.mkdirSync(dir,{mode:0o700});
 const keyfile=path.join(dir,'credentials.env');
 fs.writeFileSync(keyfile,'HITHINK_FINANCE_API_KEY=ephemeral-local-credential\n',{mode:0o600});
 const file=path.join(work,'allowance.json');
 const grant={schemaVersion:1,zeroCostOnly:true,validFrom:start-1000,validUntil:start+35,maxRequests:event==='last-call'?1:2,remainingRequests:event==='last-call'?1:2,scopes:['history','prices','auction'],codes:[stock],last:{}};
 fs.writeFileSync(file,JSON.stringify(grant),{mode:0o600});
 assert.equal(process.env.HITHINK_FINANCE_API_KEY,undefined);
 Object.assign(process.env,{V6_MARKET_REQUEST_STATE_DIR:path.join(work,'requests'),XDG_CONFIG_HOME:work,HITHINK_FINANCE_ENABLED:'1',FAYO_HITHINK_BUDGET_FILE:file,FAYO_HITHINK_CODES:stock});
 const seen=[];
 globalThis.fetch=async(url,options)=>{
  const u=new URL(url);
  seen.push({expected:u.hostname==='fuyao.aicubes.cn'&&u.pathname.endsWith(scope==='history'?'prices/historical-batch':scope+'/snapshot')&&options.redirect==='manual',correctKey:options.headers['X-api-key']==='ephemeral-local-credential'});
  return Response.json({code:event==='refused'?3001:0,data:null});
 };
 const {fetchCloseFlags}=require(path.join(base,'src/research/close-stock-details'));
 const {createMarketSourceCadence}=require(core('market-source-cadence'));
 const {createHithinkCandidate}=require(core('hithink-candidate'));
 const clock=()=>now;
 // The account guard has closed and the original rename + fsync are complete.
 // Synchronize another process precisely here. Do not mock a grant or bypass flock.
 const oldOpen=fs.openSync,oldClose=fs.closeSync;
 let guard=null,intercepted=0,charged=0,witness=true;
 fs.openSync=function(p,...args){const fd=oldOpen.call(this,p,...args);if(p===file+'.guard')guard=fd;return fd;};
 fs.closeSync=function(fd){
  const isGuard=guard===fd;
  const v=oldClose.call(this,fd);
  if(!isGuard)return v;
  guard=null;
  if(intercepted)return v;
  const g=JSON.parse(fs.readFileSync(file));
  if(g.last[scope+':'+stock]!==start)return v;
  intercepted++;charged=grant.remainingRequests-g.remainingRequests;
  if(event==='expires')now=grant.validUntil;
  if(event==='clock-back')now=start-1;
  if(event==='role-lost')leader=false;
  if(event==='path-dropped')delete process.env.FAYO_HITHINK_BUDGET_FILE;
  if(['cross-stop','replaced','renewed','removed','key-changed'].includes(event)){
   cp.execFileSync(process.execPath,['-e',`
    const [event,file,grant,keyfile,modulePath]=process.argv.slice(1);
    const fs=require('node:fs');
    const change=(p,data)=>{fs.writeFileSync(p+'.next',data,{mode:0o600});fs.renameSync(p+'.next',p)};
    if(event==='cross-stop'){if(!require(modulePath).stopHithink(file))throw Error('stop marker not written');}
    if(event==='removed')fs.unlinkSync(file);
    if(event==='replaced')change(file,JSON.stringify({...JSON.parse(grant),zeroCostOnly:false}));
    if(event==='renewed')change(file,grant);
    if(event==='key-changed')change(keyfile,'HITHINK_FINANCE_API_KEY=rotated-offline-credential');
    `,event,file,JSON.stringify(grant),keyfile,core('hithink-free-budget')]);
   if(event==='cross-stop')witness=fs.existsSync(file+'.stopped');
   if(event==='replaced')witness=JSON.parse(fs.readFileSync(file)).zeroCostOnly===false;
   if(event==='renewed')witness=JSON.parse(fs.readFileSync(file)).remainingRequests===grant.maxRequests;
   if(event==='removed')witness=!fs.existsSync(file);
   if(event==='key-changed')witness=fs.readFileSync(keyfile,'utf8').includes('rotated-');
  }
  return v;
 };
 (async()=>{
  if(scope==='history'){
   await fetchCloseFlags(stock,day,{history:async()=>({status:'unavailable',stock:null}),clock,canUseHithink:()=>leader});
  }else{
   const candidate=createHithinkCandidate({clock,session:t=>({day:day.replaceAll('-',''),openDay:true,trading:true,minute:Math.floor((t+28800000)/60000)%1440}),primary:()=>leader,stocks:()=>[],cadence:createMarketSourceCadence(clock)});
   await candidate.tick();
  }
  fs.openSync=oldOpen;fs.closeSync=oldClose;
  const stopped=fs.existsSync(file+'.stopped');
  const remaining=fs.existsSync(file)?JSON.parse(fs.readFileSync(file)).remainingRequests:null;
  const expected=['active','last-call','refused'].includes(event)?1:0;
  const passed=intercepted===1&&charged===1&&witness&&seen.length===expected&&seen.every(s=>s.expected&&s.correctKey)&&
    (!['refused','cross-stop'].includes(event)||stopped)&&(['replaced','renewed','removed'].includes(event)||remaining===grant.maxRequests-1);
  console.log(JSON.stringify({scope,event,intercepted,charged,witness,sends:seen.length,expected,remaining,stopped,passed}));
 })().catch(e=>{console.error(e.code,e.name);process.exitCode=2});
}
