'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {similarEntitySamples}=require('../../../../src/core/research-interaction-workbench');
const {fetchReviewLimitPool}=require('../../../../src/core/public-market-context');
const sha=x=>crypto.createHash('sha256').update(x).digest('hex');
const read=(name,h)=>{const b=fs.readFileSync(path.join(process.argv[2],name));assert.equal(sha(b),h);return JSON.parse(b);};
const date=t=>new Date(t+8*3600000).toISOString().slice(0,10);
const signal='2026-12-07',target='2026-12-14',queryDate='2026-12-15';
async function run(){
 const calendar=require('../../../../config/research-calendar-2026.json');
 assert.equal(sha(fs.readFileSync(require.resolve('../../../../config/research-calendar-2026.json'))),'013dbddcd5b60175000d82c18051ccaebcf7476c72a13d9a6da7c48942d8e00f');
 const sessions=calendar.sessions.filter(s=>s.date>=signal&&s.open);
 assert.equal(sessions[0].date,signal);assert.equal(sessions[5].date,target);assert.equal(sessions[6].date,queryDate);
 const bound='c4d140e08058027661c6f753493c6d1009766f11e7f85f1fad4560940115f415';
 const d=read('dabanke-20261207.json',bound),a=d.index;
 assert.equal(a.mode,'收盘');assert.equal(a.day,signal);assert.equal(a.source,'打板客连板复盘');
 assert.equal(date(a.knownAt),signal);assert.ok(a.knownAt>=Date.parse(signal+'T15:00:00+08:00'));
 assert.equal(d.revision,sha(JSON.stringify([d.day,d.mode,d.index,d.pocket,d.disclosures],(k,v)=>k==='knownAt'?undefined:v)).slice(0,16));
 const w=read('market-recovery-public.json','9e556db5b841633fa50a5439aec86ee1eff4079e58036a8c135cad6f43305122').state.closeWatch;
 assert.equal(w.day,target);assert.ok(w.complete&&w.source==='东方财富收盘封板池'&&w.scope==='东方财富涨停专题统计池');
 const past=new Set(w.items.map(r=>r.code));assert.equal(past.size,50);
 const meta=read('original-factor/sealed.meta.json','bc4db45a4d31f76ca1635201dbb0ac3563943ebd43f5b0c322eeed00871d427f');
 const raw=read('original-factor/sealed.raw',meta.sha256);
 assert.ok(w.knownAt<meta.startedAt&&date(meta.receivedAt)===queryDate);
 const q=await fetchReviewLimitPool(queryDate,'sealed',async()=>({json:raw}));
 assert.ok(q.complete&&q.source==='eastmoney'&&q.totalCount===40);
 const current=new Set(q.records.map(r=>r.symbol));
 const wrong=read('original-factor/cross-check.raw','0498ca4a5339ff717fe29cd0c1f163eba4381922f108bb4c7383edfa28c3ec7c');
 await assert.rejects(fetchReviewLimitPool(signal,'sealed',async()=>({json:wrong})),/不同交易日/);
 const sealed=new Set(a.tiers.flatMap(t=>t.members.filter(m=>m.status==='封住').map(m=>m.code)));
 const all=new Set(),groups=a.themes.map((g,i)=>{
  const codes=g.members.map(m=>m.code);assert.ok(codes.every(c=>/^\d{6}$/.test(c)));
  assert.equal(codes.length,g.active);assert.equal(new Set(codes).size,g.active);
  codes.forEach(c=>all.add(c));const count=pool=>codes.filter(c=>pool.has(c)).length;
  assert.equal(count(sealed),g.sealed);
  return {id:'theme-'+String(i+1).padStart(2,'0'),active:g.active,original:g.sealed,h5:count(past),today:count(current)};
 });
 assert.equal(new Set(a.themes.map(g=>g.name)).size,12);
 const identity={entityType:'sector',classificationVersion:sha(JSON.stringify(a.themes.map(g=>[g.name,g.members.map(m=>m.code)]))),
  membersEffectiveAt:signal,membersKnownAt:date(a.knownAt)};
 const candidates=groups.map(g=>({...identity,entityId:g.id,asOf:signal,
  features:{share:{value:g.original/g.active,knownAt:signal}},
  labels:{5:{value:g.h5/g.active,maturedAt:target,knownAt:date(w.knownAt)}}}));
 const rows=groups.map(g=>{
  const query={...identity,entityId:g.id,asOf:queryDate,features:[{name:'share',knownAtRequired:true}],
   queryFeatures:{share:{value:g.today/g.active,knownAt:queryDate}},labelHorizons:[5],candidates};
  const result=similarEntitySamples(null,query);
  assert.equal(result.status,'descriptive-similar-entity-neighbours');assert.equal(result.canTrade,false);
  assert.equal(result.admittedCount,12);assert.equal(result.coverage.mature,10);
  if(g===groups[0]){
   const bad=similarEntitySamples(null,{...query,candidates:candidates.map(c=>({...c,classificationVersion:'mismatch'}))});
   assert.equal(bad.rejectedCount,12);
   const late=similarEntitySamples(null,{...query,candidates:candidates.map(c=>({...c,labels:{5:{...c.labels[5],knownAt:'2026-12-16'}}}))});
   assert.equal(late.prediction,null);assert.equal(late.coverage.unavailable,10);
  }
  return {...g,neighbours:result.neighbours.map(n=>n.entityId),meanH5:result.prediction,allH5:result.unconditionalMean};
 });
 return {id:'47.c',sourceSha256:bound,membershipVersion:identity.classificationVersion,uniqueSymbols:all.size,
  formedAt:a.knownAt,h5KnownAt:w.knownAt,queryAt:meta.receivedAt,wrongDateRejected:String(wrong.data.qdate),
  scope:'Dec07 fixed active subsets only; Dec07 Dabanke vs Dec15 Eastmoney observations; H5 Dec14 Eastmoney',
  rows,acceptanceRegistered:false,canTrade:false,prospective:false};
}
run().then(r=>console.log(JSON.stringify(r,null,2)));
