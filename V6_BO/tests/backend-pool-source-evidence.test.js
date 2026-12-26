'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..'),baseline=process.env.V6_BACKEND_POOL_BASELINE_REF;
const read=file=>baseline?execFileSync('git',['show',baseline+':V6_BO/'+file],{cwd:path.dirname(root),encoding:'utf8',maxBuffer:4*1024*1024}):fs.readFileSync(path.join(root,file),'utf8');
const server=read('server.js'),emSource=read('em.js');
const now=Date.parse('2026-11-16T10:00:00+08:00');
class Clock extends Date{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}}
const quiet={log(){},warn(){},error(){}};
function fn(source,name){const start=source.indexOf('function '+name+'(');assert.ok(start>=0,name);return source.slice(source.slice(start-6,start)==='async '?start-6:start,source.indexOf('\n}',start)+2);}
const snapshot=require('../src/core/recommendation-evidence-review').reviewQuoteSnapshotFields;
function auction(fetch,day='2026-11-16',state={}){
 const calls=[],c=vm.createContext({S:state,NP:{localDate:()=>day},Date:Clock,em:{fetchAuctionTicks:async(...args)=>{calls.push(args);return fetch(...args);}}});
 vm.runInContext(fn(server,'auctionTicksFor'),c);return {c,calls,scan:c.auctionTicksFor};
}
const ticks=date=>({tradeDate:date,preClose:10,bars:[{t:'09:25',price:10,quoteAt:Date.parse(date+'T09:25:00+08:00')}]});
test('auction cache never stamps Friday supplier data as Monday and retains old good evidence',async()=>{
 const state={auctionTicks:{'600000':{date:'2026-11-13',ok:true,data:ticks('2026-11-13'),failAt:0}}};
 const a=auction(()=>ticks('2026-11-13'),'2026-11-16',state);
 assert.equal(await a.scan('600000'),null);assert.equal(state.auctionTicks['600000'].data.tradeDate,'2026-11-13');assert.equal(state.auctionTicks['600000'].date,'2026-11-13');
 assert.equal(a.calls[0][1],'2026-11-16');assert.equal(await a.scan('600000'),null);assert.equal(a.calls.length,1);
 assert.equal((await a.scan('600000','2026-11-13')).tradeDate,'2026-11-13');
});
test('auction cache requires supplier date and supports explicit compact target dates',async()=>{
 const a=auction(()=>ticks('2026-11-13'),'2026-11-15');assert.equal((await a.scan('600000','20261113')).tradeDate,'2026-11-13');
 assert.equal(a.calls[0][1],'2026-11-13');
 const missing=auction(()=>({preClose:10,bars:[]}));assert.equal(await missing.scan('600000'),null);
 const invalid=auction(()=>ticks('2026-02-30'));assert.equal(await invalid.scan('600000','2026-02-30'),null);assert.equal(invalid.calls.length,0);
});
function scanner(stocks,extra={}){
 const ctx=vm.createContext({require:require('node:module').createRequire(path.join(root,'server.js')),Date:Clock,marketDisplaySession:()=>({trading:false}),S:{stocks,candidatePool:[]},A:{isJunkName:()=>false,limitUpProbability:()=>0.5},
  reviewSnapshotFields:snapshot,sectorOfStock:()=>'',sectorHeat:()=>null,numGapRaw:()=>5,
  scoreSmoothOf:(_code,score)=>({score,rawScore:score,trend:'flat',trendText:''}),calibratedProb:x=>x,
  numNeutral:(_field,x)=>x??0,klineRows:async()=>[],console:quiet,...extra});
 const start=server.indexOf('const INTRADAY_STRONG_CACHE_MS'),end=server.indexOf('// ── 洗盘趋势扫描',start);
 const fundsStart=server.indexOf('function fundsNumber('),fundsEnd=server.indexOf('function fundsWindowSum(',fundsStart);
 vm.runInContext(server.slice(fundsStart,fundsEnd)+server.slice(start,end),ctx);return {c:ctx,scan:ctx.intradayStrongScan};
}
const stock=(code='000001',patch={})=>({code,name:'样本',price:10,pct:4,speed:.5,turnover:5,amount:3e8,floatCap:1e10,
 quoteAt:now-86400000*3,quoteSource:'tencent',receivedAt:now-1000,...patch});
