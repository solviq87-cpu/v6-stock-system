'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createCloseReviewReader,summarizePromotion}=require('../src/core/close-review-evidence');
const {publicContextView}=require('../src/core/linked-market-intelligence');
const DAY='2026-11-20',PREV='2026-11-19',AT=Date.parse(DAY+'T19:00:00+08:00');
const scopes=['scope','universeScope','board','universe','universeId','scopeId'];
const pool=(day,kind,scope={})=>({source:'eastmoney',tradeDate:day,complete:true,partial:false,totalCount:1,
 ...scope,records:[{symbol:kind==='broken'?'600002':'600001',consecutiveLimits:day===PREV?1:2,industry:'同行业',breakCount:1}]});
const context=()=>({source:'eastmoney',tradeDate:DAY,retrievedAt:AT,
 limitPools:{sealed:pool(DAY,'sealed'),broken:pool(DAY,'broken')}});
const market={fetchZtReason:async()=>new Map(),fetchDTCount:async()=>null,fetchIdxRt:async()=>[],get:async()=>null};

test('L20/L21 close-pool promotion and ratios respect every declared universe alias',async()=>{
 for(const key of scopes){
  const current=pool(DAY,'sealed',{[key]:'scope-A'}),previous=pool(PREV,'sealed',{[key]:'scope-B'});
  assert.equal(summarizePromotion(current,previous),null,key+' promotion');
  const read=createCloseReviewReader({market,clock:()=>AT,fetchReason:async()=>null,
   fetchPool:async(day,kind)=>pool(day,kind,{[key]:kind==='broken'?'scope-B':'scope-A'})});
  const report=await read(DAY,null,{seatsReady:false});
  assert.equal(report.sealRate,null,key+' ratio');assert.equal(report.poolPair.compatible,false);
 }
});

test('L20 promotion archive retains original universe fields across recreation and does not match another scope',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-theme-scope-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'pools.json'),scope={universeScope:'沪深A股',board:'all',scopeId:'original-session-scope'};
 const make=(fetchPool)=>createCloseReviewReader({market,poolFile:file,clock:()=>AT,fetchReason:async()=>null,fetchPool});
 await make(async(day,kind)=>pool(day,kind,scope))(PREV,null,{seatsReady:false});
 const stored=JSON.parse(fs.readFileSync(file,'utf8')).pools[0];
 for(const key of Object.keys(scope))assert.equal(stored[key],scope[key],key);
 let report=await make(async(day,kind)=>day===PREV?null:pool(day,kind,scope))(DAY,PREV,{seatsReady:false});
 assert.equal(report.promotion.stages[0].promoted,1);assert.equal(report.poolPair.canTrade,false);
 report=await make(async(day,kind)=>day===PREV?null:pool(day,kind,{...scope,board:'main'}))(DAY,PREV,{seatsReady:false});
 assert.equal(report.promotion,null);
});

test('L20/L21 row scope and malformed universe declarations cannot qualify a complete close pool',async()=>{
 for(const mutate of [p=>{p.scopeId='scope-A';p.records[0].scopeId='scope-B';},p=>{p.universeScope={name:'all'};},p=>{p.board=' ';}]){
  const read=createCloseReviewReader({market,clock:()=>AT,fetchReason:async()=>null,fetchPool:async(day,kind)=>{
   const value=pool(day,kind);if(kind==='sealed')mutate(value);return value;
  }});
  const report=await read(DAY,PREV,{seatsReady:false});
  assert.equal(report.sealRate,null);assert.equal(report.promotion,null);
 }
});

test('L21 linked research rejects nested withdrawals and expiration at context, pair, pool and row boundaries',()=>{
 const locations=[c=>c,c=>c.limitPools,c=>c.limitPools.sealed,c=>c.limitPools.broken.records[0]];
 for(const locate of locations)for(const field of [null,'quality','feed'])for(const declaration of [{expiredAt:AT},{retractedAt:AT},{status:'withdrawn'},{sourceConflict:true}]){
  const c=context(),row=locate(c);if(field)row[field]={...declaration};else Object.assign(row,declaration);
  assert.notEqual(publicContextView(c,AT).sentiment.complete,true,JSON.stringify({location:locations.indexOf(locate),field,declaration}));
 }
 const good=publicContextView(context(),AT).sentiment;
 assert.equal(good.breakRate,.5);assert.equal(good.canTrade,false);assert.equal(good.canNotify,false);assert.equal(good.verifiedLive,false);
 assert.match(good.reason,/不是赚钱概率/);
});

test('L20/L21 linked research checks pool providers and every declared scope without borrowing parent identity',()=>{
 for(const key of scopes){
  const c=context();c.limitPools.sealed[key]='scope-A';c.limitPools.broken[key]='scope-B';
  assert.notEqual(publicContextView(c,AT).sentiment.complete,true,key);
 }
 for(const mutate of [c=>{c.limitPools.broken.provider='different';},c=>{c.limitPools.provider='different';},
  c=>{c.limitPools.scopeId='scope-A';},c=>{c.limitPools.sealed.scopeId='scope-A';c.limitPools.sealed.records[0].scopeId='scope-B';}]){
  const c=context();mutate(c);assert.notEqual(publicContextView(c,AT).sentiment.complete,true);
 }
});

