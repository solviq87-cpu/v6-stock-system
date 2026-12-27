'use strict';
// The producer, durable commit, HTTP routes and nova assets are the originals.
// Only this disposable server receives synthetic source rows and a private
// clock/control file. There is no fixture route or switch in production.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {createFixture}=require('./v6-studio-fixture');
async function createPublishedMarketFixture({enrolled=[],researchCards=false}={}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-published-market-'));
 const clock=path.join(dir,'clock'),control=path.join(dir,'control.json'),receipt=path.join(dir,'receipt.json');
 let now=Date.parse('2026-11-16T14:00:00+08:00'),revision=1;
 fs.writeFileSync(clock,String(now));
 fs.writeFileSync(control,JSON.stringify({revision,price:14.56,mode:'current'}));
 const source=fs.readFileSync(path.join(__dirname,'../../server.js'),'utf8');
 const anchor='let _quantPicksCache = { ts: 0, data: null, busy: false };';
 if(source.split(anchor).length!==2)throw Error('published market fixture anchor changed');
 const injected=`
let fixturePublicationRevision=0;
function applyFixturePublication(){
 const input=JSON.parse(fs.readFileSync(${JSON.stringify(control)},'utf8'));
 if(input.revision===fixturePublicationRevision)return;
 fixturePublicationRevision=input.revision;
 const at=Date.now(),rows=Array.from({length:100},(_,i)=>({code:String(600000+i),name:'合成发布验证'+i,
  price:input.price,pct:${researchCards?'i===1?0:2':'2'},quoteAt:at+(input.mode==='future'?1000:-1000),receivedAt:at-500,
  quoteSource:'tencent',quoteMode:'public-live-unverified',priceBasis:'unadjusted',canTrade:true,canNotify:true,
  ...(input.mode==='withdrawn'?{retractedAt:at-100}:{}),...(input.mode==='missing'?{quoteAt:null}:{})}));
 if(!S.candidatePool.length)S.candidatePool=[{code:'600000',name:'合成发布验证0',focused:true,
  price:8.25,pct:1,quoteAt:at-60000,receivedAt:at-59000,quoteSource:'tencent',quoteMode:'historical',
  priceBasis:'qfq',canTrade:false,canNotify:false}];
 const rename=fs.renameSync;
 try{
  if(input.failWrite)fs.renameSync=function(from,to){if(to===STOCKS_SNAP_FILE)throw Error('isolated publication failure');return rename.apply(this,arguments);};
  const saved=setAllStocks(rows);
  fs.writeFileSync(${JSON.stringify(receipt)},JSON.stringify({saved,revision:input.revision,status:marketSnapshotRuntime().status()}));
 }finally{fs.renameSync=rename;}
}
setImmediate(applyFixturePublication);
`;
 let serverSource=source.replace(anchor,anchor+injected);
 for(const header of ['function buildDashboardState(_stEdit = false) {','function buildMobileDigest(includePrivate = false) {']){
  if(serverSource.split(header).length!==2)throw Error('published market fixture reader anchor changed');
  serverSource=serverSource.replace(header,header+'\n  applyFixturePublication();');
 }
 if(researchCards){
  // The isolated fixture controls scanner output only; the durable stock
  // publisher, authenticated HTTP handlers, and response assembly stay real.
  for(const [name,price] of [['quantPicksScan',8.25],['auctionResonanceScan',8.5],['intradayStrongScan',8.75]]){
   const header='async function '+name+'(opts = {}) {';
   if(serverSource.split(header).length!==2)throw Error('research card fixture anchor changed');
   serverSource=serverSource.replace(header,header+`
    const at=Date.now()-60000;
    return {asOf:Date.now(),board:opts.board,status:'ready',count:1,items:[
     {code:'600001',name:'合成研究样本',price:${price},pct:1,quoteAt:at,receivedAt:at+500,quoteSource:'tencent',priceBasis:'qfq'}]};
   `);
  }
 }
 let f;
 try{
  f=await createFixture({enrolled,count:0,clockFile:clock,serverSource});
  await f.request('/api/state');
  const close=f.close;
  return {...f,get now(){return now;},
   receipt:()=>JSON.parse(fs.readFileSync(receipt,'utf8')),
   commit:()=>{
    const value=JSON.parse(fs.readFileSync(path.join(f.tmp,'stocks_snapshot.json'),'utf8'));
    const hash=crypto.createHash('sha256').update(JSON.stringify({at:value.at,rows:value.rows})).digest('hex');
    if(hash!==value.snapshotVersion)throw Error('fixture observed an invalid persisted snapshot');
    return value;
   },
   async publish({price=14.56,mode='current',failWrite=false}={}){
    now+=1000;fs.writeFileSync(clock,String(now));
    fs.writeFileSync(control,JSON.stringify({revision:++revision,price,mode,failWrite}));
    return f.request('/api/state');
   },
   advance(ms){now+=ms;fs.writeFileSync(clock,String(now));},
   async close(){try{await close();}finally{fs.rmSync(dir,{recursive:true,force:true});}}
  };
 }catch(error){try{await f?.close();}finally{fs.rmSync(dir,{recursive:true,force:true});}throw error;}
}
module.exports={createPublishedMarketFixture};