const datedSpeed=(code,patch)=>stock(code,{priceBasis:'unadjusted',quoteSource:'eastmoney',receivedAt:now-86400000*3+1000,...patch});
test('intraday cache isolates board and display max without changing selection scores',async()=>{
 const a=scanner([datedSpeed(),datedSpeed('000002'),datedSpeed('300001')]);
 const one=await a.scan({board:'main',max:1}),two=await a.scan({board:'main',max:2}),gem=await a.scan({board:'gem',max:2});
 assert.equal(one.count,1);assert.equal(two.count,2);assert.equal(gem.count,1);assert.equal(gem.items[0].code,'300001');
 assert.equal(two.items[0].rawScore,32);assert.equal(await a.scan({board:'main',max:1}),one);
});
test('intraday API rows preserve the exact stock quote rather than candidate metadata',async()=>{
 const original=datedSpeed();const a=scanner([original]);a.c.S.candidatePool=[{...datedSpeed(),quoteAt:now,quoteSource:'eastmoney',receivedAt:now}];
 const r=await a.scan();assert.equal(r.status,'ready');const row=r.items[0];
 for(const key of ['quoteAt','quoteSource','receivedAt'])assert.equal(row[key],original[key]);
 original.quoteAt=now;assert.notEqual(row.quoteAt,original.quoteAt);
});
test('intraday distinguishes genuinely empty results, unavailable market and calculation errors',async()=>{
 assert.equal((await scanner([datedSpeed('000001',{pct:1})]).scan()).status,'empty');
 assert.equal((await scanner([]).scan()).status,'unavailable');
 assert.equal((await scanner([datedSpeed()],{sectorOfStock(){throw Error('fixture');}}).scan()).status,'error');
});
test('intraday computing result is per requested view and does not masquerade as no matches',async()=>{
 let finish;const pending=new Promise(resolve=>{finish=resolve;});const a=scanner([datedSpeed()],{klineRows:()=>pending});
 const running=a.scan({board:'main',max:1});await Promise.resolve();const busy=await a.scan({board:'main',max:1});assert.equal(busy.status,'computing');assert.equal(busy.board,'main');
 const other=await a.scan({board:'gem',max:1});assert.equal(other.status,'empty');finish([]);await running;
});
function pool(payload,ths=[]){const c=vm.createContext({Date:Clock,EMX:'https://push2ex.eastmoney.com',get:async()=>payload,curlGet:async()=>payload,fetchZTPoolThs:async()=>ths,_srcWarn(){},require:require('node:module').createRequire(path.join(root,'em.js'))});vm.runInContext(fn(emSource,'fetchZTPool'),c);return c.fetchZTPool;}
const emWire=qdate=>({data:{qdate,pool:[{c:'600000',n:'样本',p:11000,zdp:10}]}});
test('EM pool preserves matching supplier qdate and never invents price quoteAt',async()=>{
 const [r]=await pool(emWire(20261113))('20261113');assert.equal(r.tradeDate,'2026-11-13');assert.equal(r.sourceTradeDate,'2026-11-13');assert.equal(r.quoteAt,undefined);assert.equal(r.receivedAt,now);
});

test('同一批次只采一次接收时钟，逐股、批次和完整性回执保持同一时间',async()=>{
 let tick=now;
 class AdvancingClock extends Date{static now(){return tick++;}}
 const c=vm.createContext({Date:AdvancingClock,EMX:'https://push2ex.eastmoney.com',
  get:async()=>({...emWire(20261113),data:{...emWire(20261113).data,tc:1}}),curlGet:async()=>null,
  fetchZTPoolThs:async()=>[],_srcWarn(){},require:require('node:module').createRequire(path.join(root,'em.js'))});
 vm.runInContext(fn(emSource,'fetchZTPool'),c);
 const rows=await c.fetchZTPool('20261113');
 assert.equal(rows[0].poolEvidence.receivedAt,rows[0].receivedAt);
 assert.equal(rows[0].poolEvidence.receivedAt,rows.poolMeta.receivedAt);
});
test('EM missing or mismatched qdate cannot enter the requested dated pool',async()=>{
 for(const date of [20261112,undefined,'20260230'])assert.equal((await pool(emWire(date))('20261113')).length,0);
});
test('THS fallback without upstream session stays unknown and cannot claim a dated fact',async()=>{
 const [r]=await pool(null,[{code:'600000',src:'ths'}])('20261113');assert.ok(r);assert.equal(r.tradeDate,null);assert.equal(r.sourceDateStatus,'unknown');assert.equal(r.factEvidence,undefined);
});
function admission(rows,{prior=[{code:'600001',tradeDate:'2026-11-12'}],stocks=[],derived=[],cls={status:'unavailable',items:[],complete:false}}={}){
 const start=server.indexOf('async function refreshSectorsZT()'),firstEnd=server.indexOf('  // ⛔ 跌停家数权威源',start);
 const deriveStart=server.indexOf('  // kc 轮：东财/同花顺涨停池接口盘后',firstEnd),commitEnd=server.indexOf('    S.ztDay = _ztDay;',deriveStart)+'    S.ztDay = _ztDay;'.length;
 const code=server.slice(start,firstEnd)+server.slice(deriveStart,commitEnd)+'\n}\nreturn {zt};\n}';
 const state={ztPool:prior,ztDay:'20261112',stocks};
 const readMarketSource=require('../src/core/market-source-cadence').createMarketSourceCadence(Clock.now);
 const ctx=vm.createContext({Date:Clock,S:state,_dataDayOk:true,dataTradeDay:async()=> '2026-11-13',console:quiet,readMarketSource,SECTORS_ZT_MS:10000,
 require:name=>name==='./src/core/cls-limit-up-pool'?{fetchClsLimitPool:async()=>cls}:require('node:module').createRequire(path.join(root,'server.js'))(name),
 em:{fetchSectorFlow:async()=>[],fetchZTPool:async()=>rows},reviewSnapshotFields:snapshot,
 marketReady:()=>true,deriveLimitUpMissed:()=>derived,enrichMissedStreak:async()=>{},enrichZTPoolMeta:async()=>{},A:{ztDroppedOf:()=>[],countsInZtTally:()=>true,isJunkName:()=>false}});
 vm.runInContext(code,ctx);return {state,context:ctx,run:ctx.refreshSectorsZT};
}
test('accepted limit pool map reaches committed rows with source-bound fact/research evidence',async()=>{
 const a=admission([{code:'600000',src:'em',tradeDate:'2026-11-13',sourceTradeDate:'2026-11-13',receivedAt:now-1000}]);await a.run();
 const row=a.state.ztPool[0];assert.equal(row.factEvidence.tradeDate,'2026-11-13');assert.equal(row.researchEvidence.receivedAt,now-1000);assert.equal(a.state.ztDay,'20261113');
 assert.equal(a.state.ztPoolFetchedAt,now-1000);
 await a.run();
 assert.equal(a.state.ztPoolFetchedAt,now-1000);
});
test('wrong or unknown source day retains previous valid pool even with undated reconstruction candidates',async()=>{
 for(const patch of [{tradeDate:'2026-11-12'},{tradeDate:null},{tradeDate:'2026-11-13',src:'ths'}]){
 const a=admission([{code:'600000',src:'em',...patch}],{stocks:[stock()],derived:[{code:'600002',src:'derive'}]});const previous=a.state.ztPool;await a.run();assert.equal(a.state.ztPool,previous);assert.equal(a.state.ztDay,'20261112');assert.equal(a.state.ztPoolFetchOk,false);
 }
});

