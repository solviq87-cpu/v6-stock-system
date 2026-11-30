'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const createHoldings=require('../holdings');
const now=Date.parse('2026-11-26T10:00:00+08:00'),code='600000',positionId='a'.repeat(64);

function setup(t,{cost=10,high=20,locked=false,mute=false,confirmedPositionContext,clockPhase}={}) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-legacy-holding-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const item={code,name:'隔离申报样本',cost,shares:1000,tags:['自选'],locked,mute,addedAt:now-1000};
  const data={capital:100000,items:[item],stopPct:-8,reducePct:-4,takePct:15,maxPosPct:90};
  fs.writeFileSync(path.join(dir,'holdings.json'),JSON.stringify(data));
  fs.writeFileSync(path.join(dir,'.holdings_push.json'),JSON.stringify({rep:{},once:[]}));
  // Every bar's high predates the aggregate declaration. This record contains
  // no actual execution and cannot identify an actual holding-period peak.
  const rows=Array.from({length:10},(_,i)=>({date:'2026-11-'+String(i+2).padStart(2,'0'),open:9.5,close:9.9,high,low:9.4,volume:100000,amount:1e6}));
  const quote={code,name:item.name,price:10.2,pct:2,quoteSource:'tencent',quoteAt:now,receivedAt:now,
    canNotify:true,canTrade:true,tradable:true,suspended:false,mainInflow:1000000,mainPct:2,
    fundsSource:'tencent',fundsMethod:'vendor-order-size-estimate',fundsUnit:'CNY',fundsSourceTimestamp:now,fundsRetrievedAt:now};
  const sent=[],events=[];
  const api=createHoldings({fs,path,dir,S:{stocks:[],klines:new Map([[code,{rows}]])},
    em:{fetchBatchSnapshot:async()=>[quote],fetchThsActiveBatch:async()=>new Map()},
    nowDate:()=>new Date(now),dataWindow:()=>true,privReady:()=>true,isReplica:()=>false,
    newsContext:()=>({evidenceStatus:'available',goodAll:[],badAll:[],goodCodes:new Set(),badCodes:new Set()}),
    sseSend(){},sseSendEdit:(event,value)=>events.push({event,value}),pushAll:(text,force,options)=>{sent.push({text,force,options});return true;},
    ...(confirmedPositionContext?{confirmedPositionContext}:{}),...(clockPhase||{})});
  return {api,sent,events,quote,rows,item,dir,verdict:()=>api.verdict(code,quote,rows,{positionPct:10.2})};
}
const confirmed=(quantity=100)=>({status:'available',positions:[{positionId,symbol:code,quantity,userConfirmed:true}]});

