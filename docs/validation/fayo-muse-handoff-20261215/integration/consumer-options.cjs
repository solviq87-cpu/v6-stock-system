'use strict';
// Use the documented card parameters and the original 55 second research timeout.
const root=process.cwd()+'/V6_BO/';
const {createFixture}=require(root+'tests/helpers/v6-studio-fixture.js');
const tests=[['view','/api/decision-sector-context?date=2026-12-15'],['edit','/api/decision-sector-context?date=2026-12-15'],
 ['edit','/api/research/paper-account?accountId=local_test'],
 ['edit','/api/research/automatic-evidence?symbol=600000']];
(async()=>{
 const {createClient}=await import(root+'public/nova/client.js');
 const f=await createFixture({count:4,barEndAtLatestSession:true});
 const receipts=[];
 try{
  globalThis.location={origin:'http://127.0.0.1:'+f.port};
  for(const [role,url] of tests){
   const {api}=createClient({getToken:()=>role==='edit'?f.token:f.viewerToken});
   const start=Date.now();
   const row={url,role};
   try {
    const x=await api(url,url.includes("automatic-evidence")?{timeoutMs:55000}:{});row.ok=true;row.keys=Object.keys(x);row.flowAvailable=Object.hasOwn(x,'flow')?x.flow!=null:undefined;
    if(x.canSeePaper!==undefined)row.canSeePaper=x.canSeePaper;
   } catch(e){row.ok=false;row.http=e.status??null;row.errorType=e.name;row.keys=Object.keys(e.body||{})}
   row.elapsedMs=Date.now()-start;receipts.push(row);
  }
 } finally{await f.close()}
 console.log(JSON.stringify(receipts,null,2));
})().catch(e=>{console.error(e.name);process.exitCode=1});
