'use strict';
// Local synthetic adapter. Use from a disconnected loopback-only test namespace.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const at=Date.parse('2026-12-29T13:30:00+08:00'),day='2026-12-29';
function sampleRow(code,now=at,age=2000,extra={}){
 const recent=age<=15000;
 return {code,name:'隔离'+code,price:11.5,pct:1,tradeDate:day,quoteSource:'eastmoney',
    quoteAt:now-age,receivedAt:now,priceBasis:'unadjusted',quoteMode:'public-live-unverified',
    baseAnalysisAllowed:true,quoteFreshness:recent?'recent-unverified':'stale',
    quoteMissingReason:recent?null:'stale',canTrade:recent,canNotify:recent,...extra};
}
function install(dir,day,codes){
 if(process.env.V6_ISOLATED_BOOT_SMOKE!=='1'||process.env.HOST!=='127.0.0.1')throw Error('test only');
 const file=k=>require('path').join(dir,k);
 const roster={day,receivedAt:Date.parse(day+'T09:00:00+08:00'),sha256:'b'.repeat(64),identity:{verifiedMembership:true},
  codes:new Set(codes),names:new Map(codes.map(c=>[c,'隔离'+c]))};
 exchangeRoster.forDay=d=>d===day?roster:null;
 let options,release,stop,job,seen=new Map(),startedAt,invocations=0,onDemand=0;
 em.fetchAllStocks=opts=>new Promise((ok,no)=>{options=opts;release=ok;stop=no;invocations++;});
 em.fetchBatchSnapshot=em.fetchBatchSnapshotTx=async()=>{onDemand++;return [];};
 fs.watch(dir,(evt,k)=>{
  if(k!=='command'||!fs.existsSync(file(k)))return;
  const command=JSON.parse(fs.readFileSync(file(k),'utf8'));
  fs.unlinkSync(file(k));
  async function step(){
   const {op,rows=[],meta={}}=command;
   let invokedAt,returnedAt,receivedWallMs,publishedWallMs;
   if(op==='begin'){
    options=null;startedAt=Date.now();seen=new Map();
    job=refreshAllStocks().then(()=>true,err=>String(err.message));
    await new Promise(resolve=>setImmediate(resolve));
    if(!options)throw Error('no sweep '+await job);
   }
   // Ordinary publication signal, never a quote or an extra data source.
   if(op==='invalidate')sseSendEdit('market',{changed:true});
   if(op==='batch'){
    const timing={provider:'eastmoney',startedAt,receivedAt:Date.now(),attemptEndedAt:Date.now(),
     outcome:'returned',sourceRows:rows.length,page:1,...meta};
    for(const row of rows)seen.set(row.code,row);
    // Performance clock stays real even when advancing the test session.
    receivedWallMs=performance.timeOrigin+performance.now();
    invokedAt=Number(process.hrtime.bigint()/1000n);
    const work=options.onBatch(rows,timing);
    returnedAt=Number(process.hrtime.bigint()/1000n);
    publishedWallMs=performance.timeOrigin+performance.now();
    await work;
   }
   if(op==='complete'){
    const all=rows.length?rows:[...seen.values()];
    options.onPrimary(all,roster,startedAt,Date.now(),'returned');
    release(all);
    if(await job!==true)throw Error('publication '+await job);
   }
   if(op==='fail'){stop(Error('fixture failed'));await job;}
   if(op==='replica')S.config={...S.config,pushRole:'replica'};
   return {invokedAt,returnedAt,receivedWallMs,publishedWallMs,invocations,onDemand,at:Date.now(),active:isContinuousTrading(),replica:isReplica(),
     stockCount:S.stocks.length,stockVersion:S.stocksVersion??null,focusCount:S.lastPx?.size??0,
     preview:_stocksSnapshotRuntime?.preview?.read?.(roster,Date.now())?.summary??null,
     runtime:_stocksSnapshotRuntime?.status?.()?.status??null};
  }
  step().then(data=>({ok:true,...data}),error=>({ok:false,error:String(error.stack||error.message).slice(0,400)}))
   .then(response=>{
    fs.writeFileSync(file('result.tmp'),JSON.stringify(response));
    fs.renameSync(file('result.tmp'),file('result'));
   });
 });
}
async function createPreviewFixture(options={}){
 const {createFixture}=require('./v6-studio-fixture');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-loopback-preview-'));
 const file=k=>path.join(dir,k),write=(k,val)=>{fs.writeFileSync(file(k+'.tmp'),val);fs.renameSync(file(k+'.tmp'),file(k));};
 const setTime=t=>write('clock',String(t));
 const codes=options.codes??Array.from({length:120},(_,i)=>String(i+600000));
 setTime(options.at??at);
 const main=fs.readFileSync(require.resolve('../../server.js'),'utf8');
 const anchor='let _quantPicksCache = { ts: 0, data: null, busy: false };';
 const serverSource=main.replace(anchor,()=>anchor+'\n('+install.toString()+')('+JSON.stringify(dir)+','+JSON.stringify(day)+','+JSON.stringify(codes)+');\n');
 let fixture;
 try{
  fixture=await createFixture({count:0,clockFile:file('clock'),serverSource,enrolled:options.enrolled??[]});
 }catch(error){fs.rmSync(dir,{force:true,recursive:true});throw error;}
 const close=async()=>{try{await fixture.close();}finally{fs.rmSync(dir,{force:true,recursive:true});}};
 async function step(command){
  write('command',JSON.stringify(command));
  const start=performance.now();
  while(!fs.existsSync(file('result'))){
   if(performance.now()-start>7500)throw Error('loopback fixture timeout on '+command.op);
   await new Promise(resolve=>setTimeout(resolve,2));
  }
  const data=JSON.parse(fs.readFileSync(file('result'),'utf8'));fs.unlinkSync(file('result'));
  if(!data.ok)throw Error(data.error);
  return data;
 }
 return {...fixture,at,day,codes,setTime,step,close};
}
module.exports={createPreviewFixture,sampleRow,at,day};