test('auction failure TTL preserves historical data and retries after fifteen minutes',async()=>{
 let instant=now,calls=0;class RetryClock extends Date{static now(){return instant;}}
 const state={auctionTicks:{'600000':{date:'2026-11-13',ok:true,data:ticks('2026-11-13'),failAt:0}}};
 const c=vm.createContext({S:state,NP:{localDate:()=> '2026-11-16'},Date:RetryClock,
  em:{fetchAuctionTicks:async()=>{calls++;if(calls===1)throw Error('fixture');return ticks('2026-11-16');}}});
 vm.runInContext(fn(server,'auctionTicksFor'),c);
 assert.equal(await c.auctionTicksFor('600000'),null);assert.equal(state.auctionTicks['600000'].data.tradeDate,'2026-11-13');
 assert.equal(await c.auctionTicksFor('600000'),null);assert.equal(calls,1);
 instant+=16*60000;assert.equal((await c.auctionTicksFor('600000')).tradeDate,'2026-11-16');assert.equal(calls,2);assert.equal(state.auctionTicks['600000'].failAt,0);
});
test('cold-start unavailable pools cannot gain a requested date from undated stock lists',async()=>{
 const a=admission([],{prior:[],stocks:[stock('600002',{quoteAt:null})],derived:[{code:'600002',src:'derive',price:10}]});
 const previous=a.state.ztPool;await a.run();assert.equal(a.state.ztPool,previous);assert.equal(a.state.ztDay,'20261112');assert.equal(a.state.ztPoolFetchOk,false);
});
test('cold-start reconstruction preserves actual stock evidence without granting provider-pool facts',async()=>{
 const original=stock('600002',{quoteAt:Date.parse('2026-11-13T15:00:00+08:00')}),derived={code:'600002',src:'derive',price:10};
 const a=admission([],{prior:[],stocks:[original],derived:[derived]});await a.run();const row=a.state.ztPool[0];
 assert.ok(row,'only a supplier-dated close may reconstruct a missing provider pool');
 assert.equal(row.tradeDate,'2026-11-13');assert.equal(row.quoteAt,original.quoteAt);assert.equal(row.receivedAt,original.receivedAt);assert.equal(row.quoteSource,original.quoteSource);assert.equal(row.factEvidence,undefined);
});

test('actual refresh admits CLS only to readonly review, leaving the original strategy pool unchanged',async()=>{
 const rows=Array.from({length:37},(_,i)=>({code:String(600000+i),name:'样本',src:'em',tradeDate:'2026-11-13',sourceTradeDate:'2026-11-13',receivedAt:now}));
 rows.poolMeta={totalCount:37,receivedAt:now};
 const cls={status:'available',complete:true,tradeDate:'2026-11-13',totalCount:38,fetchedCount:38,uniqueCount:38,
  items:Array.from({length:38},(_,i)=>({code:String(600000+i),name:i===37?'*ST样本':'样本',src:'cls',tradeDate:'2026-11-13',sourceTradeDate:'2026-11-13',quoteAt:null,
   reason:'源原因',reasonTradeDate:'2026-11-13',reasonSource:'cls',reasonDateStatus:'matched',sectorTags:['板块甲','板块乙']}))};
 const a=admission(rows,{cls});await a.run();assert.equal(a.state.ztPool.length,37);assert.equal(a.state.ztReviewPool.length,38);assert.equal(a.state.ztReviewPool[37].reason,'源原因');assert.equal(a.state.ztPool[0].reason,undefined);
});

test('limit-up pool restriction skips same-family curl but retains independent unverified THS observations',async()=>{
 let curlCalls=0,thsCalls=0;
 const c=vm.createContext({Date,EMX:'https://eastmoney.invalid',get:async()=>{throw Object.assign(Error('restricted'),{code:'MARKET_RESTRICTED'});},
 curlGet:async()=>{curlCalls++;throw Error('must not bypass cooldown');},fetchZTPoolThs:async()=>{thsCalls++;return [{code:'000001',price:10}];},_srcWarn(){},require:require('node:module').createRequire(path.join(root,'em.js'))});
 vm.runInContext(fn(emSource,'fetchZTPool'),c);const rows=await c.fetchZTPool('20261113');
 assert.equal(curlCalls,0);assert.equal(thsCalls,1);assert.equal(rows.length,1);
 assert.equal(rows[0].sourceDateStatus,'unknown');assert.equal(rows[0].tradeDate,null);assert.equal(rows[0].canNotify,false);
 c.fetchZTPoolThs=async()=>[];await assert.rejects(c.fetchZTPool('20261113'),{code:'MARKET_RESTRICTED'});
});

const streakBasis=require('../src/core/limit-up-supplement').supplementStreakEvidence;
const analysis=require('../analysis');
const derive=vm.runInNewContext('('+fn(server,'deriveStreakFromRows')+')',{A:analysis});
const previous=d=>({'2026-11-16':'2026-11-13','2026-11-13':'2026-11-12','2026-11-12':'2026-11-11'}[d]);
const closeAt=Date.parse('2026-11-16T15:02:00+08:00');
const seal={code:'600000',name:'浦发银行',priceBasis:'unadjusted',src:'derive',price:12.1,
 preClose:11,quoteSource:'tencent',tradeDate:'2026-11-16',quoteAt:closeAt,receivedAt:closeAt+1200};
