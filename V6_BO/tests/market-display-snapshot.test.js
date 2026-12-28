'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createMarketDisplaySnapshot,originalQuoteDay,marketFieldDay}=require('../src/core/market-display-snapshot');
const friday=Date.parse('2026-11-13T14:55:00+08:00'),sunday=Date.parse('2026-11-15T20:00:00+08:00');
function fixture(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'v6-display-snapshot-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'snapshot.json');let now=friday;
 return {file,setNow:value=>{now=value;},open:()=>createMarketDisplaySnapshot({file,clock:()=>now})};
}
const stockQuote=(at,price=10)=>({code:'600001',price,quoteAt:at,receivedAt:at,quoteSource:'tencent',priceBasis:'unadjusted'});
const market=()=>({stocksAt:friday+1000,stocks:[stockQuote(friday)],
 idxRt:{at:friday+1000,items:[{code:'1.000001',price:3200,quoteAt:friday}]},
 candidatePool:[{code:'600001',price:10,quoteAt:friday,quoteSource:'provider',secret:'never-store'}],
 sectors:[{name:'行业',pct:1}],trendPool:[{code:'600001',price:10,quoteAt:friday}],
 news:{goodAll:[{title:'current-news'}]},paper:{cash:900},config:{password:'never-store'}});
test('Friday public pools and provider times survive Sunday cold restart without changing execution state',t=>{
 const h=fixture(t),state=market(),store=h.open();
 store.select(state,{trading:true,openDay:true,mood:{upN:10,downN:5}});
 h.setNow(sunday);const restarted=h.open(),current={candidatePool:[],idxRt:{items:[]},trendPool:[],stocksAt:sunday,
 stocks:[],news:{goodAll:[{title:'Sunday-news'}]},paper:{cash:850},config:{password:'current'}};
 const result=restarted.select(current,{trading:false,openDay:false});
 assert.equal(result.meta.snapshotDay,'20261113');assert.equal(result.meta.snapshotRetained,true);
 assert.equal(result.state.candidatePool[0].price,10);assert.equal(result.state.candidatePool[0].quoteAt,friday);
 assert.equal(result.state.idxRt.items[0].quoteAt,friday);assert.equal(result.state.trendPool.length,1);
 assert.equal(result.state.stocksAt,friday+1000);assert.equal(result.state.news,current.news);
 assert.equal(result.state.paper,current.paper);assert.equal(result.state.config,current.config);
 assert.equal(current.candidatePool.length,0);assert.equal(current.stocksAt,sunday);
 assert.equal(result.meta.canTrade,false);assert.equal(result.meta.trading,false);
 const disk=fs.readFileSync(h.file,'utf8');assert.doesNotMatch(disk,/never-store|current-news|password|cash|paper/);
});
test('weekend empty or recomputed results cannot overwrite Friday durable pools',t=>{
 const h=fixture(t),store=h.open();store.select(market(),{trading:true,openDay:true});const disk=fs.readFileSync(h.file,'utf8');
 h.setNow(sunday);const late={...market(),candidatePool:[],trendPool:[],sectors:[],stocksAt:sunday};
 const result=store.select(late,{trading:false,openDay:false});
 assert.equal(result.state.candidatePool.length,1);assert.equal(result.state.sectors.length,1);
 assert.equal(fs.readFileSync(h.file,'utf8'),disk);assert.equal(result.meta.snapshotDay,'20261113');
});
test('failed weekend capture is retried without replacing its frozen original rows',t=>{
 const h=fixture(t);h.setNow(sunday);fs.mkdirSync(h.file);const errors=[];
 const store=createMarketDisplaySnapshot({file:h.file,clock:()=>sunday,onError:code=>errors.push(code)});
 store.select(market(),{openDay:false});assert.ok(errors.includes('market-display-snapshot-write'));
 fs.rmdirSync(h.file);
 const recomputed={...market(),candidatePool:[{code:'600002',price:99,quoteAt:friday}]};
 store.select(recomputed,{openDay:false});
 const restarted=h.open().select({},{openDay:false});
 assert.equal(restarted.state.candidatePool[0].code,'600001');
 assert.equal(restarted.meta.snapshotDay,'20261113');
});
test('last throttled capture is flushed after the market closes and survives restart',t=>{
 const h=fixture(t),store=h.open();store.select(market(),{openDay:true});h.setNow(friday+10000);
 const latest={...market(),candidatePool:[{code:'600002',price:11,quoteAt:friday+10000}]};
 store.select(latest,{openDay:true});h.setNow(sunday);
 store.select({},{openDay:false});
 const restored=h.open().select({},{openDay:false});
 assert.equal(restored.state.candidatePool[0].code,'600002');
 assert.equal(restored.state.candidatePool[0].quoteAt,friday+10000);
});
test('same-session transient empty pool retains last valid rows',t=>{
 const h=fixture(t),store=h.open();store.select(market(),{trading:true,openDay:true});h.setNow(friday+60000);
 const result=store.select({...market(),candidatePool:[],trendPool:[]},{trading:true,openDay:true});
 assert.equal(result.state.candidatePool.length,1);assert.equal(result.state.trendPool.length,1);
 assert.equal(result.meta.trading,true);assert.equal(result.meta.isSnapshot,false);
});
test('the basic stock display keeps 10-minute same-session inputs and protects its archive from late receipts',t=>{
 const h=fixture(t),store=h.open(),day='2026-11-16',session={trading:true,openDay:true};
 const at=Date.parse(day+'T10:00:00+08:00');
 const input=(quoteAt,receivedAt,code)=>({stocksAt:receivedAt,stocks:[{...stockQuote(quoteAt),receivedAt}],
  candidatePool:[{...stockQuote(quoteAt),code}],idxRt:{items:[{code:'1.000001',price:3200,quoteAt:receivedAt}]}});
 h.setNow(at+600000);
 const current=store.select(input(at,at+590000,'600001'),session);
 assert.deepEqual(current.meta.baseStockObservation,{quoteAt:at,ageMs:600000});
 assert.equal(current.meta.isSnapshot,false);assert.equal(current.meta.canTrade,false);
 h.setNow(at+600001);
 const stale=store.select(input(at,at+600001,'600002'),session);
 assert.equal(stale.meta.baseStockObservation,null);assert.equal(stale.meta.isSnapshot,true);
 assert.equal(stale.meta.trading,true);assert.equal(stale.state.candidatePool[0].code,'600001');
 assert.equal(stale.state.candidatePool[0].quoteAt,at);
 const afternoon=Date.parse(day+'T13:00:00+08:00');h.setNow(afternoon);
 const priorAM=Date.parse(day+'T11:30:00+08:00');
 assert.equal(store.select(input(priorAM,afternoon,'600002'),session).state.candidatePool[0].code,'600001');
 const recovered=store.select(input(afternoon,afternoon,'600002'),session);
 assert.deepEqual(recovered.meta.baseStockObservation,{quoteAt:afternoon,ageMs:0});
 assert.equal(recovered.state.candidatePool[0].code,'600002');
});
test('only a newer same-session evaluated fourteen-rule zero clears a retained match',t=>{
 const h=fixture(t),store=h.open(),session={trading:true,openDay:true};
 const date='2026-11-13',code='600001',at=friday+1000;
 const previous={date,evaluatedAt:friday,count:1,items:[{code}]};
 const select=myrules=>store.select({...market(),myrules},session);
 select(previous);h.setNow(at);
 const row={...require('../myrules').evaluateOne({stock:{code,name:'样本',price:10,limitUpCount:4},rows:[]}),
  tradeDate:date,evaluatedAt:at,historyThrough:date,historyReceivedAt:friday};
 const zero={date,evaluatedAt:at,count:0,scanned:1,evaluated:1,items:[],all:[row],canTrade:false,canNotify:false};
 for(const bad of [{evaluatedAt:null},{evaluatedAt:at+1},{date:'2026-11-12'},{scanned:0,evaluated:0},{scanned:2},
  {evaluatedAt:friday,all:[{...row,evaluatedAt:friday}]},{withdrawn:true},{all:[]},{count:1},{error:'failed'},
  {items:[{code:'600002'}]},{retrospective:true},{all:[row,row],scanned:2,evaluated:2},
  ...[{pass:true},{verdict:'pass'},{items:[]},{tradeDate:'2026-11-12'},{historyReceivedAt:at+1},{evaluatedAt:friday},
    {sourceConflict:true}].map(patch=>({all:[{...row,...patch}]}))]){
  assert.deepEqual(select({...zero,...bad}).state.myrules,previous);
 }
 const result=select(zero);
 assert.deepEqual(result.state.myrules,zero);
 assert.equal(result.meta.snapshotFieldDays.myrules,'20261113');
 assert.equal(require('../src/core/dashboard-view').dashboardView(result.state,null,at).rows[0].fourteen,false);
 assert.deepEqual(select(previous).state.myrules,zero);
 assert.deepEqual(select({items:[]}).state.myrules,zero);
 const restarted=h.open();
 assert.deepEqual(restarted.select({...market(),myrules:previous},session).state.myrules,zero);
 h.setNow(at+1000);
 const newer={...previous,evaluatedAt:at+1000};
 assert.deepEqual(restarted.select({...market(),myrules:newer},session).state.myrules,newer);
 assert.deepEqual(h.open().select({},{}).state.myrules,newer);
});
test('fourteen-rule zero retains the producer sample cap and cannot be overwritten on a closed day',t=>{
 const h=fixture(t),store=h.open(),date='2026-11-13';
 const all=Array.from({length:30},(_,i)=>({...require('../myrules').evaluateOne({stock:{code:String(600000+i),name:'样本',price:null},rows:[]}),
  tradeDate:date,evaluatedAt:friday,historyThrough:date,historyReceivedAt:friday}));
 const zero={date,evaluatedAt:friday,count:0,scanned:42,evaluated:42,items:[],all,canTrade:false,canNotify:false};
 store.select({...market(),myrules:zero},{trading:true,openDay:true});
 h.setNow(sunday);
 const stale={date,count:1,items:[{code:'600001'}],evaluatedAt:sunday};
 const result=h.open().select({...market(),myrules:stale},{openDay:false});
 assert.equal(result.meta.snapshotFieldDays.myrules,'20261113');
 assert.deepEqual(result.state.myrules,zero);
 assert.deepEqual(h.open().select({},{}).state.myrules,zero);
});
test('unknown, received-only, future and weekend quote clocks never manufacture Friday data',t=>{
 const h=fixture(t);h.setNow(sunday);
 for(const quoteAt of [undefined,sunday+1,Date.parse('2026-11-15T10:00:00+08:00')]) {
  const store=h.open(),state={stocksAt:sunday,stocks:[{price:10,receivedAt:sunday,quoteAt}]};
  const result=store.select(state,{trading:false,openDay:false});
  assert.equal(result.meta.snapshotRetained,false);assert.equal(result.meta.snapshotDay,'');
 }
 assert.equal(fs.existsSync(h.file),false);
});
test('later valid provider session replaces Friday and older pools retain their own source day',t=>{
 const h=fixture(t),store=h.open();store.select(market(),{trading:true,openDay:true});
 const monday=Date.parse('2026-11-16T10:00:00+08:00');h.setNow(monday);
 const live={...market(),stocks:[{code:'600001',price:11,quoteAt:monday}],idxRt:{items:[{price:3201,quoteAt:monday}]},stocksAt:monday};
 const result=store.select(live,{trading:true,openDay:true});
 assert.equal(result.meta.snapshotDay,'20261116');assert.equal(result.meta.snapshotFieldDays.candidatePool,'20261113');
 assert.equal(result.state.candidatePool[0].quoteAt,friday);
});
test('corrupt disk snapshot fails closed without leaking contents',t=>{
 const h=fixture(t);fs.writeFileSync(h.file,'{"password":"private", BROKEN');const errors=[];
 const store=createMarketDisplaySnapshot({file:h.file,clock:()=>sunday,onError:code=>errors.push(code)});
 assert.equal(store.select({},{}).meta.snapshotRetained,false);assert.deepEqual(errors,['market-display-snapshot-read']);
});
test('month/year and long-holiday recovery use actual dates rather than numeric YYYYMMDD subtraction',t=>{
 const h=fixture(t);const at=Date.parse('2026-09-30T15:01:00+08:00');h.setNow(at);
 h.open().select({stocks:[{quoteAt:at}],candidatePool:[{code:'600001',price:10,quoteAt:at}]},{openDay:true});
 h.setNow(Date.parse('2026-10-07T12:00:00+08:00'));const result=h.open().select({},{openDay:false});
 assert.equal(result.meta.snapshotDay,'20260930');assert.equal(result.state.candidatePool.length,1);
 assert.equal(originalQuoteDay({stocksAt:sunday},sunday),'');
});
test('Sunday cold startup can fill a missing pool later from the same Friday original quotes',t=>{
 const h=fixture(t);h.setNow(sunday);const store=h.open(),base={...market(),candidatePool:[],trendPool:[]};
 assert.equal(store.select(base,{openDay:false}).state.candidatePool.length,0);
 const filled=store.select(market(),{openDay:false});assert.equal(filled.state.candidatePool.length,1);
 const restarted=h.open().select({},{openDay:false});assert.equal(restarted.state.candidatePool.length,1);
 assert.equal(restarted.meta.snapshotDay,'20261113');
 const changed=store.select({...market(),candidatePool:[{code:'600002',price:99,quoteAt:friday}]},{openDay:false});
 assert.equal(changed.state.candidatePool[0].code,'600001','same-day weekend recompute cannot replace frozen valid pool');
});
test('malformed typed snapshot fields cannot break state response collection methods',t=>{
 const h=fixture(t);h.setNow(sunday);fs.writeFileSync(h.file,JSON.stringify({schemaVersion:1,day:'20261113',fields:{candidatePool:'broken',sectors:{bad:true},idxRt:{items:'broken'},stocksAt:'now'}}));
 const current={candidatePool:[],sectors:[],idxRt:null,stocksAt:0};const result=h.open().select(current,{openDay:false});
 assert.deepEqual(result.state,current);
});
test('display session follows Shanghai market hours on UTC, Shanghai and US hosts',()=>{
 const source=fs.readFileSync(path.resolve(__dirname,'../server.js'),'utf8');
 const start=source.indexOf('function marketDisplaySession('),end=source.indexOf('\nconst {createQuoteCrossCheck',start);
 const previous=process.env.TZ;
 try {
  for(const zone of ['UTC','Asia/Shanghai','America/Los_Angeles']) {
   process.env.TZ=zone;
   for(const [iso,day,trading] of [['2026-11-13T16:00:00+08:00','20261113',false],['2026-11-13T10:00:00+08:00','20261113',true],['2026-11-15T20:00:00+08:00','20261115',false],['2026-11-16T09:00:00+08:00','20261116',false]]) {
    const stamp=Date.parse(iso);class Clock extends Date {constructor(...args){super(...(args.length?args:[stamp]));}static now(){return stamp;}}
    const get=new Function('Date','isTradeDay',source.slice(start,end)+';return marketDisplaySession;')(Clock,d=>![0,6].includes(d.getDay()));
    assert.equal(get().day,day,zone+' day');assert.equal(get().trading,trading,zone+' '+iso);
   }
  }
 } finally {if(previous===undefined)delete process.env.TZ;else process.env.TZ=previous;}
});
test('mixed or undated pools never borrow the index day, including older saved snapshots',t=>{
 const h=fixture(t),monday=Date.parse('2026-11-16T10:00:00+08:00');h.setNow(monday);
 const state={...market(),stocks:[{code:'600004',quoteAt:monday}],
  candidatePool:[{code:'600001',quoteAt:friday},{code:'600002',quoteAt:monday}],
  trendPool:[{code:'600001',price:10}],sectorsDay:'2026-11-13'};
 const result=h.open().select(state,{openDay:true,trading:true});
 assert.equal(result.meta.snapshotDay,'20261116');
 assert.equal(result.meta.snapshotFieldDays.candidatePool,null);
 assert.equal(result.meta.snapshotFieldDays.trendPool,null);
 assert.equal(result.meta.snapshotFieldDays.sectors,'20261113');
 const legacy=JSON.parse(fs.readFileSync(h.file,'utf8'));
 legacy.fieldDays={candidatePool:'20261116',trendPool:'20261116'};fs.writeFileSync(h.file,JSON.stringify(legacy));
 const restored=h.open().select({},{openDay:false});
 assert.equal(restored.meta.snapshotFieldDays.candidatePool,null);
 assert.equal(restored.meta.snapshotFieldDays.trendPool,null);
 assert.equal(restored.state.candidatePool.length,2);
});
test('Monday open with only Friday quotes stays explicitly historical and preserves public plan cards',t=>{
 const h=fixture(t),store=h.open();const state={...market(),nextplan:{date:'20261113',plan:{picked:[{code:'600001',price:10}]}},idxDisc:{day:'20261113',signal:'review'},ztNameClanScans:{fixture:{total:1,hits:[{code:'600001'}]}}};
 store.select(state,{openDay:true,trading:true});h.setNow(Date.parse('2026-11-16T10:00:00+08:00'));
 const result=store.select({...market(),candidatePool:[],nextplan:null,idxDisc:null},{openDay:true,trading:true});
 assert.equal(result.meta.trading,true);assert.equal(result.meta.isSnapshot,true);assert.equal(result.meta.snapshotRetained,true);
 assert.equal(result.meta.snapshotDay,'20261113');assert.equal(result.state.nextplan.plan.picked[0].code,'600001');
 assert.equal(result.state.idxDisc.day,'20261113');assert.equal(result.state.candidatePool[0].quoteAt,friday);
});