test('L20/L21 original close-review consumer keeps dated themes and descriptive risks while withholding incompatible pool ratio',async()=>{
 const {cloudReport}=await import('../public/nova/close-review.js');
 const read=createCloseReviewReader({market,clock:()=>AT,fetchReason:async()=>null,
  fetchPool:async(day,kind)=>pool(day,kind,{board:kind==='broken'?'main':'all'})});
 const result=await read(DAY,PREV,{seatsReady:false}),view=cloudReport({closeSession:{day:DAY}},result);
 assert.equal(view.day,DAY);assert.deepEqual(view.groups.map(g=>g.codes),[['600001']]);
 assert.equal(view.stats.some(s=>s[0]==='封板率'),false);
 assert.match(view.risks[0][1],/开板记录/);assert.equal(result.poolPair.canTrade,false);
});

test('L20 chosen pool classification and roles cannot be replaced by another same-day population',async()=>{
 const {cloudReport}=await import('../public/nova/close-review.js');
 const read=createCloseReviewReader({market,clock:()=>AT,fetchReason:async()=>null,fetchPool:async(day,kind)=>pool(day,kind)});
 const report=await read(DAY,PREV,{seatsReady:false});
 const view=cloudReport({closeSession:{day:DAY},ztDay:DAY,
  review:{date:DAY,items:[{code:'600001',sector:'另一个范围',name:'跨范围分类'}]},
  ztBySector:[{sector:'同行业',count:1,stocks:[{code:'600001',role:'leader'}]}]},report);
 assert.deepEqual(view.groups.map(g=>g.name),['同行业']);
 assert.deepEqual(view.groups[0].roleInfo,{},'a singleton does not inherit an unrelated universe leader');
 delete report.sealed.records[0].industry;
 assert.deepEqual(cloudReport({closeSession:{day:DAY},review:{date:DAY,items:[{code:'600001',sector:'另一个范围'}]}},report).groups,[]);
});

test('L21 same-batch broken pool enters original theme risk observation without turning into a prediction',async()=>{
 const {cloudReport}=await import('../public/nova/close-review.js');
 const read=createCloseReviewReader({market,clock:()=>AT,fetchReason:async()=>null,fetchPool:async(day,kind)=>pool(day,kind,{scope:'沪深专题池'})});
 const report=await read(DAY,PREV,{seatsReady:false}),view=cloudReport({closeSession:{day:DAY}},report);
 assert.equal(view.themeRisk.status,'descriptive-only');assert.equal(view.themeRisk.tradeDate,DAY);
 assert.deepEqual(view.themeRisk.groups,[{name:'同行业',sealed:1,broken:1,codes:['600002']}]);
 assert.equal(view.themeRisk.originalPairReceivedAt,AT);assert.equal(view.themeRisk.canTrade,false);assert.equal(view.themeRisk.canNotify,false);
 assert.ok(view.risks.some(row=>row[0]==='题材炸板观察'&&/同行业/.test(row[1])&&/不据此判定退潮或必然下跌/.test(row[1])));
 for(const patch of [{poolPair:{compatible:false}},{broken:null},{poolRejections:{day:DAY,broken:true}}]){
  const missing=cloudReport({closeSession:{day:DAY}},{...report,...patch});
  assert.equal(missing.themeRisk.status,'unknown');assert.deepEqual(missing.themeRisk.groups,[]);
  assert.match(missing.risks.find(row=>row[0]==='题材炸板观察')[1],/未取得/);
 }
});

test('L20 external fallback retains its own dates, members and unknown classification instead of borrowing the full-pool tags',async()=>{
 const {cloudReport}=await import('../public/nova/close-review.js');
 const study={day:DAY,knownAt:AT,index:{day:DAY,mode:'收盘',knownAt:AT,
  ecology:[{label:'当日封板',success:1,total:2}],tiers:[{name:'首板',success:1,total:2,members:[
   {code:'600001',name:'外部同日成员',status:'封住'},{code:'600002',name:'外部炸板',status:'炸板'}]}]}};
 const state={closeSession:{day:DAY},ztReviewPoolMeta:{tradeDate:DAY},ztReviewPool:[{code:'600001',tradeDate:DAY,sector:'其他范围分类',sectorTags:['其他范围分类']}]};
 const result=cloudReport(state,{day:DAY,dabanke:study});
 assert.deepEqual(result.rows.map(row=>row.code),['600001']);assert.deepEqual(result.groups,[]);
 assert.equal(result.themeRisk.status,'unknown');assert.match(result.coverage,/打板客/);
 assert.deepEqual(cloudReport(state,{day:PREV,dabanke:study}).groups,[]);
});

test('L21 retained reports revalidate broken-pool status and scope before restoring a previously compatible pair',async t=>{
 for(const mutate of [p=>{p.feed={expiredAt:AT};},p=>{p.board='other';}]){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-retained-theme-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const options={market,poolFile:path.join(dir,'pools.json'),reportDirectory:path.join(dir,'reports'),clock:()=>AT,fetchReason:async()=>null};
  const read=createCloseReviewReader({...options,fetchPool:async(day,kind)=>pool(day,kind,{board:'all'})});
  assert.equal((await read(DAY,PREV,{seatsReady:false})).sealRate,.5);
  const file=path.join(options.reportDirectory,DAY+'.json'),stored=JSON.parse(fs.readFileSync(file,'utf8'));
  mutate(stored.broken);fs.writeFileSync(file,JSON.stringify(stored));
  const restored=createCloseReviewReader({...options,fetchPool:async()=>null}).retained(DAY);
  assert.equal(restored.sealRate,null);assert.equal(restored.poolPair.compatible,false);
 }
});