const settled={src:'ths',adjust:'qfq',frequency:'1d',receivedAt:Date.parse('2026-11-13T15:30:00+08:00'),
 rows:['2026-11-11','2026-11-12','2026-11-13'].map((date,i)=>({
 date,open:10,high:11,low:9,close:i===2?11:10,volume:500,pct:i===2?10:0}))};
test('derived seals distinguish a proved first board, a continued streak and an unproved lower bound',()=>{
 const count=(k,row=seal)=>streakBasis(row,k,'20261116',{derive,previous,now:closeAt+3000});
 const verified=count(settled);
 assert.equal(verified.limitUpCount,2);
 assert.equal(verified.streakEvidence.breakDay,'2026-11-12');
 assert.equal(verified.streakEvidence.through,'2026-11-13');
 const first=structuredClone(settled);
 Object.assign(first.rows.at(-1),{pct:0,open:11});first.rows[1].close=11;
 assert.equal(count(first).limitUpCount,1);
 const provisional={...settled,receivedAt:closeAt,rows:[...settled.rows,{date:seal.tradeDate,pct:0}]};
 assert.deepEqual(count(provisional).limitUpCount,2);
 assert.equal(count({...settled,rows:settled.rows.slice(1)}).streakMissingReason,'shortHistory');
 assert.equal(count({...settled,rows:settled.rows.slice(0,-1)}).streakMissingReason,'wrongSession');
 assert.equal(count(settled,{...seal,preClose:9}).streakMissingReason,'previousCloseMismatch');
 for(const [key,value] of [['date','2026-11-10'],['mock',true],['code','600001'],['volume',0],['pct',null]]){
   const k=structuredClone(settled);k.rows[1][key]=value;
   assert.equal(count(k).limitUpCount,null,key);
 }
 for(const patch of [{adjust:'hfq'},{receivedAt:closeAt+4000},{receivedAt:0},{synthetic:true},{rows:[]}]){
   assert.equal(count({...settled,...patch}).limitUpCount,null);
 }
});
test('supplement only retries missing history and never upgrades an unavailable streak to first board',async()=>{
 const reads=[],ctx=vm.createContext({require:id=>{
     assert.equal(id,'./src/core/limit-up-supplement');
     return {supplementStreakEvidence:(row,k,day,options)=>streakBasis(row,k,day,{...options,now:closeAt+3000})};
   },
   prevTradeDay:d=>previous(d.slice(0,10)),deriveStreakFromRows:derive,console:{warn(){}},
   klineRows:async (code,n,{receipt,cacheOnly})=>{
     reads.push([code,cacheOnly]);
     if(code==='600001'&&cacheOnly)return [];
     if(code==='600002')throw Error('no data');
     if(code==='600003')return [];
     receipt.meta={snapshot:settled};return settled.rows;
   }});
 vm.runInContext(fn(server,'enrichMissedStreak'),ctx);
 const rows=[seal,{...seal,code:'600001'},{...seal,code:'600002'},{...seal,code:'600003'},{src:'em',limitUpCount:3}].map(r=>({...r}));
 await ctx.enrichMissedStreak(rows,'20261116');
 assert.deepEqual(rows.map(r=>r.limitUpCount),[2,2,null,null,3]);
 assert.deepEqual(reads,[['600000',true],['600001',true],['600001',false],['600002',true],['600003',true],['600003',false]]);
 assert.equal(rows[2].streakMissingReason,'readFailed');
 assert.equal(rows[3].streakMissingReason,'missingHistory');
});

test('unknown sectors cannot form a mainline, even when a previous cached group remains',()=>{
 const c=vm.createContext({S:{ztDay:'20261116',ztPool:[
   ...Array.from({length:50},()=>({sector:'未知',limitUpCount:1})),{sector:'银行',limitUpCount:2}]},
   GEO_BOARD_RE:/^地域$/,fundsNumber:v=>v});
 vm.runInContext(fn(server,'boardHeight')+'\n'+fn(server,'computeMainline')+'\n'+fn(server,'isMainlineStock'),c);
 const groups=c.computeMainline().items;
 assert.equal(groups.length,1);assert.equal(groups[0].sector,'银行');
 c.S.mainline={items:[...groups,{sector:'未知',count:50,maxLb:4}]};
 const check=sector=>c.isMainlineStock({sector},{theme:sector,score:0}).ok;
 assert.equal(check('未知'),false);
 assert.equal(check('银行'),true);
 const unknown=analysis.buildZTReason({zt:{sector:'未知'},sectorZT:50});
 assert.doesNotMatch(unknown,/首板|全天未开板|封单偏弱|板块爆发|缩量加速/);
 assert.match(unknown,/开板次数未取得/);
 const actual=analysis.buildZTReason({zt:{sector:'银行',breakCount:0,sealAmount:0,limitUpCount:1},sectorZT:3,sealRatio:0});
 assert.match(actual,/全天未开板/);assert.match(actual,/首板/);
});