test('pre-entry ten-bar high remains a quiet add-risk veto and cannot send actual profit-protection advice',async t=>{
  const f=setup(t),rawBefore=JSON.stringify(f.api.raw),v=f.verdict(),shape=v.acts.find(a=>a.type==='历史高点回落观察');
  assert.ok(shape);assert.equal(shape.quiet,true);assert.equal(shape.canNotify,false);assert.equal(shape.urgent,false);
  assert.equal(shape.blocksAdding,true);assert.equal(shape.userConfirmed,false);assert.match(shape.why,/可能发生在真实建仓之前/);
  assert.ok(!v.acts.some(a=>['回撤止盈','回撤提醒','加仓'].includes(a.type)));
  assert.equal(v.historicalHigh,20);assert.equal(v.historicalDrawdownPct,49);assert.equal(v.holdingDrawdownPct,null);
  assert.equal(v.recordKind,'legacy-declared-estimate');assert.equal(v.userConfirmed,false);
  const r=await f.api.compute(true);assert.equal(r.userConfirmed,false);assert.equal(r.summary.userConfirmed,false);
  assert.equal(r.items[0].recordKind,'legacy-declared-estimate');assert.equal(r.items[0].holdingPeriodKnown,false);
  await f.api.watch();assert.equal((await f.api.checkNow()).fired,0);assert.equal(f.sent.length,0);
  assert.equal(JSON.stringify(f.api.raw),rawBefore,'classification changes no saved cost, preferences or thresholds');
});
test('the existing fixed take threshold remains independent of an unconfirmed historical high and clearly estimated',async t=>{
  const f=setup(t,{cost:8}),v=f.verdict(),take=v.acts.find(a=>a.type==='止盈');
  assert.ok(take);assert.equal(take.urgent,true);assert.equal(take.once,true);
  assert.match(take.text,/申报估算/);assert.match(take.why,/不代表已确认收益或已经卖出/);
  assert.ok(v.acts.some(a=>a.type==='历史高点回落观察'&&a.canNotify===false));
  await f.api.watch();assert.equal(f.sent.length,1);assert.match(f.sent[0].text,/申报估算（未经逐笔成交确认）/);
  assert.ok(!/回撤止盈|利润明显缩水|近10日高点/.test(f.sent[0].text));assert.equal(f.sent[0].options.private,true);
  await f.api.watch();assert.equal(f.sent.length,1,'ordinary retries cannot rearm the configured once-only threshold');
});
test('legacy declared loss warnings are preserved and never labeled as verified execution profit',async t=>{
  const f=setup(t,{cost:12,high:10.2}),v=f.verdict();
  assert.ok(v.acts.some(a=>a.type==='止损'&&a.urgent));assert.equal(v.level,'danger');
  await f.api.watch();assert.equal(f.sent.length,1);assert.match(f.sent[0].text,/申报估算/);assert.match(f.sent[0].text,/估算浮亏/);
  assert.equal(f.api.raw.items[0].shares,1000);assert.equal(f.api.raw.stopPct,-8);
});
test('an active actual position owns external alerts while legacy declared risk facts remain visible',async t=>{
  const f=setup(t,{cost:12,confirmedPositionContext:()=>confirmed()}),r=await f.api.compute(true),item=r.items[0];
  assert.equal(item.notificationOwner,'confirmed-participation-monitor');assert.deepEqual(item.confirmedPositionIds,[positionId]);
  assert.equal(item.legacyNotificationSuppressed,true);assert.equal(item.userConfirmed,false);
  assert.ok(item.acts.some(a=>a.type==='止损'&&a.urgent),'handoff cannot remove the legacy risk fact');
  await f.api.watch();assert.equal((await f.api.checkNow()).fired,0);assert.equal(f.sent.length,0);
});
test('a confirmed position appearing during legacy computation is rechecked before the old external route sends',async t=>{
  let calls=0;
  const f=setup(t,{cost:12,confirmedPositionContext:()=>++calls===1?{status:'available',positions:[]}:confirmed()});
  await f.api.watch();assert.ok(calls>=2);assert.equal(f.sent.length,0);
});
test('unknown or damaged confirmed-position coverage pauses legacy delivery and keeps inspectable risk',async t=>{
  for(const context of [()=>{throw Error('damaged original journal');},()=>({status:'unknown',positions:[]}),
    ()=>({status:'available',positions:[{positionId,symbol:code,code:'000001',quantity:100,userConfirmed:true}]})]){
    const f=setup(t,{cost:12,confirmedPositionContext:context}),r=await f.api.compute(true);
    assert.equal(r.items[0].confirmedPositionContextStatus,'unknown');assert.equal(r.items[0].legacyNotificationSuppressed,true);
    assert.ok(r.items[0].acts.some(a=>a.type==='止损'));await f.api.watch();assert.equal(f.sent.length,0);
  }
});
test('closed actual periods do not suppress unrelated current declarations, and mute/lock settings stay effective',async t=>{
  const closed=setup(t,{cost:12,confirmedPositionContext:()=>confirmed(0)});await closed.api.watch();assert.equal(closed.sent.length,1);
  const muted=setup(t,{cost:12,mute:true});await muted.api.watch();assert.equal(muted.sent.length,0);assert.equal(muted.api.raw.items[0].mute,true);
  const locked=setup(t,{cost:12,locked:true,high:10.2});await locked.api.watch();assert.equal(locked.sent.length,0);
  assert.ok(locked.verdict().acts.some(a=>a.type==='锁仓提示'));assert.equal(locked.api.raw.items[0].locked,true);
});
test('missing-price and empty-book responses still identify the declared estimate instead of confirmed holdings',async t=>{
  const f=setup(t);assert.equal(f.api.verdict(code,{},[],{}).userConfirmed,false);
  f.api.raw.items=[];const empty=await f.api.compute(true);assert.equal(empty.recordKind,'legacy-declared-estimate');assert.equal(empty.summary.userConfirmed,false);
});
