'use strict';
// Only the two incomplete queries and the three 5 s reads need the actual Nova client.
const root=process.cwd()+'/V6_BO/';
const {createFixture}=require(root+'tests/helpers/v6-studio-fixture.js');
const tests=[['view','/api/kline-marks?code=600000'],['edit','/api/kline-marks?code=600000'],
  ['edit','/api/research/stock-observations?symbol=600000&provider=eastmoney'],
  ['edit','/api/signals/evidence?code=600000&date=2026-12-15'],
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
    const x=await api(url);row.ok=true;row.keys=Object.keys(x);row.flowAvailable=Object.hasOwn(x,'flow')?x.flow!=null:undefined;
    if(x.canSeePaper!==undefined)row.canSeePaper=x.canSeePaper;
   } catch(e){row.ok=false;row.http=e.status??null;row.errorType=e.name;row.keys=Object.keys(e.body||{})}
   row.elapsedMs=Date.now()-start;receipts.push(row);
  }
 } finally{await f.close()}
 console.log(JSON.stringify(receipts,null,2));
})().catch(e=>{console.error(e.name);process.exitCode=1});
