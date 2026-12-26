'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const load=require('node:module').createRequire(require.resolve('../server.js'));
const {auctionSourceRows}=load('./src/core/auction-source-rows');
const server=fs.readFileSync(require.resolve('../server.js'),'utf8'),em=fs.readFileSync(require.resolve('../em.js'),'utf8');
const archive=require('../../docs/validation/fayo-1149-opening180.json').liveCutoff;
const roster=require('../../docs/validation/fayo-data-capability-20261211/real-intake-20261212/securities.json');
const day=archive.day,tick=archive.indicative.find(r=>r.code==='002617');
const listed=roster.rows.find(r=>r.exchange==='SZSE'&&r.symbol===tick.code&&r.reportedStatus==='listed');
const now=tick.knownAt;
function body(src,name){
 let a=src.indexOf('function '+name+'(');assert.ok(a>=0,name);
 if(src.slice(a-6,a)==='async ')a-=6;
 const b=src.indexOf('\n}',a);assert.ok(b>a,name);return src.slice(a,b+2);
}
const adapter=vm.createContext({require:load});
for(const name of ['batchQuoteAtPublication','normalizeStock','orderSizeFields','observedFlowNumber'])vm.runInContext(body(em,name),adapter);
// An original dated auction tick is held constant. The companion quote is
// controlled input to the original adapter, not a historical market-cap claim.
function companion(at=tick.quoteAt,patch={}){
 const q=adapter.normalizeStock({f12:tick.code,f13:0,f14:tick.name,f124:at/1000,f2:tick.price,f3:tick.openPct,
  f18:tick.preClose,f26:listed.declaredListingDate,f20:150e8,f21:36e8},{receivedAt:at+500});
 return {...q,...patch};
}
const old=()=>companion(Date.parse('2026-12-18T14:59:00+08:00'));
const read=(q,r=tick,at=now,phase=2)=>auctionSourceRows([q],phase,at,{day,indicativeObserved:[r]})[0];
async function capture(stock,indicative=tick,at=now,hasRoster=true){
 class Clock extends Date {
  constructor(...a){super(...(a.length?a:[at]));}static now(){return at;}
  getHours(){return new Date(+this+28800000).getUTCHours();}
  getDay(){return new Date(+this+28800000).getUTCDay();}
 }
 const gate=load('./src/core/research-calendar-source').readResearchCalendar({asOf:at,symbol:stock.code});
 const c=vm.createContext({Date:Clock,console:{log(){},warn(){}},require:load,A:load('./analysis'),
  S:{stocks:[stock],sectors:[],ztBySector:{}},todayStr:()=>day.replaceAll('-',''),isTradeDay:()=>gate.tradeDates.includes(day),
  marketDisplaySession:()=>({day}),marketRecovery:()=>({display:()=>null}),
  sessionAuctionDisplay:()=>({day,indicativeObserved:[indicative]}),
  exchangeRoster:{forDay:()=>hasRoster?{receivedAt:listed.firstKnownAt,listedDates:new Map([[listed.symbol,listed.declaredListingDate]])}:null},
  auctionTicksFor:async()=>null,_aucEmptyWarnAt:0,
  inferLeader(){},inferZTProb(){},logAuctionSignals(){},saveAuctionSnapshot(){}});
 for(const key of ['auctionCaptureAllowed','auctionPhase','auctionPxOf','auctionBlocked','listedDaysAgo',
  'reviewSnapshotFields','auctionScoreOf','buildZTRoleMap','auctionTrapOf','captureAuction'])vm.runInContext(body(server,key),c);
 vm.runInContext(server.split('\n').find(x=>x.startsWith('function fundsNumber(')),c);
 return await c.captureAuction(false);
}
test('a same-day indicative tick cannot recruit yesterday’s capitalization or listing to enter the actual strong pool',async()=>{
 assert.equal(tick.openPct,4.91);assert.equal(tick.code,'002617');assert.ok(listed.firstKnownAt<now);
 const row=old(),before=structuredClone(row);
 const stale=await capture(row),fresh=await capture(companion()),future=await capture(companion(tick.quoteAt+60000));
 const proof=cases=>cases.map(a=>({phase:a.phase,valid:a.validCount,strong:a.strong.map(x=>({code:x.code,floatCap:x.floatCap,score:x.score}))}));
 console.log(JSON.stringify({day,code:tick.code,quoteAt:tick.quoteAt,knownAt:now,syntheticCompanion:true,past_current_future:proof([stale,fresh,future])}));
 assert.equal(stale.validCount,1);assert.equal(stale.strong.length,0);assert.equal(future.strong.length,0);
 assert.equal(fresh.strong.length,1);assert.equal(fresh.strong[0].score,22);
 assert.equal((await capture(row,tick,now,false)).blocked,1);
 assert.deepEqual(row,before);
});
test('indicative replay keeps both original provider contracts and withholds incompatible metadata only',()=>{
 for(const q of [old(),{...old(),withdrawn:true},...[
  {tradeDate:'2026-12-18'},{knownAt:now+1},{sourceAt:now+1},{listingIdentityUnknown:true},{receivedAt:now+1},{quoteAt:now+1},{receivedAt:tick.quoteAt-1},
  {sourceConflict:true},{quoteMode:'delayed'},{quoteSource:'sina'},{quoteSource:'mock'},{retracted:true},
  {baseAnalysisAllowed:false},{withdrawnAt:now-1},{listingSupplement:true},{preClose:tick.preClose+.01},
  {priceBasis:'qfq'},{suspended:true},{symbol:'600000'},{exchange:'SSE'},{eastmoneyMarketId:1}
 ].map(p=>companion(tick.quoteAt,p))]){
  const x=read(q);assert.ok(x);assert.equal(x.price,tick.price);assert.equal(x.quoteAt,tick.quoteAt);
  assert.equal(x.floatCap,null,JSON.stringify(q));assert.equal(x.mktcap,null);
  assert.equal(x.listedDate,null);assert.equal(x.amount,null);assert.equal(x.canNotify,false);
 }
 for(const provider of ['eastmoney','tencent']){
  const q=companion(tick.quoteAt,{quoteSource:provider});
  assert.equal(read(q).floatCap,36e8);assert.equal(read(q).mktcap,150e8);
 }
 assert.equal(read(companion(),{...tick,exchange:'SSE'}),undefined);
 const base=companion(tick.quoteAt,{quoteFreshness:'stale',quoteMissingReason:'stale',baseAnalysisAllowed:true,
  canNotify:false,canTrade:false});
 assert.ok(now-base.quoteAt>15000&&now-base.quoteAt<600000);
 assert.equal(read(base).floatCap,36e8);assert.equal(read(base).canNotify,false);assert.equal(read(base).canTrade,false);
 const dated=companion(tick.quoteAt,{knownAt:now,sourceAt:tick.quoteAt});
 assert.equal(read(dated).floatCap,36e8);
 const newer=companion(tick.quoteAt+20000);
 assert.equal(read(newer).floatCap,36e8);
 const first=archive.indicative.find(r=>r.code==='000586');
 const a=companion(first.quoteAt,{code:first.code,name:first.name,price:first.price,preClose:first.preClose});
 assert.equal(read(a,first,first.knownAt,1).floatCap,36e8);
 assert.equal(read({...a,withdrawn:true},first,first.knownAt,1).floatCap,null);
});
test('actual auction entry still uses only the original float-cap threshold, never the total preference',async()=>{
 for(const mktcap of [null,49e8,50e8,150e8,300e8,350e8]){
  const a=await capture(companion(tick.quoteAt,{mktcap,floatCap:35e8}));
  assert.equal(a.strong.length,1);assert.equal(a.strong[0].score,22);
  const b=await capture(companion(tick.quoteAt,{mktcap,floatCap:35e8-1}));
  assert.equal(b.strong.length,0);
 }
 const exception=archive.indicative.find(r=>r.code==='002045');
 const identity=roster.rows.find(r=>r.exchange==='SZSE'&&r.symbol===exception.code&&r.reportedStatus==='listed');
 const row=companion(exception.quoteAt,{listedDate:identity.declaredListingDate,code:exception.code,name:exception.name,price:exception.price,preClose:exception.preClose,floatCap:null});
 const result=await capture(row,exception,exception.knownAt,false);
 assert.equal(result.strong.length,1);assert.equal(result.strong[0].floatCap,null);
});
test('both indicative and matched rows keep units separate and suppress invalid cap claims',()=>{
 const at=Date.parse(day+'T09:25:00+08:00');
 for(const mode of [2,3]){
  const withCaps=patch=>mode===2?read(companion(tick.quoteAt,patch)):
   auctionSourceRows([companion(at,{open:tick.price,amount:1000,volume:100,...patch})],3,at+1000)[0];
  assert.equal(withCaps({}).floatCap,36e8);assert.equal(withCaps({}).mktcap,150e8);
  for(const patch of [{floatCapUnit:'亿元'},{floatCapConflict:true},{floatCap:-1},{floatCap:0},{floatCap:'8000000000'}]){
   assert.equal(withCaps(patch).floatCap,null);assert.equal(withCaps(patch).mktcap,150e8);
  }
  for(const patch of [{mktcapUnit:'万元'},{mktcapConflict:true},{mktcap:0},{mktcap:-1}]){
   assert.equal(withCaps(patch).mktcap,null);assert.equal(withCaps(patch).floatCap,36e8);
  }
  const conflict=withCaps({mktcap:20e8});assert.equal(conflict.floatCap,null);assert.equal(conflict.mktcap,null);
 }
});

test('the original ST/delisting gate sees valid risk names without trusting withdrawn or future labels',async()=>{
 for(const name of ['STTEST','*ST测试','测试退']){
  const flagged=companion(tick.quoteAt,{name});
  for(const [q,r] of [[flagged,tick],[companion(),{...tick,name}]]){
   const a=await capture(q,r);
   assert.equal(a.strong.length,0);assert.equal(a.subStrong.length,0);
   assert.match(a.blockedList[0].why,/ST/);assert.equal(a.blockedList[0].name,name);
   assert.equal(read(q,r).floatCap,null);
  }
  for(const q of [{...flagged,withdrawn:true},{...flagged,knownAt:now+1},{...flagged,sourceAt:now+1}]){
   assert.equal(read(q).name,tick.name);assert.equal(read(q).floatCap,null);
  }
 }
});
