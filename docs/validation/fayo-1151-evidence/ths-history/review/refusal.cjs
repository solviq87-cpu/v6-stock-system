'use strict';
const cp=require('node:child_process'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const base=path.resolve(process.env.REVIEW_ROOT||'base/V6_BO');
if(process.argv.length===2){
 const result=[];
 for(const test of ['ordinary','rollback','http-error','service-unavailable']){
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'refusal-'));
  try{
   const r=JSON.parse(cp.execFileSync(process.execPath,[__filename,folder,test]));
   console.log(JSON.stringify(r));result.push(r);
  }finally{fs.rmSync(folder,{recursive:true,force:true});}
 }
 if(result.some(r=>!r.passed))process.exitCode=1;
}else{
 const [,,dir,test]=process.argv;
 const file=path.join(dir,'grant.json'),day='2026-12-24',code='600519';
 let now=Date.parse(day+'T17:15:00+08:00');
 const funding={schemaVersion:1,zeroCostOnly:true,validFrom:now-10000,validUntil:now+86400000,maxRequests:2,remainingRequests:2,scopes:['history','prices'],codes:[code],last:{}};
 fs.writeFileSync(file,JSON.stringify(funding),{mode:0o600});
 Object.assign(process.env,{V6_MARKET_REQUEST_STATE_DIR:path.join(dir,'queue'),HITHINK_FINANCE_API_KEY:'local-placeholder',HITHINK_FINANCE_ENABLED:'1',FAYO_HITHINK_BUDGET_FILE:file});
 const denial=test!=='service-unavailable';let count=0;
 globalThis.fetch=async(url,opts)=>{
  count++;
  if(test==='rollback')now-=1;
  return Response.json({code:denial?2004:5001},{status:['http-error','service-unavailable'].includes(test)?503:200});
 };
 const {fetchCloseFlags}=require(path.join(base,'src/research/close-stock-details'));
 (async()=>{
  const out=await fetchCloseFlags(code,day,{clock:()=>now,history:async()=>({status:'unavailable',stock:null})});
  const stopped=fs.existsSync(file+'.stopped'),remaining=JSON.parse(fs.readFileSync(file)).remainingRequests;
  const nextProcessWouldAllow=cp.execFileSync(process.execPath,['-e',"const [p,file,now,code]=process.argv.slice(1);console.log(require(p).reserveHithink(file,+now,'prices',[code]))",path.join(base,'src/core/hithink-free-budget'),file,String(now+61000),code],{encoding:'utf8'}).trim()==='true';
  const result={test,attempts:count,returnedNoMarketData:out===null,stopped,remaining,nextProcessWouldAllow,passed:!out&&remaining===1&&count===1&&stopped===denial&&nextProcessWouldAllow!==denial};
  console.log(JSON.stringify(result));
 })();
}