test('closed recovery advances a durable older session without inheriting its mood or rewriting a frozen same-day pool',t=>{
 const h=fixture(t),thursday=Date.parse('2026-11-12T14:58:00+08:00');
 h.setNow(thursday);
 const old={stocks:[{code:'600001',price:9,quoteAt:thursday}],candidatePool:[{code:'600001',price:9,quoteAt:thursday}]};
 h.open().select(old,{openDay:true,trading:true,mood:{tag:'thursday'}});
 h.setNow(sunday);
 const store=h.open(),current={stocks:[{code:'600002',price:10,quoteAt:friday}],candidatePool:[{code:'600002',price:10,quoteAt:friday}]};
 const recovered=store.select(current,{openDay:false,mood:{tag:'friday'}});
 assert.equal(recovered.meta.snapshotDay,'20261113');
 assert.equal(recovered.meta.snapshotFieldDays.candidatePool,'20261113');
 assert.equal(recovered.state.candidatePool[0].code,'600002');
 assert.equal(recovered.mood.tag,'friday');
 assert.equal(recovered.meta.canTrade,false);
 const disk=fs.readFileSync(h.file,'utf8');
 const restarted=h.open();
 const restored=restarted.select({},{openDay:false});
 assert.equal(restored.meta.snapshotDay,'20261113');
 assert.equal(restored.mood.tag,'friday');
 assert.equal(restored.state.candidatePool[0].code,'600002');
 for(const input of [old,{...current,candidatePool:[{code:'600003',price:99,quoteAt:friday}]},
  {stocks:[{code:'600004',price:20,quoteAt:sunday+86400000}]},
  {stocks:[{code:'600004',price:20,quoteAt:friday,sourceConflict:true}]}]){
  const result=restarted.select(input,{openDay:false});
  assert.equal(result.meta.snapshotDay,'20261113');
  assert.equal(result.state.candidatePool[0].code,'600002');
 }
 assert.equal(fs.readFileSync(h.file,'utf8'),disk);
});
test('open trading day after close accepts a newer provider session but cannot borrow the previous mood',t=>{
 const h=fixture(t),thursday=Date.parse('2026-11-12T14:58:00+08:00');
 h.setNow(thursday);const store=h.open();
 store.select({stocks:[{code:'600001',quoteAt:thursday}],candidatePool:[{code:'600001',price:9,quoteAt:thursday}]},
  {openDay:true,trading:true,mood:{tag:'old'}});
 h.setNow(Date.parse('2026-11-13T15:10:00+08:00'));
 const result=store.select({stocks:[{code:'600002',quoteAt:friday}],candidatePool:[{code:'600002',price:10,quoteAt:friday}]},
  {openDay:true,trading:false});
 assert.equal(result.meta.snapshotDay,'20261113');
 assert.equal(result.meta.snapshotFieldDays.candidatePool,'20261113');
 assert.equal(result.state.candidatePool[0].code,'600002');
 assert.equal(result.mood,null);
 assert.equal(result.meta.canTrade,false);
 assert.equal(h.open().select({},{openDay:true,trading:false}).meta.snapshotDay,'20261113');
});

