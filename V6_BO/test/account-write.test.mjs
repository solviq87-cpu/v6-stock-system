import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import createHoldings from '../holdings.js';
import {writeAccount,writeWatch} from '../public/nova/account-write.mjs';

const holdings='/api/holdings', paper='/api/paper';
const read=(ctx,url)=>ctx.api(url,{method:'GET'});
const code='600000';
const item={code,name:'核对',shares:100,cost:12,locked:true,mute:true,note:'记录',tags:['测试']};

test('declared holdings persist through fresh readers, weighted addition, switches and removal',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'account-readback-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  function store(){
    return createHoldings({fs,path,dir,S:{stocks:[],klines:new Map()},
      em:{fetchBatchSnapshot:async()=>[],fetchThsActiveBatch:async()=>new Map()},
      sseSend(){},sseSendEdit(){},pushAll(){throw Error('unexpected push');}});
  }
  const ctx={role:'edit',api:async(url,{method,body:b})=>{
    const hd=store();
    if(method==='GET'){
      assert.equal(url,holdings+'?view=declared');
      return {ok:true,...await hd.readForDisplay()};
    }
    assert.equal(url,holdings);
    return ({
      add:()=>hd.add(b.item),update:()=>hd.update(b.code,b.data),
      mute:()=>hd.setMute(b.code,b.muted),setlocked:()=>hd.setLocked(b.code,b.locked),
      cfg:()=>hd.setThresholds(b.cfg),removeMany:()=>hd.removeMany(b.codes)
    })[b.action]();
  }};
  for(const body of [{action:'add',item},{action:'add',item:{...item,cost:8,mute:false,locked:false}},
    {action:'update',code,data:{...item,cost:9,shares:120}},
    {action:'mute',code,muted:false},{action:'setlocked',code,locked:false},
    {action:'cfg',cfg:{capital:123456,stopPct:6}},{action:'removeMany',codes:[code]}]){
    const result=await writeAccount(ctx,holdings,body,read);
    assert.match(result.msg,/已回读核对/);
    if(body.item?.cost===8)assert.equal(store().raw.items[0].cost,10);
  }
  assert.deepEqual(store().raw.items,[]);
});

test('rejects missing book before add, hidden or partial removal evidence, and non-editor',async()=>{
  let posts=0;
  const ctx={role:'view',api:async()=>{posts++;return {ok:true}}};
  const missing=async()=>({ok:true,items:[]});
  await assert.rejects(writeAccount(ctx,holdings,{action:'add',item},missing),/编辑/);
  ctx.role='edit';
  await assert.rejects(writeAccount(ctx,holdings,{action:'add',item},missing),/未提交/);
  assert.equal(posts,0);
  for(const extra of [{hidden:true},{partial:true},{summary:{count:1}}]){
    await assert.rejects(writeAccount(ctx,holdings,{action:'remove',code},
      async()=>({ok:true,summary:{count:0},items:[],...extra})),/回读与提交不符/);
  }
});

test('paper toggle requires same account, matching ack, live editor and one operation in flight',async()=>{
  const body={action:'toggle',account:'pool',expectedEnabled:true};
  const ctx={role:'edit',api:async()=>({ok:true,enabled:false})};
  const get=async()=>({ok:true,paper:{pool:{enabled:false},pre:{enabled:true}}});
  const first=writeAccount(ctx,paper,body,get);
  await assert.rejects(writeAccount(ctx,paper,body,get),/重复/);
  assert.equal((await first).ok,true);
  await assert.rejects(writeAccount(ctx,paper,{...body,account:'pre'},get),/回读与提交不符/);
  await assert.rejects(writeAccount(ctx,paper,body,async()=>{ctx.role='view';return get()}),/会话/);
});

test('paper reset requires zero trades, positions, realized result and restored cash',async()=>{
  const ctx={role:'edit',api:async()=>({ok:true})};
  const reset=patch=>writeAccount(ctx,paper,{action:'setInitial',amount:100000,account:'pre'},
    async()=>({ok:true,paper:{pre:{initial:100000,cash:100000,positions:[],trades:[],tradesTotal:0,realized:0,...patch}}}));
  assert.equal((await reset({})).ok,true);
  for(const patch of [{cash:1},{realized:1},{positions:null},{tradesTotal:1},{trades:[{}]}])
    await assert.rejects(reset(patch),/回读与提交不符/);
});

test('native writer over authenticated server HTTP denies viewer and reads both books back',async t=>{
  const {createFixture}=await import('../tests/helpers/v6-studio-fixture.js');
  const f=await createFixture({count:1});
  t.after(()=>f.close());
  const ctx={role:'edit',api:async(url,{method,body})=>(await f.request(url,method,body)).body};
  const add={action:'add',item,_noSync:true};
  const denied=await f.request(holdings,'POST',add,f.viewerToken);
  assert.notEqual(denied.body.ok,true);
  assert.equal((await writeAccount(ctx,holdings,add,read)).ok,true);
  const condition={price:10,direction:'above',approachDistance:0.1,expiresAt:Date.now()+3600000};
  const watched=await writeWatch(ctx,{code,enabled:true,condition});
  assert.equal(watched.items[0].condition.price,10);
  await writeWatch(ctx,{code,enabled:true,condition:null});
  assert.deepEqual((await writeWatch(ctx,{code,enabled:false})).items,[]);
  const account='pre';
  const original=(await read(ctx,paper)).paper[account];
  for(const change of [{action:'toggle',expectedEnabled:original.enabled},
    {action:'setInitialKeep',amount:120000},{action:'setInitial',amount:130000},{action:'reset'}]){
    const result=await writeAccount(ctx,paper,{account,...change},read);
    assert.equal(result.ok,true);
  }
});

test('preview never posts and a business rejection keeps the server reason',async()=>{
  let posts=0;
  const ctx={role:'edit',readOnlyPreview:true,api:async()=>{
    posts++;
    throw Object.assign(Error('模拟账户状态已变化'),{body:{ok:false}});
  }};
  const change={action:'toggle',account:'pre',expectedEnabled:true};
  await assert.rejects(writeAccount(ctx,paper,change,read),/会话/);
  assert.equal(posts,0);
  ctx.readOnlyPreview=false;
  await assert.rejects(writeAccount(ctx,paper,change,read),/模拟账户状态已变化/);
  assert.equal(posts,1);
});

test('contradictory account and watch receipts never certify a successful write',async()=>{
  const ctx={role:'edit',api:async()=>({ok:true,meta:{ok:false},enabled:false})};
  await assert.rejects(writeAccount(ctx,paper,{action:'toggle',account:'pool',expectedEnabled:true},read),/未完成/);
  let calls=0;
  ctx.api=async()=>({ok:true,limit:10,items:++calls===1?[{code}]:[]});
  await assert.rejects(writeWatch(ctx,{code,enabled:true}),/回读与提交不符/);
  assert.equal(calls,2);
});
