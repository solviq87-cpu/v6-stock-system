'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {assessDailyBarFinality}=require('../src/core/a-share-calendar');
const continuity=require('../src/core/kline-source-continuity');
const adapters=[require('../src/strategy/cached-kline-adapter').adaptCachedKline,require('../src/strategy/research-v2-cached-kline-adapter').adaptCachedKline];
const at=s=>Date.parse(s+'+08:00'),mid=at('2026-11-25T14:00:00'),after=at('2026-11-25T15:20:00'),tomorrow=at('2026-11-26T09:00:00');
const row=date=>({date,open:10,high:11,low:9,close:10,volume:100});
const rows=Array.from({length:30},(_,i)=>row(new Date(Date.UTC(2026,9,27+i)).toISOString().slice(0,10)));
test('an original intraday daily bar is not finalized by midnight or later cache rewrites',()=>{
 assert.equal(assessDailyBarFinality('2026-11-25',{observedAt:mid,now:tomorrow}).usable,false);
 for(const adapt of adapters){
  assert.equal(adapt('000001',{rows,receivedAt:mid,adjust:'qfq'},{cachedAt:after,now:after}).stock,null);
  assert.equal(adapt('000001',{rows,receivedAt:mid,adjust:'qfq'},{cachedAt:tomorrow,now:tomorrow}).stock,null);
  const good=adapt('000001',{rows,receivedAt:after,adjust:'qfq'},{cachedAt:tomorrow,now:tomorrow});
  assert.equal(good.error,null);assert.equal(good.stock.feed.timestamp,after);
 }
});
test('explicitly incompatible adjustment, aliases and minute intervals cannot enter daily research',()=>{
 for(const adapt of adapters)for(const meta of [{adjust:'unadjusted'},{adjust:'qfq',adjustment:'hfq'},{frequency:'5m'},{period:'1m'}]){
  assert.equal(adapt('000001',{rows,receivedAt:after,...meta},{cachedAt:after,now:after}).stock,null);
 }
});
test('daily provider rows reject duplicates, descending dates, minute labels and future dates',()=>{
 const a=row('2026-11-24'),b=row('2026-11-25');
 assert.equal(continuity.dailyProviderRowsValid([a,b],after),true);
 for(const bad of [[a,a],[b,a],[row('2026-11-25 09:31')],[row('2026-11-26')],[{...a,high:1}],[{...a,volume:-1}]]){
  assert.equal(continuity.dailyProviderRowsValid(bad,after),false);
 }
});
test('missing exchange sessions remain explicit without fabricated bars',()=>{
 const a=row('2026-11-23'),b=row('2026-11-25');
 const result=continuity.auditKlineSourceContinuity({primaryBars:[a,b],fallbackBars:[],expectedDates:['2026-11-23','2026-11-24','2026-11-25']});
 assert.equal(result.complete,false);assert.deepEqual(result.gaps,['2026-11-24']);assert.equal(result.bars.length,2);
});
test('Tencent raw day response cannot impersonate adjusted stock history',async()=>{
 const fs=require('node:fs'),path=require('node:path');
 const source=fs.readFileSync(path.join(__dirname,'../em.js'),'utf8');
 const start=source.indexOf('async function fetchKlineTx('),end=source.indexOf('\n}\n',start)+2;
 const fn=new Function('txMarket','txRaw','txJSON','require','Date',source.slice(start,end)+';return fetchKlineTx;');
 const daily=[['2026-11-25','10','10','11','9','100']];
 const make=payload=>fn(()=> 'sz',()=> '000001',async()=>({data:{sz000001:payload}}),id=>id==='./src/core/public-market'?require('../src/core/public-market'):continuity,{now:()=>after});
 assert.equal(await make({day:daily})('000001'),null);
 const adjusted=await make({qfqday:daily})('000001');assert.equal(adjusted.adjust,'qfq');
 assert.equal(adjusted.rows[0].amount,100000);assert.equal(adjusted.amountMethod,'close-times-volume-estimate');
 const legacy={...adjusted.rows[0],amount:0};
 const zero={...legacy,date:'2026-11-26',volume:0};
 const page=require('../src/core/kline-read-pagination').paginateKlineRows([legacy,zero]);
 assert.equal(page.rows[0].amount,null);assert.equal(page.rows[1].amount,0);assert.equal(legacy.amount,0);
 // 0.000001 is a Shenzhen equity. Only the Shanghai key identifies the index.
 assert.equal(await make({day:daily})('0.000001'),null);
 const sh=payload=>fn(()=> 'sh',()=> '000001',async()=>({data:{sh000001:payload}}),require('node:module').createRequire(path.join(__dirname,'../em.js')),{now:()=>after});
 const index=await sh({day:daily})('1.000001');assert.equal(index.adjust,'unadjusted');
 assert.equal(index.indexCode,'1.000001');assert.equal(index.code,undefined);
 assert.equal(await sh({day:daily,code:'sz000001'})('1.000001'),null);
 assert.equal(await sh({day:daily,qt:{sh000001:['','','600000']}})('1.000001'),null);
 assert.equal(await make({qfqday:[...daily,...daily]})('000001'),null);
});