test('withdrawn or synthetic original evidence cannot advance recovery or establish a field day',t=>{
 const h=fixture(t),thursday=Date.parse('2026-11-12T14:58:00+08:00');
 h.setNow(thursday);
 h.open().select({stocks:[{code:'600001',price:9,quoteAt:thursday}],candidatePool:[{code:'600001',price:9,quoteAt:thursday}]},{openDay:true,trading:true});
 const disk=fs.readFileSync(h.file,'utf8');
 h.setNow(sunday);
 const store=h.open();
 const patches=[
  ...['retracted','withdrawn','revoked','invalidated','superseded','expired','simulated','synthetic','fixture','mock','testSample','imported'].flatMap(k=>[{[k]:true},{[k]:'true'}]),
  ...['retractedAt','revokedAt','invalidatedAt','supersededAt','withdrawnAt'].map(k=>({[k]:friday+1})),
  ...['evidenceStatus','quoteStatus','quoteFreshness','freshness'].flatMap(k=>['RETRACTED','invalidated','withdrawn','simulation','conflicting','future'].map(v=>({[k]:v})))
 ];
 for(const patch of patches){
  const row={code:'600002',price:10,quoteAt:friday,...patch};
  assert.equal(originalQuoteDay({stocks:[row]},sunday),'',JSON.stringify(patch));
  assert.equal(marketFieldDay('candidatePool',{candidatePool:[row]},sunday),null,JSON.stringify(patch));
  assert.equal(marketFieldDay('ztPool',{ztPool:[row],ztDay:'20261113'},sunday),null,JSON.stringify(patch));
  const result=store.select({stocks:[row],candidatePool:[row]},{openDay:false});
  assert.equal(result.meta.snapshotDay,'20261112',JSON.stringify(patch));
  assert.equal(result.state.candidatePool[0].code,'600001');
 }
 assert.equal(fs.readFileSync(h.file,'utf8'),disk);
 assert.equal(h.open().select({},{openDay:false}).meta.snapshotDay,'20261112');
});
test('dated stale historical observations retain their original display-only day without implying live eligibility',t=>{
 for(const patch of [{},{quoteStatus:'stale'},{freshness:'historical'},{retracted:false,withdrawn:false,simulated:false,quoteSourceConflict:false}]){
  const row={code:'600002',price:10,quoteAt:friday,...patch};
  assert.equal(originalQuoteDay({stocks:[row]},sunday),'20261113');
  assert.equal(marketFieldDay('candidatePool',{candidatePool:[row]},sunday),'20261113');
  const h=fixture(t);h.setNow(sunday);
  const result=h.open().select({stocks:[row],candidatePool:[row]},{openDay:false});
  assert.equal(result.meta.snapshotDay,'20261113');
  assert.equal(result.meta.canTrade,false);
  assert.equal(result.meta.isSnapshot,true);
 }
});