test('live momentum rejects old rows and rechecks the oldest contributing tick after awaiting K lines',async()=>{
 let tick=now;
 const marketDisplaySession=()=>({trading:true,day:'20261116'});
 const live={marketDisplaySession,exchangeRoster:{forDay:()=>null},Date:class extends Clock{static now(){return tick;}},require:require('node:module').createRequire(path.join(root,'server.js'))};
 const recent=momentumRow('000002',{quoteAt:now-600000});
 const a=scanner([stock(),recent],live);
 assert.equal((await a.scan()).count,null); // A missing publication clock cannot authorize even a fresh row.
 a.c.S.stocksAt=now;
 const result=await a.scan();
 assert.equal(result.count,1);
 assert.equal(result.invalidQuote,1);
 assert.equal(result.items[0].code,'000002');
 tick++;
 assert.equal((await a.scan()).status,'unavailable');
 tick=now;
 const b=scanner([recent],{...live,klineRows:async()=>{tick++;return [];}});
 b.c.S.stocksAt=now;
 const expired=await b.scan();
 assert.equal(expired.status,'computing');
 assert.equal(expired.count,null);
 assert.equal(expired.items.length,0);
});

test('Eastmoney pool distinguishes missing, invalid, zero, window and continuous level',async()=>{
 for(const v of [null,undefined,'','   ',false,'-',-1,Infinity,'0x00',{},[]]){
  const payload=emWire(20261113);
  Object.assign(payload.data.pool[0],{hs:v,fund:v,zbc:v,lbc:v,amount:v,ltsz:v,p:v,fbt:v,zttj:{days:v}});
  const [row]=await pool(payload)('20261113');
  for(const k of ['turnover','sealAmount','breakCount','limitUpCount','amount','floatCap','price','firstSeal','streak'])assert.equal(row[k],null,k);
 }
 const payload=emWire(20261113);
 Object.assign(payload.data.pool[0],{hs:'0',fund:0,zbc:0,lbc:'2',amount:0,ltsz:0,fbt:93005,zttj:{days:8}});
 const [r]=await pool(payload)('20261113');
 assert.deepEqual([r.turnover,r.sealAmount,r.breakCount,r.amount,r.floatCap,r.limitUpCount,r.streak,r.firstSeal,r.price],[0,0,0,0,0,2,8,'093005',11]);
});

