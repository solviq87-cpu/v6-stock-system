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

test('auction refresh and retry keep the real dispatch clock and do not confuse the indicative period',async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-session-'));
 fs.mkdirSync(path.join(root,'data'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 let now=Date.parse(day+'T09:24:59+08:00'),count=0;
 const m=marketCycle(root,{owner:()=>true,clock:()=>now,permission:()=>true,indexPermission:()=>false,
   baseRead:async opts=>{count++;if(count<3)throw Error('isolated unavailable');
    await opts.onBatch({pn:1,total:1,last:true,startedAt:now,receivedAt:now});
   }});
 async function tick(t){now=Date.parse(day+'T'+t+'+08:00');m.poll(()=>true,()=>{});await m.settled();}
 await tick('09:24:59');assert.equal(count,0);
 await tick('09:25:00');assert.equal(count,1);
 await tick('09:25:05');assert.equal(count,1);
 await tick('09:25:10');assert.equal(count,2);
 await tick('09:25:20');assert.equal(count,3);
 await tick('09:25:40');assert.equal(count,3);
 await tick('09:26:00');assert.equal(count,4);
 await tick('09:30:00');assert.equal(count,5);
 await tick('09:39:59');assert.equal(count,5);
 await tick('09:40:00');assert.equal(count,6);
 assert.equal(m.activeDigest(),JSON.parse(fs.readFileSync(path.join(root,location))).sha256);
 await tick('11:35:00');assert.equal(m.activeDigest(),null);
});
test('focus completion cannot replace the first page before its asynchronous worker acknowledges it',async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-order-'));
 fs.mkdirSync(path.join(root,'data'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const observed=[];
 let completeFocus;
 const m=marketCycle(root,{owner:()=>true,clock:()=>start,permission:()=>true,indexPermission:()=>false,
  focus:()=>['600007'],focusRead:codes=>new Promise(resolve=>{completeFocus=()=>resolve({requested:codes,receivedAt:start});}),
  baseRead:async({onBatch})=>{
   await onBatch({pn:1,receivedAt:start});
   await onBatch({pn:2,receivedAt:start});
  }});
 m.poll(()=>true,async()=>{
  const before=m.activeDigest();
  if(!observed.length)completeFocus();
  await new Promise(resolve=>setImmediate(resolve));
  const {packet,sha256}=JSON.parse(fs.readFileSync(path.join(root,location)));
  observed.push([packet.base.length,!!packet.focus,before===sha256]);
 });
 await m.settled();
 assert.deepEqual(observed,[[1,false,true],[1,true,true],[2,true,true]]);
});
test('four index originals stay observations, and a reversed, missing or mismatched receipt is unusable',async()=>{
 const {indices,collectIndices}=require('../src/core/session-index-quote');
 const bytes=['sh000001','sz399001','sz399006','sh000688'].map(symbol=>{
  const f=Array(36).fill('');
  f[2]=symbol.slice(2);f[3]='3000';f[30]='20261225100000';f[32]='-1.2';f[35]='2/3/4134523600';
  return 'v_'+symbol+'="'+f.join('~')+'";';
 });
 let calls=0;
 const opts={check:()=>true,clock:()=>start,governor:{run:(_,f)=>f(),checkResponse(){}},
  fetchImpl:async()=>{calls++;return new Response(bytes.join('\n'));}};
 await assert.rejects(collectIndices({...opts,check:()=>false}));assert.equal(calls,0);
 const sample=await collectIndices(opts);
 const batch=indices(sample,day,start);
 assert.equal(batch.items.length,4);
 assert(batch.items.every(i=>!i.canNotify&&!i.canTrade&&i.quoteAt===start));
 assert.equal(indices(sample,day,start+15001),null);
 assert.equal(indices({...sample,startedAt:start+1},day,start),null);
 for(const raw of [bytes.slice(1),[...bytes,bytes[0]],bytes.map(v=>v.replace('v_sh000001','v_sz000001'))])
  assert.equal(indices({...sample,original:Buffer.from(raw.join('\n')).toString('base64')},day,start),null);
});