test('malformed container withdrawal survives display persistence and restart without falsifying field day',t=>{
 const h=fixture(t),state={...market(),idxRt:{items:[{code:'1.000001',price:3200,quoteAt:friday}],quality:{expired:NaN}},
  ztReviewPool:[{code:'600001',price:10,quoteAt:friday}],ztReviewPoolMeta:{tradeDate:'20261113',feed:{withdrawn:Infinity}}};
 const result=h.open().select(state,{openDay:true,trading:true});
 assert.equal(result.meta.snapshotFieldDays.idxRt,null);
 assert.equal(result.meta.snapshotFieldDays.ztReviewPool,null);
 h.setNow(sunday);
 const restored=h.open().select({},{openDay:false});
 assert.equal(restored.meta.snapshotFieldDays.idxRt,null);
 assert.equal(restored.meta.snapshotFieldDays.ztReviewPool,null);
 assert.equal(restored.state.idxRt.sourceConflict,true);
 assert.equal(restored.state.ztReviewPoolMeta.sourceConflict,true);
 assert.equal(restored.state.idxRt.items[0].price,3200);
 assert.equal(restored.meta.canTrade,false);
});

test('L01 original saved stock receipt retains its generation without borrowing a later universe or rewriting historical cards',t=>{
 const h=fixture(t),at=friday,version='a'.repeat(64),newVersion='b'.repeat(64);
 const old={...market(),stocksAt:at,stocksVersion:version};
 const store=h.open();
 const live=store.select(old,{trading:true,openDay:true});
 assert.equal(live.state.stocksVersion,version);
 assert.equal(live.state.stocks,old.stocks);
 const saved=JSON.parse(fs.readFileSync(h.file,'utf8'));
 assert.deepEqual(saved.stockPublication,{at,version});
 assert.equal(Object.hasOwn(saved.fields,'stocks'),false);
 h.setNow(sunday);
 const newer={...old,stocksAt:at+10000,stocksVersion:newVersion,stocks:[{code:'600001',price:99,quoteAt:friday}]};
 for(const current of [newer,{...newer,stocksAt:at},{...newer,stocksVersion:version},{}]){
  const r=h.open().select(current,{openDay:false});
  assert.equal(r.state.stocksAt,at);
  assert.equal(r.state.stocksVersion,version);
  assert.deepEqual(r.state.stocks,[]);
  assert.equal(r.state.candidatePool[0].price,10);
  assert.equal(r.meta.canTrade,false);
 }
 assert.equal(h.open().select(old,{openDay:false}).state.stocks,old.stocks);
 assert.equal(newer.stocks[0].price,99);
 assert.equal(newer.stocksVersion,newVersion);
 for(const receipt of [undefined,{at:at+1,version},{at,version:'invalid'}]){
  const legacy=structuredClone(saved);
  if(receipt===undefined)delete legacy.stockPublication;else legacy.stockPublication=receipt;
  fs.writeFileSync(h.file,JSON.stringify(legacy));
  const r=h.open().select(newer,{openDay:false});
  assert.equal(r.state.stocksVersion,null);
  assert.deepEqual(r.state.stocks,[]);
  assert.equal(r.state.candidatePool[0].price,10);
 }
});
test('L01 same-session fill of another historical field cannot rebind the original stock receipt',t=>{
 const h=fixture(t),at=friday,version='a'.repeat(64),store=h.open();
 store.select({...market(),stocksAt:at,stocksVersion:version,trendPool:[]},{openDay:true,trading:true});
 h.setNow(sunday);
 const r=store.select({...market(),stocksAt:at+1000,stocksVersion:'b'.repeat(64)},{openDay:false});
 assert.equal(r.state.stocksAt,at);
 assert.equal(r.state.stocksVersion,version);
 assert.equal(r.state.trendPool.length,1);
 assert.deepEqual(r.state.stocks,[]);
 assert.deepEqual(JSON.parse(fs.readFileSync(h.file,'utf8')).stockPublication,{at,version});
});