test('index history binds both exchange and code, and never spends an equity-only request',async()=>{
 const fs=require('node:fs'),path=require('node:path');
 const source=fs.readFileSync(path.join(__dirname,'../em.js'),'utf8');
 const pick=name=>{
  const start=source.indexOf('async function '+name+'(');
  assert.ok(start>0);
  return source.slice(start,source.indexOf('\n}\n',start)+2);
 };
 const make=new Function('get','require','Date',"const EMH='';"+pick('fetchKlineEM')+';return fetchKlineEM;');
 const meta={code:'000001',market:1,klines:['2026-11-25,11,10,11,9,100,100000']};
 const read=extra=>make(async()=>({data:{...meta,...extra}}),()=>continuity,{now:()=>after})('1.000001');
 const index=await read({});
 assert.equal(index.indexCode,'1.000001');assert.equal(index.code,undefined);
 for(const bad of [{market:0},{market:null},{market:'0'},{code:undefined},{code:'600000'}])assert.equal(await read(bad),null);
 let calls=0;
 const ths=new Function('thsGet','thsKlineDown',"const THS_LINE='';let _thsKFail=0;const THS_K_FAIL_MAX=10;"+pick('fetchKlineThs')+';return fetchKlineThs;')(async()=>{calls++;return ''},()=>false);
 assert.equal(await ths('1.000001'),null);assert.equal(calls,0);
});

test('mobile index warning rechecks the original receipt, session and close, even after cache restore',()=>{
 const fs=require('node:fs'),path=require('node:path');
 const entry=path.join(__dirname,'../server.js'),source=fs.readFileSync(entry,'utf8');
 const start=source.indexOf('function indexDisciplineReadout(');
 assert.ok(start>0);
 const read=new Function('require','A','isTradeDay','prevTradeDay',
  source.slice(start,source.indexOf('\n}',start)+2)+';return indexDisciplineReadout;')(
   require('node:module').createRequire(entry),require('../analysis'),()=>true,()=> '2026-11-24');
 const d={indexCode:'1.000001',source:'tx',day:'2026-11-25',previousDay:'2026-11-24',
   signal:'exit',prevHigh:11,prevLow:9,close:8,at:after,fresh:true};
 const result=read(d,after);
 assert.equal(result.signal,'exit');assert.equal(result.fresh,true);
 assert.equal(result.canNotify,false);assert.equal(result.canTrade,false);
 for(const bad of [{source:null},{indexCode:'0.000001'},{previousDay:'2026-11-23'},{at:after+1},
  {at:null},{day:'2026-11-26'},{signal:'entry'},{prevLow:12},{close:null}])assert.equal(read({...d,...bad},after),null);
 assert.equal(read({...d,at:mid},mid).signal,null);
 assert.equal(read({...d,at:mid},tomorrow).signal,null);
 assert.equal(read({...d,at:mid,signal:'entry',close:12},mid).signal,'entry');
 assert.equal(read({...d,signal:'flat',close:11},after).signal,'flat');
 assert.equal(read(d,after+30*60*1000).fresh,false);
 assert.equal(read(d,tomorrow).fresh,false);
 assert.equal(read({...d,at:tomorrow},tomorrow).fresh,false);
});
