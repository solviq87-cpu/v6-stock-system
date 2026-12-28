'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{createRequire}=require('node:module');
const source=path.resolve(process.argv[2]||process.cwd()),file=path.join(source,'tests/fayo-f493-risk-notice-authority.test.js');
const req=createRequire(file),test=fs.readFileSync(file,'utf8'),code=test.slice(0,test.indexOf("test('F49.3 actual single-account"));
async function main(){
 const outcomes=[];
 for(const phase of ['original','no-injection','no-owner','wrong-version','revoke','stale-event','missing-identity-field','malformed']){
  let revision=1,cleanup=[],eventAt;
  const current=(event,{now})=>phase==='no-owner'?null:phase==='malformed'?true:{
    schemaVersion:1,systemId:'isolated',principalId:'isolated-owner',configRevision:revision,channelRevision:revision,identityRevision:1,
    channelDigest:phase==='missing-identity-field'?null:'a'.repeat(64),validFrom:phase==='stale-event'?now+1:1};
  const obtain=mod=>{
   if(mod!=='../src/server/risk-workbench-runtime')return req(mod);
   const original=req(mod);
   return {createRiskWorkbenchRuntime:opts=>original.createRiskWorkbenchRuntime({...opts,readDeliveryIdentity:phase==='no-injection'?undefined:current})};
  };
  try{
   const h=new Function('require',code+';return setup;')(obtain)({after:fn=>cleanup.push(fn)});
   const work=h.runtime.tick();
   if(phase==='wrong-version')revision++;
   if(phase==='revoke')req('../src/research/shortline-notice-scheduler').revokeNoticeAuthority();
   await work;
   const queue=h.queued.filter(r=>r.message.includes('总仓位')||r.message.includes('总敞口')),n=queue.length;
   const permitted=queue.filter(r=>r.options.beforeSend().ok).length;
   const ok=phase==='original'?n===1&&permitted===1:n===0&&permitted===0;
   console.log(JSON.stringify({phase,queued:n,permitted,ok}));outcomes.push(ok);
  }finally{for(const f of cleanup)f();}
 }
 assert.ok(outcomes.every(Boolean));
}
main().catch(e=>{console.error(e.name,e.code||'error');process.exitCode=1;});