// Inherit #913's actual dashboard consumer assertions. The combined cache
// now preserves the known original version, rather than falling back to null.
test('L01 a recovered display clock never borrows a different committed stock generation',t=>{
 const h=fixture(t),store=h.open(),at=friday,version='a'.repeat(64),nextVersion='b'.repeat(64);
 const row={code:'600001',price:10,quoteAt:at-1000,receivedAt:at-500,quoteSource:'tencent',quoteMode:'public-live-unverified',priceBasis:'unadjusted',canTrade:true,canNotify:true};
 const initial={...market(),stocksAt:at,stocksVersion:version,stocks:[row],candidatePool:[{code:row.code,price:8,quoteAt:at-10000,priceBasis:'qfq'}]};
 const first=store.select(initial,{trading:true,openDay:true});
 assert.equal(first.state.stocksVersion,version);assert.equal(first.state.stocks,initial.stocks);
 const actual=require('../src/core/dashboard-view').dashboardView(first.state,null,at);
 assert.equal(actual.snapshotVersion,version);assert.equal(actual.rows[0].currentQuote.price,10);
 h.setNow(at+10*60000);
 const newerAt=at+9*60000,newer={...initial,stocksAt:newerAt,stocksVersion:nextVersion,
  stocks:[{...row,price:99,quoteAt:newerAt-1000,receivedAt:newerAt-500}]};
 for(const selected of [store.select(newer,{openDay:true}),h.open().select(newer,{openDay:true})]){
  assert.equal(selected.meta.snapshotRetained,true);
  assert.equal(selected.state.stocksAt,at);
  assert.equal(selected.state.stocksVersion,version);
  assert.deepEqual(selected.state.stocks,[]);
  assert.equal(selected.state.candidatePool[0].price,8);
  const frozen=require('../src/core/dashboard-view').dashboardView(selected.state,null,at+10*60000);
  assert.equal(frozen.snapshotVersion,version);assert.equal(frozen.rows[0].currentQuote,null);
 }
 assert.equal(newer.stocksVersion,nextVersion);assert.equal(newer.stocks[0].price,99);
 // A retained publication with the same actual receipt is still correctly identified.
 const same=h.open().select(initial,{openDay:true});
 assert.equal(same.state.stocksVersion,version);assert.equal(same.state.stocks,initial.stocks);
});