test('incomplete board height cannot become first, drive Top 5 or assign relative roles',()=>{
 const a={sector:'银行',code:'600000',limitUpCount:2,amount:500},b={sector:'银行',code:'601000',limitUpCount:null,amount:1000};
 const S={ztPool:[a,b,{sector:'电力',code:'600001',limitUpCount:1}],ztBySector:{银行:[a,b]},ztDay:'20261116',stocks:[]};
 const c=vm.createContext({S,Date:Clock,require:require('node:module').createRequire(path.join(root,'server.js')),
  GEO_BOARD_RE:/^地域$/,fundsNumber:v=>v,themeKeyOf:r=>r.sector});
 vm.runInContext(['boardHeight','computeMainline','isMainlineStock','classifySectorRoles','buildZTRoleMap','themeStrengthOf','themePersistOf'].map(n=>fn(server,n)).join('\n'),c);
 for(const patch of [{limitUpCount:null},{limitUpCount:2,streakCont:false},{limitUpCount:'1'},{limitUpCount:-1},{limitUpCount:1.5}]){
  Object.assign(b,{streakCont:true},patch);
  S.mainline=c.computeMainline();
  assert.equal(S.mainline.items.length,0);
  assert.equal(S.mainline.incompleteGroups.find(g=>g.sector==='银行').lbSum,null);
  assert.equal(S.mainline.incompleteGroups.find(g=>g.sector==='银行').stocks.find(x=>x.code===b.code).lb,null);
  assert.equal(c.classifySectorRoles([a,b]).leader,null);
  assert.equal(c.buildZTRoleMap().get(b.code).lb,null);
  assert.equal(c.themePersistOf('银行').score,null);
  const strength=c.themeStrengthOf(a);assert.equal(strength.score,null);
  S.mainline={items:[{sector:'银行',count:2,maxLb:2}]};
  assert.equal(c.isMainlineStock(a,strength).ok,false);
 }
 Object.assign(b,{limitUpCount:1,streakCont:true});
 assert.equal(c.themeStrengthOf(a).inflowSum,null);
 S.stocks=[{code:a.code,mainInflow:1e8},{code:b.code,mainInflow:null}];
 assert.equal(c.themeStrengthOf(a).inflowSum,null);
 S.stocks[1].mainInflow=-1e8;
 assert.equal(c.themeStrengthOf(a).inflowSum,null);
 const proof={price:10,quoteAt:now-1000,receivedAt:now,quoteSource:'eastmoney',priceBasis:'unadjusted',
  fundsSource:'eastmoney',fundsMethod:'vendor-order-size-estimate',fundsUnit:'CNY',
  fundsSourceTimestamp:now-1000,fundsRetrievedAt:now};
 S.stocks=S.stocks.map(row=>({...row,...proof}));
 assert.equal(c.themeStrengthOf(a).inflowSum,0);
 S.stocks[1].fundsConflict=true;
 assert.equal(c.themeStrengthOf(a).inflowSum,null);
 const complete=c.computeMainline();assert.equal(complete.items[0].lbSum,3);
 assert.equal(complete.items[0].maxLb,2);assert.equal(c.classifySectorRoles([a,b]).leader,a);
 assert.equal(c.themePersistOf('银行').score,25);
 assert.equal(c.classifySectorRoles([a,{...b,limitUpCount:0,strong:true}]).leader,a);
});
test('untimed or conflicting order-size data cannot cross the original mainline admission threshold',()=>{
 const ztPool=[0,1,2,3].map(i=>({code:String(600001+i),sector:'银行',limitUpCount:i?1:3}));
 const proof={price:10,quoteAt:now-600000,receivedAt:now-5000,quoteSource:'eastmoney',priceBasis:'unadjusted',
  fundsSource:'eastmoney',fundsMethod:'vendor-order-size-estimate',fundsUnit:'CNY',
  fundsSourceTimestamp:now-600000,fundsRetrievedAt:now-5000,mainInflow:12500000};
 const rows=ztPool.map(({code})=>({code,...proof}));
 const S={ztPool,ztDay:'20261116',stocks:rows};
 let clock=now;
 const DateFixture=class extends Date{static now(){return clock;}};
 const c=vm.createContext({S,Date:DateFixture,require:require('node:module').createRequire(path.join(root,'server.js')),themeKeyOf:r=>r.sector});
 vm.runInContext(['boardHeight','isMainlineStock','classifySectorRoles','themeStrengthOf'].map(n=>fn(server,n)).join('\n'),c);
 const first=ztPool[0];
 const verify=(sum,score,allowed)=>{
  const strength=c.themeStrengthOf(first);
  assert.equal(strength.inflowSum,sum);
  assert.equal(strength.score,score);
  assert.equal(c.isMainlineStock(first,strength).ok,allowed);
 };
 verify(5e7,40,true);
 for(const patch of [{fundsSourceTimestamp:null},{fundsConflict:true},{symbol:'600999'},
  {fundsMethod:'vendor-active-order-estimate',fundsSource:'ths'},
  {quoteAt:now-600001,fundsSourceTimestamp:now-600001}]){
  S.stocks=[...rows.slice(0,-1),{...rows.at(-1),...patch}];
  verify(null,36,false);
 }
 S.stocks=[...rows,rows[0]];
 verify(null,36,false);
 S.stocks=rows;S.ztDay='20261113';
 verify(null,36,false);
 const close=Date.parse('2026-11-16T15:00:00+08:00');
 clock=close+3600000;S.ztDay='20261116';
 S.stocks=rows.map(row=>({...row,quoteAt:close,receivedAt:close+1000,fundsSourceTimestamp:close,
  fundsRetrievedAt:close+1000,quoteFreshness:'stale'}));
 verify(null,36,false);
 assert.equal(c.themeStrengthOf(first,{closedDay:'2026-11-16'}).inflowSum,5e7);
 assert.equal(c.themeStrengthOf(first,{closedDay:'2026-11-13'}).inflowSum,null);
});
test('a stale day probe cannot replace newer strategy or review rows even after enrichment',async()=>{
 const rows=[{code:'600000',src:'em',tradeDate:'2026-11-13',sourceTradeDate:'2026-11-13',receivedAt:now-1000}];
 for(const when of ['before','enrich','review']){
  const a=admission(rows),fresh=[{code:'600999',tradeDate:'2026-11-16'}];
  const newer=()=>Object.assign(a.state,{ztPool:fresh,ztDay:'20261116',ztDayProbed:true});
  if(when==='before')newer();
  if(when==='review')a.state.ztReviewPoolMeta={tradeDate:'2026-11-16'};
  if(when==='enrich')a.context.enrichZTPoolMeta=async()=>newer();
  await a.run();
  if(when==='review')assert.equal(a.state.ztReviewPoolMeta.tradeDate,'2026-11-16');
  else {assert.equal(a.state.ztPool,fresh);assert.equal(a.state.ztDay,'20261116');}
 }
});
test('momentum ranks only known sectors by the original finite score without dropping unknown-sector stocks',async()=>{
 const h=scanner([datedSpeed(),datedSpeed('000002'),datedSpeed('000003')],{
  sectorOfStock:x=>x.code==='000001'?'未知':'电子',sectorHeat:()=>({hot:true,rank:3})
 });h.c.S.sectorsDay='20261116';const r=await h.scan({board:'main',max:3});
 assert.equal(r.count,3);
 assert.deepEqual(Array.from(r.sectorView,g=>[g.name,g.n,g.avgPct,g.secScore]),[['电子',2,4,47]]);
});
test('quant groups require all returns, preserve true zero, hit IDs, and the hot sector bonus',()=>{
 const {c}=scanner([],{sectorHeat:name=>({hot:name==='乙',rank:name==='乙'?2:35})});
 const rows=[{sector:'甲',pct:0,hitIds:[1]},{sector:'乙',pct:1.5},{sector:'丙',pct:null},{sector:'丙',pct:10},{sector:' 未知 ',pct:9}];
 assert.equal(c.rankedPoolSectors(rows).length,0);
 const tradeDate='2026-11-16',x={code:'000009',sector:'乙',tradeDate,sourceTradeDate:tradeDate,receivedAt:now,src:'em'};
 const merged=require('../src/core/limit-review-pool').mergeLimitReviewPools({tradeDate,eastmoneyRows:[x],
  eastmoneyMeta:{totalCount:1,receivedAt:now},cls:{status:'available',complete:true,source:'cls',tradeDate,
   totalCount:1,fetchedCount:1,uniqueCount:1,items:[{...x,src:'cls'}]}});
 assert.equal(merged.meta.totalCount,null);
 Object.assign(c.S,{sectorsDay:'20261116',ztDay:'20261116',ztPool:[x],ztBySector:{乙:[x]},ztReviewPool:merged.rows,ztReviewPoolMeta:merged.meta});
 const groups=c.rankedPoolSectors(rows);
 assert.deepEqual(Array.from(groups,g=>[g.name,g.avgPct,g.secScore]),[['乙',1.5,30],['甲',0,10]]);
 assert.deepEqual(groups[1].picks[0].hitIds,[1]);
});

