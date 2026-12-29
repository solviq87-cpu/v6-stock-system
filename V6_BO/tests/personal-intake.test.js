'use strict';
// Isolated provider and clock inputs only. The installed catalog is unchanged.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {marketCycle}=require('../src/server/personal-market');
const {originalPage,permitted,location}=require('../src/selection/market-intake');
const {fetchEastmoneySnapshot,fetchFocusPage}=require('../src/core/eastmoney-market-snapshot');
const {priceBook}=require('../src/selection/prices');
const {digest}=require('../src/selection/checkpoint');
const day='2026-12-25',start=Date.parse(day+'T10:00:00+08:00');
const first={f12:'600007',f13:1,f14:'中国国贸',f2:10.4,f3:4,f5:200,f6:209000,f18:10,f124:start/1000-1};
const second={...first,f12:'688981',f14:'中芯国际'};
const response=(rows,total)=>new Response(JSON.stringify({rc:0,data:{total,diff:rows}}));
test('catalog, primary, ten-minute base, five-second focus, first page publishes before the second',async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-page-'));
 fs.mkdirSync(path.join(root,'data'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 assert.equal(permitted(),false);
 let allowed=false,primary=true,now=start;
 const changes=[],requests=[];
 const market=marketCycle(root,{owner:()=>true,clock:()=>now,permission:()=>allowed,focus:()=>[first.f12],
  focusRead:(codes,opts)=>fetchFocusPage(codes,{...opts,requestGovernor:{run:(u,f)=>f(),checkResponse(){}},
   fetchImpl:async()=>{requests.push('focus');return response([first],1);}}),
  baseRead:opts=>fetchEastmoneySnapshot({...opts,pageSize:1,fetchImpl:async u=>{
   const pn=Number(new URL(u).searchParams.get('pn'));
   if(pn===2)assert(changes.some(c=>c.base.length===1));
   requests.push('page'+pn);return response([pn===1?first:second],2);
  }})});
 async function tick(){
  market.poll(()=>primary,()=>{
   const {sha256,packet}=JSON.parse(fs.readFileSync(path.join(root,location)));
   assert.equal(digest(packet),sha256);changes.push(packet);
  });
  await market.settled();
 }
 await tick();assert.deepEqual(requests,[]);allowed=true;
 await tick();assert.equal(changes.at(-1).base.length,2);assert.equal(changes.at(-1).base.at(-1).last,true);
 const batch=changes.at(-1).base[0],rows=originalPage(batch,day,now);
 assert.equal(rows.length,1);assert.equal(rows[0].researchOnly,true);
 assert.equal(priceBook({stocks:rows,day,stocksAt:now},now)[0].changePct,4);
 for(const extra of [{f13:0},{f124:null},{f124:start/1000+1},{f3:-4},{synthetic:true},{revoked:true}]){
  const original=Buffer.from(JSON.stringify({rc:0,data:{total:2,diff:[{...first,...extra}]}})).toString('base64');
  assert.deepEqual(originalPage({...batch,original},day,now),[]);
 }
 now+=4999;await tick();assert.equal(requests.length,3);
 now++;await tick();assert.equal(requests.length,4);assert.equal(requests.at(-1),'focus');
 now=start+600000;await tick();assert.equal(requests.length,7);
 primary=false;now+=600000;await tick();assert.equal(requests.length,7);
});