test('a reconciled zero publication displaces old picks without reviving them after restart',t=>{
 const h=fixture(t),store=h.open(),session={trading:true,openDay:true};
 const {scanCoverage,reconcileScanCoverage,buildScanEvidence}=require('../src/core/candidate-scan-coverage');
 const day='2026-11-13',snapshotVersion='a'.repeat(64),receivedAt=friday+1000;
 const initial={...market(),stocksAt:friday,stocksVersion:'b'.repeat(64)};
 store.select(initial,session);
 h.setNow(friday+2000);
 const stages=new Map(),coverage=scanCoverage({universe:initial.stocks,prescreened:['600001'],scored:initial.stocks},stages);
 reconcileScanCoverage(coverage,stages,{published:[]});
 const scanEvidence=buildScanEvidence({coverage,prescreened:1,published:0,day});
 assert.equal(scanEvidence.funnelReconciled,true);
 const candidateScanReceipt={day,receivedAt,snapshotVersion,finishedAt:friday+1500,observed:1,prescreened:1,scored:1,published:0,scanEvidence};
 const current={...initial,candidatePool:[],stocksAt:receivedAt,stocksVersion:snapshotVersion,candidateScanReceipt};
 for(const bad of [{published:1},{receivedAt:friday},{snapshotVersion:'c'.repeat(64)},{day:'2026-11-12'},
  {finishedAt:friday+3000},{finishedAt:friday},{scored:2},{withdrawn:true},{scanEvidence:{...scanEvidence,stageTotal:99}}]){
  const r=store.select({...current,candidateScanReceipt:{...candidateScanReceipt,...bad}},session);
  assert.equal(r.state.candidatePool.length,1,JSON.stringify(bad));
 }
 const next=store.select(current,session);
 assert.deepEqual(next.state.candidatePool,[]);
 assert.equal(next.state.trendPool.length,1);
 assert.equal(next.meta.snapshotFieldDays.candidatePool,'20261113');
 const disk=fs.readFileSync(h.file);
 assert.deepEqual(store.select(initial,session).state.candidatePool,[]);
 assert.deepEqual(store.select({...current,candidatePool:initial.candidatePool},session).state.candidatePool,[]);
 const freshEvidence=buildScanEvidence({coverage,prescreened:1,published:1,day});
 const positive={...current,candidatePool:initial.candidatePool,
  candidateScanReceipt:{...candidateScanReceipt,finishedAt:friday+1900,published:1,scanEvidence:freshEvidence}};
 assert.equal(store.select(positive,session).state.candidatePool.length,1);
 assert.equal(JSON.parse(fs.readFileSync(h.file)).fields.candidatePool.length,1);
 assert.equal(h.open().select(current,session).state.candidatePool.length,1);
 fs.writeFileSync(h.file,disk);
 h.setNow(sunday);
 const restored=h.open().select(initial,{trading:false,openDay:false});
 assert.deepEqual(restored.state.candidatePool,[]);
 assert.equal(restored.meta.snapshotFieldDays.candidatePool,'20261113');
 assert.equal(restored.state.trendPool.length,1);
});