function momentumFixture(rows){
 let t=now,roster=null;
 const reads=[];
 const h=scanner(rows,{
  marketDisplaySession:()=>({trading:true,day:'20261116'}),
  Date:class extends Clock{static now(){return t;}},
  exchangeRoster:{forDay(){return roster;}},
  require:require('node:module').createRequire(path.join(root,'server.js')),
  klineRows:async code=>{reads.push(code);return [];}
 });
 h.c.S.stocksAt=now-500;h.c.S.stocksVersion='1'.repeat(64);
 return {...h,reads,advance(ms){t+=ms;},set(codes,id='a',at=now-2000){
  roster={day:'2026-11-16',codes:new Set(codes),receivedAt:at,sha256:id.repeat(64)};
 }};
}
const momentumRow=(code,extra={})=>stock(code,{quoteAt:now-1500,quoteSource:'eastmoney',priceBasis:'unadjusted',canNotify:true,...extra});
test('momentum excludes nonmembers before scoring, reconciles coverage and expires the cache on roster replacement',async()=>{
 const a=momentumFixture([momentumRow('000001'),momentumRow('000002'),stock('000003'),momentumRow('000004',{speed:null})]);
 a.set(['000001','000003','000004','000005']);
 const first=await a.scan();
 assert.deepEqual(a.reads,['000001']);
 assert.equal(first.count,1);
 const x=first.momentumScope;
 assert.deepEqual([x.expectedListed,x.outsideListing,x.listedWithoutSource,x.receivedRows,x.invalidQuote,x.eligibleQuotes,x.missingInputs],[4,1,1,4,1,2,1]);
 assert.equal(first.completeForScope,false);
 assert.equal(await a.scan(),first);
 a.set(['000002'],'b');
 assert.equal((await a.scan()).items[0].code,'000002');
});
test('momentum stops daily enrichment before another request after expiry or roster change',async()=>{
 for(const method of ['expiry','roster']){
  const a=momentumFixture([momentumRow('000001'),momentumRow('000002')]);
  a.set(['000001','000002']);
  a.c.klineRows=async code=>{a.reads.push(code);if(method==='expiry')a.advance(598501);else a.set(['000002'],'b');return []};
  const r=await a.scan();
  assert.equal(a.reads.length,1);assert.equal(r.status,'computing');assert.equal(r.count,null);
 }
});
test('momentum cannot certify a zero from missing fields, unknown roster, or all outside rows',async()=>{
 const a=momentumFixture([momentumRow('000001',{amount:null})]);
 const r=await a.scan();assert.equal(r.count,null);assert.equal(r.momentumScope.expectedListed,null);
 a.set(['000002']);
 const outside=await a.scan();assert.equal(outside.count,null);assert.equal(outside.momentumScope.outsideListing,1);
});
test('momentum keeps repeated outside rows distinct from rejected inside quotes',async()=>{
 const a=momentumFixture([momentumRow('000001',{pct:1}),momentumRow('000002'),momentumRow('000002')]);
 a.set(['000001']);
 const r=await a.scan();
 assert.equal(r.invalidQuote,0);assert.equal(r.status,'empty');
 assert.equal(r.momentumScope.outsideListing,1);assert.equal(r.momentumScope.outsideRows,2);
 assert.equal(r.momentumScope.eligibleQuotes,1);
});
test('momentum previews and obsolete scans leave the real shared score history untouched',async()=>{
 const a=momentumFixture([momentumRow('000001')]);
 a.set(['000001']);
 const hist=new Map();
 a.c._scoreHist=hist;
 vm.runInContext(server.match(/function commitScanScores\(staged,batchCurrent\) \{[\s\S]*?\n\}/)[0],a.c);
 vm.runInContext(server.match(/function scoreSmoothOf\(code, raw, dryRun = false\) \{[\s\S]*?\n\}/)[0],a.c);
 await a.scan();assert.equal(hist.size,0);
 await a.scan({internal:true});assert.equal(hist.get('000001').hist.length,1);
 await a.scan({internal:true});assert.equal(hist.get('000001').hist.length,1);
 const before=JSON.stringify([...hist]);
 a.c.klineRows=async()=>{a.set(['000002'],'b');return [];};
 assert.equal((await a.scan({internal:true,force:true})).status,'computing');
 assert.equal(JSON.stringify([...hist]),before);
 a.set(['000001'],'c');
 a.c.klineRows=async()=>{a.c.scoreSmoothOf('000001',80);return [];};
 assert.equal((await a.scan({internal:true,force:true})).status,'computing');
 assert.equal(hist.get('000001').hist.length,2);
});

