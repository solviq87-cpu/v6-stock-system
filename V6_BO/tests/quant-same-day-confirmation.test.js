'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const server=require('node:fs').readFileSync(require.resolve('../server.js'),'utf8');
const source=server.slice(server.indexOf('async function* quantHistoryBatches('),
  server.indexOf('\n}',server.indexOf('async function quantPicksScan('))+2);
const code='600000',day='2026-12-21',prior='2026-12-18',now=Date.parse(day+'T10:05:00+08:00');
const days=[];
for(let t=Date.parse(day);days.length<61;t-=86400000){
  if(![0,6].includes(new Date(t).getUTCDay()))days.unshift(new Date(t).toISOString().slice(0,10));
}
async function scan({previous=false,mark=6.28,volume=250,pct=4,quote={},bar={},history={}}={}){
 const dates=previous?days.slice(0,-1):days;
 const rows=dates.map((date,i)=>{
   const last=i===dates.length-1,price=last?mark:+(4.82+.02*i).toFixed(2);
   return {date,open:price,high:price,low:price,close:price,volume:last?volume:100,turnover:4,pct:1,...(last?bar:{})};
 });
 const k={code,rows,src:'ths',adjust:'qfq',frequency:'1d',volumeUnit:'lots',sharesPerLot:100,
   receivedAt:previous?Date.parse(prior+'T16:00:00+08:00'):now-100,...history};
 const q={name:'隔离样本',code,tradeDate:day,price:mark,preClose:previous?mark:6,pct,turnover:1,
  quoteAt:now,receivedAt:now,quoteSource:'tencent',priceBasis:'unadjusted',volume,volumeUnit:'lots',floatCap:90e8,...quote};
 const S={stocks:[q],stocksAt:now,stocksVersion:'a'.repeat(64),klines:new Map([[code,k]]),
   ztDay:'20261221',ztDayProbed:true,ztBySector:{A:[{}]},mainline:{sourceDay:'20261221',items:[{sector:'A'}]}};
 const store=require('../src/core/v6-matches-snapshot').createV6MatchesSnapshotStore();
 const errors=[];
 const engine=vm.runInNewContext(source+'\nquantPicksScan;',{S,Date:class extends Date{static now(){return now;}},
   console:{error:(...v)=>errors.push(v.join(' '))},setImmediate,
   require:require('node:module').createRequire(require.resolve('../server.js')),A:require('../analysis'),
   exchangeRoster:{forDay:()=>null},_quantPicksCache:{},prevTradeDay:()=>prior,sectorOfStock:()=>'A',
   marketDisplaySession:()=>({trading:true,day:'20261221'}),capTooSmall:()=>false,
   reviewSnapshotFields:q=>q,measureSession:d=>days.includes(d),scoreSmoothOf:(_,score)=>({score}),
   rankedPoolSectors:()=>[],v6MatchesSnapshotStore:store});
 const result=await engine({force:true});
 assert.deepEqual(errors,[]);
 if(quote.volumeUnitConflict===true){
   assert.equal(result.totalScanned,0);
   assert.equal(result.scanCoverage.invalidQuote,1);
   assert.equal(store.page().status,'not-ready');
   return {hits:[]};
 }
 assert.equal(result.totalScanned,1,JSON.stringify(result));
 const page=store.page();
 assert.equal(page.snapshotId,result.snapshotId);
 assert.deepEqual(Array.from(page.items.flatMap(x=>x.hitIds),Number),Array.from(result.items.flatMap(x=>x.hitIds)));
 return {hits:Array.from(page.items.flatMap(x=>x.hitIds),Number),coverage:result.scanCoverage};
}
test('yesterday breakout and today negative quote must not enter either quant list as a fresh hit',async()=>{
 const r=await scan({previous:true,pct:-7.17,quote:{price:5.83,open:6.28,high:6.40,volume:700,turnover:3.5}});
 assert.deepEqual(r.hits,[]);
 assert.equal(r.coverage.missingVolumeHistory,1);
});
test('a shrinking prior session combined with a rising current tick is not shrink-on-rise',async()=>{
 const r=await scan({previous:true,volume:60,quote:{price:6.40,volume:700}});
 assert.deepEqual(r.hits,[]);
});
test('the same-day cached breakout cannot survive a contradictory current price, volume or unit',async()=>{
 for(const quote of [{price:5.83,pct:-2.83},{volume:100},{volumeUnit:null},{volumeUnit:'shares'},{volumeUnitConflict:true}]){
   assert.deepEqual((await scan({quote})).hits,[],JSON.stringify(quote));
 }
});
test('same-day valid low and high volume, exact shares conversion, independent turnover rules',async()=>{
 assert.deepEqual((await scan()).hits,[6]);
 assert.deepEqual((await scan({quote:{volume:25000,volumeUnit:'shares'}})).hits,[6]);
 assert.deepEqual((await scan({volume:80})).hits,[2]);
 assert.deepEqual((await scan({quote:{turnover:6}})).hits,[3,4,5,6]);
});

test('late facts and mismatched provider units cannot rescue a volume-dependent rule',async()=>{
 for(const patch of [{bar:{knownAt:now+1}},{bar:{reportedVolumeShares:24000}},{bar:{suspended:true}},
    {history:{volumeUnit:null}},{quote:{preClose:7}},{history:{receivedAt:now-21*60000}}]){
   const result=await scan(patch);
   assert.deepEqual(result.hits,[]);
   assert.equal(result.coverage.missingVolumeHistory,1);
 }
 assert.deepEqual((await scan({quote:{turnover:6,volume:249}})).hits,[3,4]);
});
test('the live three-day window ends on the last completed session, with unchanged positive-pct criterion',()=>{
 const up=vm.runInNewContext(source+'\npositiveThreeThrough;');
 const bars=days.slice(-4).map(date=>({date,pct:1}));
 assert.equal(up([],day,true),false);
 assert.equal(up(bars.slice(-3),day,true),false);
 assert.equal(up(bars,day,true),true);
 bars[0].pct=-1;
 assert.equal(up(bars,day,true),false);
 assert.equal(up(bars,day,false),true);
 bars[0].pct=1;bars.at(-1).pct=-2;
 assert.equal(up(bars,day,true),true);
 assert.equal(up(bars,day,false),false);
 bars[2].closed=false;
 assert.equal(up(bars,day,true),false);
});

test('a newer cumulative tick must independently preserve shrink, without mutating the earlier bar',async()=>{
 assert.deepEqual((await scan({volume:60,quote:{volume:90}})).hits,[2]);
 assert.deepEqual((await scan({volume:60,quote:{volume:100}})).hits,[]);
 assert.deepEqual((await scan({volume:60,quote:{volume:90},history:{receivedAt:now}})).hits,[]);
});