test('current fourteen-rule windows replace prior hits and persist a second zero with changed coverage',t=>{
 const h=fixture(t),store=h.open(),session={trading:true,openDay:true},date='2026-11-13';
 const select=myrules=>store.select({...market(),myrules},session).state.myrules;
 const previous={date,evaluatedAt:friday,count:1,items:[{code:'600001'}]};
 select(previous);
 const publish=(n,at)=>{
  const all=Array.from({length:n},(_,i)=>({...require('../myrules').evaluateOne({stock:{code:String(600000+i),name:'样本',price:null},rows:[]}),
    tradeDate:date,evaluatedAt:at,historyThrough:date,historyReceivedAt:friday}));
  return {date,evaluatedAt:at,count:0,scanned:n,evaluated:n,candidates:120,withoutInputs:120-n,
    undecided:all.filter(x=>x.verdict==='unknown').length,items:[],all,canTrade:false,canNotify:false};
 };
 const first=publish(42,friday+1000);
 h.setNow(first.evaluatedAt);
 for(const patch of [{all:first.all.slice(0,41)},{withoutInputs:80},{undecided:-1},{undecided:0}]){
  assert.deepEqual(select({...first,...patch}),previous);
 }
 assert.equal(select(first).all.length,42);
 assert.equal(h.open().select({},{}).state.myrules.all.length,42);
 const next=publish(120,friday+2000);
 h.setNow(next.evaluatedAt);
 assert.equal(select(next).all.length,120);
 const restored=h.open().select({},{}).state.myrules;
 assert.equal(restored.evaluatedAt,next.evaluatedAt);
 assert.equal(restored.all.length,120);
 assert.equal(restored.undecided,next.undecided);
});

