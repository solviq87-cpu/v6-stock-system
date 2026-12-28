 'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const root=path.join(__dirname,'..'),server=fs.readFileSync(path.join(root,'server.js'),'utf8');
const frontend=fs.readFileSync(path.join(root,'public/assets/research-workbench.js'),'utf8');
let count=0;const ok=(v,m)=>{assert.ok(v,m);count++};
const marker="  // Research endpoints never accept unbounded JSON";
const start=server.indexOf(marker),end=server.indexOf('  // ---------------- 我的持仓（私密）',start);
ok(start>0&&end>start,'research routes found');
const block=server.slice(start,end);
const {validateUpload:V6ValidateResearchUpload}=require('../src/strategy/research-upload-validator');
const savedScans=[];
const context={V6ValidateResearchUpload,Buffer,Date,JSON,process:{env:{}},__dirname:root,
 S:{klines:new Map()},_klineAt:new Map(),V6DiskCache:{list:()=>[],store:()=>({}),read:()=>({})},
 stockObservationOptions:()=>({workspaceRoot:'isolated'}),
 isEditorReq:req=>req.role==='edit',
 require:id=>{
  if(id==='./src/server/research-workspace-job')return {runWorkspaceJob:async (job,{authorize})=>{
   assert.equal(job.action,'research-input');assert.equal(authorize(),true);
   assert.equal(job.workspaceRoot,'isolated');
   if(job.operation==='scan')savedScans.push({provenance:job.metadata.provenance});
   return {ok:true,...job.metadata,result:job.operation==='scan'?{total:1,items:[]}:{equity:[],metrics:{}}};
  }};
  return require('node:module').createRequire(path.join(root,'server.js'))(id);
 },
 requireEditor:(res,tok,req)=>{if(req.role==='edit')return true;res.out={ok:false,locked:true,readOnly:true};return false;},
 json:(res,obj)=>{res.out=obj;return obj;}};
vm.createContext(context);
const run=async (route,role='edit',method='POST',body='{}')=>{
 const req={method,role,__tok:role==='edit'?'developer-token':''},res={writeHead(){},end(raw){this.out=JSON.parse(raw);}};
 const script=`(function(req,res,p,body){${block}})`;
 await vm.runInContext(script,context)(req,res,route,body);
 return res.out;
};
async function verify(){
ok((await run('/api/research/capabilities','read','GET')).locked,'read denied capability');
ok((await run('/api/research/capabilities','edit','GET')).ok,'editor capability');
ok((await run('/api/research/capabilities','edit','POST')).ok===false,'capability GET only');
const bars=Array.from({length:30},(_,i)=>({open:10,high:11,low:9,close:10,volume:1000,date:`2026-01-${String(i+1).padStart(2,'0')}`}));
const stock={symbol:'000001',feed:{source:'imported',timestamp:Date.now()},bars};
const payload=JSON.stringify({stocks:[stock]});
ok((await run('/api/research/scan','read','POST',payload)).locked,'read denied scan');
ok(savedScans.length===0,'denied scan cannot publish workspace history');
ok((await run('/api/research/ledger','read','POST',payload)).locked,'read denied ledger');
ok((await run('/api/research/scan','edit','GET',payload)).ok===false,'scan POST only');
ok((await run('/api/research/scan','edit','POST',payload)).ok,'editor scan');
ok(savedScans.length===1&&savedScans[0].provenance==='user-uploaded-unverified','accepted scan keeps original result and seals research receipt');
ok((await run('/api/research/ledger','edit','POST',payload)).ok,'editor ledger');
ok((await run('/api/research/scan','edit','POST','{')).ok===false,'bad JSON');
ok((await run('/api/research/scan','edit','POST','x'.repeat(2*1024*1024+1))).ok===false,'2MB cap');
ok((await run('/api/research/scan','edit','POST',JSON.stringify({stocks:[{...stock,feed:{source:'eastmoney'}}]}))).ok===false,'provider spoof rejected');
ok((await run('/api/research/scan','edit','POST',JSON.stringify({stocks:[stock,stock]}))).ok===false,'duplicate rejected');
ok((await run('/api/research/scan','edit','POST',JSON.stringify({stocks:[{...stock,bars:bars.slice(0,26)}]}))).ok===false,'short bars rejected');
ok((await run('/api/research/scan','edit','POST',JSON.stringify({stocks:[{...stock,bars:[...bars.slice(0,5),{...bars[5],low:12},...bars.slice(6)]}]}))).ok===false,'bad OHLC rejected');
ok((await run('/api/research/disk-save','read','POST','{}')).locked,'read denied disk save');
ok((await run('/api/research/disk-scan','read','POST','{}')).locked,'read denied disk scan');
ok((await run('/api/research/disk-ledger','read','POST','{}')).locked,'read denied disk ledger');
ok(!frontend.includes("'?token='"),'frontend does not place token in URL');
ok(frontend.includes("'Authorization':'Bearer '"),'frontend bearer header');
ok(server.includes('sessionHeaderToken(req)')&&fs.readFileSync(path.join(root,'src/server/session-header-token.js'),'utf8').includes('headers.authorization'),'server bearer token support uses the shared header-only parser');
console.log('PASS '+count+' route-level authorization and input checks');

}
verify().catch(error=>{console.error(error);process.exitCode=1;});