test('momentum keeps 15 seconds on internal signals and requires native speed in both lanes',async()=>{
 const a=momentumFixture([momentumRow('000001',{quoteAt:now-15000})]);
 a.set(['000001']);
 assert.equal((await a.scan({internal:true})).count,1);
 a.advance(1);
 assert.equal((await a.scan({internal:true})).status,'unavailable');
 const preview=await a.scan();
 assert.equal(preview.count,1);assert.equal(preview.items[0].canNotify,false);
 const b=momentumFixture([momentumRow('000001',{quoteSource:'tencent'})]);
 b.set(['000001']);
 for(const internal of [true,false])assert.equal((await b.scan({internal})).momentumScope.missingInputs,1);
});
test('momentum never uses untimed or active-side flows as main capital and drops expired bonus',async()=>{
 const proof={mainInflow:20000000,mainPct:12,fundsMethod:'vendor-order-size-estimate',fundsUnit:'CNY',
   fundsSource:'eastmoney',fundsSourceTimestamp:now-1500,fundsRetrievedAt:now-1000};
 for(const patch of [{fundsSourceTimestamp:null},{fundsSourceTimestamp:now-1700},{fundsMethod:'vendor-active-order-estimate'},{}]){
   const a=momentumFixture([momentumRow('000001',{...proof,...patch})]);a.set(['000001']);
   const first=(await a.scan()).items[0],valid=!Object.keys(patch).length;
   assert.equal(first.mainPct,valid?12:null);assert.equal(first.mainInflow,valid?20000000:null);
   a.advance(13501);
   const second=(await a.scan()).items[0];assert.equal(second.mainPct,null);
   assert.equal(first.rawScore,valid?47:32);assert.equal(second.rawScore,32);
 }
});
test('off-session momentum cannot revive raw capital or use unsupported speed fields',async()=>{
 const original=datedSpeed('000001',{mainInflow:2e7,mainPct:12});
 const a=scanner([original,stock('000002'),datedSpeed('000003',{speedStatus:'derived'})]);
 const r=await a.scan();
 assert.equal(r.items.length,1);
 assert.equal(r.items[0].code,'000001');assert.equal(r.items[0].rawScore,32);
 assert.equal(r.items[0].mainInflow,null);assert.equal(r.items[0].mainPct,null);
});
test('momentum splits certain exclusions from unresolved missing speed, without certifying zero',async()=>{
 const rows=[momentumRow('000001',{pct:1,speed:null}),momentumRow('000002',{speed:null}),
  momentumRow('000003',{amount:1e8,speed:null}),momentumRow('688001',{speed:null})];
 const a=momentumFixture(rows);
 a.set(rows.map(r=>r.code));
 const r=await a.scan(),c=r.momentumScope;
 assert.deepEqual([c.eligibleQuotes,c.outsideBoard,c.inScope,c.missingInputs,c.ruleExcluded,c.undetermined,c.missingSpeed,c.qualified],[4,1,3,3,2,1,1,0]);
 assert.equal(r.count,null);
 assert.equal(c.zeroHitsVerified,false);
 assert.deepEqual(a.reads,[]);
});

test('an unresolved momentum batch is shared only while its exact publication is current',async()=>{
 const a=momentumFixture([momentumRow('000001',{speed:null})]);
 a.set(['000001']);
 const first=await a.scan();
 assert.equal(first.count,null);
 assert.equal(first.status,'unavailable');
 a.advance(500);
 assert.equal(await a.scan(),first);
 const forced=await a.scan({force:true});
 assert.notEqual(forced,first);
 assert.equal(await a.scan(),forced);
 a.c.S.stocksVersion='2'.repeat(64);
 const next=await a.scan();
 assert.notEqual(next,forced);
 a.advance(30000);
 assert.notEqual(await a.scan(),next);
 assert.equal((await a.scan({internal:true})).momentumScope?.validUntil,undefined);
});

test('mixed momentum evidence identifies only unresolved symbols and keeps the known hit',async()=>{
 const a=momentumFixture([momentumRow('000001'),momentumRow('000002',{speed:null})]);
 a.set(['000001','000002']);
 const r=await a.scan();
 assert.equal(r.status,'ready');
 assert.equal(r.total,1);
 assert.equal(r.items[0].code,'000001');
 assert.equal(r.items[0].canTrade,false);
 assert.equal(r.momentumScope.pendingInputs[0].code,'000002');
 assert.equal(r.momentumScope.undetermined,1);
 assert.match(r.note,/另有 1 只未判定/);
 const {momentumDiagnostic}=await import('../public/nova/market.js');
 const reply={...r,snapshotDay:'20261116',marketFrozen:false,freezeUnavailable:false,
  snapshotRetained:false,boardFallback:false};
 assert.equal(momentumDiagnostic(reply,'all',now),r.momentumScope);
 for(const patch of [{total:2},{count:null},{items:[{...r.items[0],code:'000002'}]},
  {items:[{...r.items[0],canTrade:true}]},{marketFrozen:true}]){
  assert.equal(momentumDiagnostic({...reply,...patch},'all',now),null);
 }
 assert.equal(r.completeForScope,false);
});

test('momentum cannot score native f22 received after the original publication',async()=>{
 const {supplementQuoteFields}=require('../src/core/quote-observation-view');
 for(const internal of [false,true]){
  const receiver=momentumRow('000001',{quoteSource:'tencent',speed:null});
  const donor=momentumRow('000001',{speed:0.345,receivedAt:now-499});
  const row=supplementQuoteFields(receiver,donor,now);
  assert.equal(row.speed,donor.speed);
  const f=momentumFixture([row]);f.set([row.code]);
  const result=await f.scan({internal});
  assert.equal(result.items.length,0);
  assert.equal(result.momentumScope.missingSpeed,1);
  assert.equal(result.count,null);
 }
});

test('momentum preserves exact native f22 at the publication boundary for review',async()=>{
 const {supplementQuoteFields,quoteRecordId}=require('../src/core/quote-observation-view');
 const {momentumSpeedLine}=await import('../public/nova/market.js');
 for(const speed of [0,0.345]){
  const price=momentumRow('000001',{quoteSource:'tencent',speed:null});
  const donor=momentumRow('000001',{speed,receivedAt:now-500});
  const merged=supplementQuoteFields(price,donor,now);
  const f=momentumFixture([merged]);f.set([price.code]);
  const item=(await f.scan()).items[0];
  assert.equal(item.speedObservation.value,speed);
  assert.equal(item.speedObservation.priceRecordId,quoteRecordId(price));
  assert.equal(item.speedObservation.recordId,quoteRecordId(donor));
  assert.ok(momentumSpeedLine(item).includes('原生涨速 '+speed+'%（同刻补齐）'));
  for(const patch of [{code:'000002'},{price:item.price+1},{quoteAt:now}]){
   assert.match(momentumSpeedLine({...item,...patch}),/待核对/);
  }
 }
});
