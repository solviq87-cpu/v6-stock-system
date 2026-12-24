'use strict';
// MD09: local transport only. Real singleton spacing, circuit clock and OS processes.
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs');
const {once}=require('node:events');
const history='https://web.ifzq.gtimg.cn/appstock/app/fqkline/get';
const quote='https://qt.gtimg.cn/q=sh600000';
async function worker(port,kind){
 const {marketRequests:g}=require('../src/core/market-request-governor');
 const target=kind==='quote'?quote:history;
 let sent=false;
 const result=kind==='observe'?null:await g.run(target,async receipt=>{
  sent=true;
  receipt.fetchStart();
  const r=await fetch('http://127.0.0.1:'+Number(port)+'/'+kind,{redirect:'error'});
  receipt.fetchStatus(r.status);
  await r.text();
  if(!r.ok)throw Error(String(r.status));
  return r.status;
 }).catch(e=>e.restrictionOrigin||e.message);
 const {failures,openings,recoveries,resumeAt}=g.measure(target).historyCircuit;
 console.log(JSON.stringify({at:Date.now(),kind,sent,result,failures,openings,recoveries,resumeAt}));
}
async function run(){
 const dir=fs.mkdtempSync(require('node:os').tmpdir()+'/circuit-');
 const calls=[],rows=[];
 let finish,signal;
 const probing=new Promise(resolve=>{signal=resolve;});
 const server=http.createServer((req,res)=>{
  calls.push(req.url);
  if(req.url==='/probe'){finish=()=>res.end();signal();return;}
  res.statusCode=req.url==='/fail'?503:200;
  res.end();
 });
 try{
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  async function child(kind){
   const {stdout}=await require('node:util').promisify(require('node:child_process').execFile)(
    process.execPath,[__filename,server.address().port,kind],
    {timeout:12000,env:{...process.env,V6_MARKET_REQUEST_STATE_DIR:dir}});
   const r=JSON.parse(stdout);rows.push(r);return r;
  }
  for(let n=1;n<=3;n++){
   const row=await child('fail');
   assert.equal(row.result,'503');assert.equal(row.failures,n);
  }
  const until=rows[2].resumeAt;
  assert.equal((await child('observe')).resumeAt,until);
  assert.equal(rows[2].openings,1);
  assert.equal((await child('early')).result,'transport-circuit');
  assert.equal((await child('quote')).result,200);
  await new Promise(resolve=>setTimeout(resolve,until-Date.now()+30));
  const pending=child('probe');
  await Promise.race([probing,pending.then(()=>assert.fail('missing probe'))]);
  try{assert.equal((await child('second')).result,'transport-circuit');}
  finally{finish();}
  assert.equal((await pending).recoveries,1);
  const final=await child('after');
  assert.equal(final.result,200);assert.equal(final.resumeAt,null);
  assert.equal(final.failures,0);assert.equal(final.recoveries,1);
  assert.deepEqual(calls,['/fail','/fail','/fail','/quote','/probe','/after']);
  console.log(JSON.stringify({mode:'loopback-only',calls,rows},null,2));
 }finally{server.close();fs.rmSync(dir,{recursive:true,force:true});}
}
(process.argv[2]?worker(...process.argv.slice(2)):run()).catch(e=>{console.error(e);process.exitCode=1;});