test('a delayed positive scan cannot replace a newer positive publication on the same day',t=>{
 const h=fixture(t),store=h.open(),session={trading:true,openDay:true};
 const prior={date:'2026-11-13',evaluatedAt:friday,count:1,items:[{code:'600001'}]};
 const select=myrules=>store.select({...market(),myrules},session).state.myrules;
 select(prior);
 h.setNow(friday+1000);
 const candidate={...prior,evaluatedAt:friday+1000,items:[{code:'600002'}]};
 for(const patch of [{evaluatedAt:friday-1},{evaluatedAt:friday},{evaluatedAt:friday+2000},
   {count:2},{pending:true},{retrospective:true},{withdrawn:true}]){
   assert.deepEqual(select({...candidate,...patch}),prior);
 }
 assert.deepEqual(select(candidate),candidate);
});

test('a current stock batch alone cannot certify selection counts, or suppress unrelated quote evidence',t=>{
 const h=fixture(t),store=h.open(),session={trading:true,openDay:true},day='2026-11-13';
 const {scanCoverage,reconcileScanCoverage,buildScanEvidence}=require('../src/core/candidate-scan-coverage');
 const {dashboardView}=require('../src/core/dashboard-view');
 const input=market(),receivedAt=input.stocksAt,snapshotVersion='1'.repeat(64);
 h.setNow(receivedAt+1000);
 const read=changes=>dashboardView(store.select({...input,stocksVersion:snapshotVersion,...changes},session).state,null,receivedAt+1000);
 const initial=read({candidatePool:[]});
 assert.equal(initial.counts.candidates,null);
 assert.equal(initial.counts.focused,null);
 assert.equal(initial.counts.risk,null);
 assert.equal(initial.candidateDisplay.pending,true);
 const stages=new Map(),coverage=scanCoverage({universe:input.stocks,prescreened:['600001'],scored:input.stocks},stages);
 reconcileScanCoverage(coverage,stages,{published:[]});
 const scanEvidence=buildScanEvidence({coverage,prescreened:1,published:0,day});
 const receipt={day,receivedAt,snapshotVersion,finishedAt:receivedAt+500,observed:1,prescreened:1,scored:1,published:0,scanEvidence};
 for(const bad of [{pending:true},{withdrawn:true},{snapshotVersion:'2'.repeat(64)},{finishedAt:receivedAt+5000}]){
  const unverified=read({candidatePool:[],candidateScanReceipt:{...receipt,...bad}});
  assert.equal(unverified.counts.candidates,null);
  assert.equal(unverified.candidateDisplay.pending,true);
 }
 const previous=read({candidateScanReceipt:{...receipt,snapshotVersion:'2'.repeat(64)}});
 assert.equal(previous.counts.candidates,null);
 assert.equal(previous.rows[0].code,'600001');
 const result=read({candidatePool:[],candidateScanReceipt:receipt});
 assert.equal(result.counts.candidates,0);
 assert.equal(result.candidateDisplay.scored,1);
 assert.equal(result.candidateDisplay.snapshotVersion,snapshotVersion);
 assert.equal(result.candidateDisplay.published,0);
 assert.equal(input.candidatePool.length,1);
 assert.equal(input.candidateDisplay,undefined);
});
