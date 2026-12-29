import test from 'node:test';
import assert from 'node:assert/strict';
import {minuteSessionDay,minuteReadout,minuteRefreshAt,previousMinuteIsNewer,stockMinutePeriod} from '../public/nova/stock-chart-periods.mjs';

const day='2026-12-29',code='000001',at=s=>Date.parse(day+'T'+s+':00+08:00');
const stamp=t=>new Date(t+28800000).toISOString().slice(0,16).replace('T',' ');
const now=at('10:17'),priceBasis='unadjusted',volumeUnit='shares',secid='0.'+code;
function packet(step=5,cutoff=now){
 const d={ok:true,day,code,secid,status:'observed',sessionMode:'intraday',source:step===1?'V6/eastmoney':'V6/baostock',
  priceBasis,volumeUnit,amountUnit:'CNY',period:step+'m',receivedAt:cutoff-600,checkedAt:cutoff,
  rawHash:'a'.repeat(64),rawKind:step===1?'vendor-response':'baostock-sdk-worker',
  minuteBars:[],completeForScope:false,verifiedLive:false,canTrain:false,canTrade:false,canNotify:false,
  expectedBars:0,gapBars:0,nextCloseAt:null,capital:{code,tradeDate:day,source:'szse',scope:'szse-a-share-list',
    sourceHash:'8'.repeat(64),receivedAt:at('09:06'),floatShares:500000}};
 for(const start of ['09:30','13:00']){
  for(let k=step;k<=120;k+=step){
   const sourceAt=at(start)+k*60000;
   if(sourceAt>cutoff){d.nextCloseAt??=sourceAt;break}
   d.expectedBars++;
   if(sourceAt>d.receivedAt){d.gapBars++;continue}
   const price=10+d.minuteBars.length*.1;
   d.minuteBars.push({code,secid,sourceAt,date:stamp(sourceAt),role:'stock',name:'隔离样本',source:d.source,period:d.period,
    knownAt:d.receivedAt,availableAt:stamp(d.receivedAt),volumeUnit,rawHash:d.rawHash,priceBasis,
    open:price,high:price+.5,low:price-.3,close:price+.1,volume:200,amount:200*price,amountUnit:'CNY'});
  }
 }
 return {...d,through:d.minuteBars.at(-1)?.date,observedBars:d.minuteBars.length};
}
const read=(d,period='5m',clock=now)=>minuteReadout(d,{code,day,period,now:clock});
test('10:17 reads the open-day clock rather than a prior daily bar and rejects a stale session date',()=>{
 const prior='2026-12-28',state={authenticated:true,sessionRole:'edit',marketClock:{openDay:true,day},now};
 assert.equal(minuteSessionDay(state,prior,now),day);
 for(const bad of [{locked:true},{authenticated:false},{sessionRole:'read'},{marketClock:{openDay:false,day}},{now:now+1}]){
  assert.equal(minuteSessionDay({...state,...bad},prior,now),prior);
 }
 assert.equal(minuteSessionDay(state,prior,at('12:00')),day);
 assert.equal(minuteSessionDay(state,prior,now+86400000),prior);
});
test('10:17 native 1m and 5m generate only closed groups, 60m waits, volume, amount, float and MA are independent',()=>{
 for(const step of [1,5]){
  const d=packet(step);
  // At 10:17:00 the receipt dated 10:16:59.400 cannot contain 10:17 yet.
  const expected=step===5?9:46;
  if(step===1){
   assert.equal(d.gapBars,1);assert.equal(read(d,'line').points.at(-1).minute,'10:16');
   const later=packet(1,now+1500);
   assert.equal(read(later,'line',now+1500).points.length,47);
   assert.equal(read(later,'line',now+1500).points.at(-1).minute,'10:17');
  }
  assert.equal(read(d,'line').points.length,expected);
  assert.deepEqual(['5m','15m','30m','60m'].map(p=>read(d,p).rows.length),[9,3,1,0]);
  assert.equal(read(d,'60m').waiting,true);
  assert.match(read(d,'60m').message,/10:30/);
  assert.equal(stockMinutePeriod(d.minuteBars,{code,day,now,period:'5m'}).rows.length,0);
  const a=read(d,'15m'),b=a.rows.at(-1),samples=d.minuteBars.slice(30/step,45/step);
  assert.equal(b.date,day+' 10:15');assert.equal(b.open,samples[0].open);
  assert.equal(b.close,samples.at(-1).close);assert.equal(b.volume,3000/step);
  assert.equal(b.amount,samples.reduce((total,r)=>total+r.amount,0));
  assert.equal(b.turnover,b.volume*100/500000);assert.equal(b.ma5,undefined);
  assert.equal(a.source,d.source);assert.equal(a.receivedAt,d.receivedAt);
  const five=read(d).rows;
  assert.equal(five[3].ma5,undefined);assert.ok(Math.abs(five[4].ma5-five.slice(0,5).reduce((s,r)=>s+r.close/5,0))<1e-10);
  assert.equal(five.at(-1).ma10,undefined);
  assert.ok(minuteRefreshAt(d,now)<=d.nextCloseAt);
 }
});
test('a gap cannot become a bar or a moving average; 11:30 and 13:05 are separate observations',()=>{
 const t=at('13:17'),d=packet(5,t);d.minuteBars.splice(4,1);d.observedBars--;d.gapBars++;
 const mid=read(d,'15m',t);
 assert.equal(mid.rows.length,8);
 assert.equal(mid.rows.some(r=>r.date.endsWith('10:00')),false);
 assert.equal(mid.rows.at(-1).date,day+' 13:15');assert.equal(mid.rows.at(-1).gap,true);
 const five=read(d,'5m',t);
 assert.equal(five.rows[4].ma5,undefined);assert.ok(Number.isFinite(five.rows[8].ma5));
 assert.equal(five.rows.at(-1).ma5,undefined);
 assert.match(five.message,/缺 1 根/);
 assert.equal(read(d,'60m',t).rows.length,1);
 const noon=at('12:15'),am=read(packet(5,noon),'60m',noon);
 assert.deepEqual(am.rows.map(b=>b.date.slice(-5)),['10:30','11:30']);assert.match(am.message,/14:00/);
});
test('rejected packets, unknown units, conflicting duplicate or open intervals never become a current chart',()=>{
 for(const bad of [{code:'600000'},{symbol:'600000'},{sessionMode:undefined},{priceBasis:'qfq'},{day:'2026-12-28'},
  {receivedAt:now+1},{status:'disputed-session'},{rawHash:'z'.repeat(64)},{expectedBars:11},{source:'archive'},
  {volumeUnit:'lots'},{canTrade:true},{canTrain:true},{verifiedLive:true},{withdrawn:true}]){
  assert.equal(read({...packet(),...bad}).rows.length,0,JSON.stringify(bad));
 }
 for(const bad of [{code:'000002'},{secid:'1.000001'},{knownAt:now-1},{name:'不同'},{sourceAt:at('09:35')},
  {rawHash:'1'.repeat(64)},{date:day+' 10:20',sourceAt:at('10:20')},{volume:.2},{volumeUnit:'lots'},{amountUnit:'万元'},
  {amount:-1},{amount:1000000},{amount:null},{high:1},{withdrawn:true},{conflict:true},{source:'V6/tencent'}]){
  const d=packet();Object.assign(d.minuteBars[1],bad);assert.equal(read(d).rows.length,0,JSON.stringify(bad));
 }
 const full=packet();assert.equal(read(full,'5m',at('15:02')).rows.length,0);
 assert.equal(previousMinuteIsNewer(full,packet(5,at('10:16'))),true);
});
test('no turnover from market value, mismatched or future share counts; unreported native amount stays unknown',()=>{
 for(const bad of [{code:'000002'},{source:'estimate'},{receivedAt:now},{floatShares:0},{sourceHash:null},{scope:'shanghai'},
    {tradeDate:'2026-12-28'},{withdrawn:true},{floatShares:undefined,marketCap:5e8}]){
  const d=packet();Object.assign(d.capital,bad);
  assert.equal(read(d).rows.at(-1).turnover,null);
 }
 const d=packet();d.source='V6/tencent';d.rawKind='vendor-response';delete d.amountUnit;
 for(const r of d.minuteBars){r.source=d.source;delete r.amount;delete r.amountUnit}
 assert.equal(read(d,'15m').rows.at(-1).amount,undefined);
});
test('a confirmed gap lists only checked earlier archive days; busy and identity denials are not zero observations',()=>{
 const d={ok:true,code,day,sessionMode:'intraday',minuteBars:[],historyRange:{days:['2026-12-28'],first:'2026-12-28',last:'2026-12-28'}};
 assert.match(read({...d,status:'minute-source-unavailable'}).message,/授权分钟回执.*2026-12-28/);
 assert.match(read({...d,status:'minute-identity-unverified'}).message,/名册/);
 assert.match(read({...d,status:'busy'}).message,/稍后/);
 assert.match(read({...d,status:'minute-not-authorized'}).message,/权限/);
});

test('before the daily close gate the chart only reads research and cannot trigger a second collection',async t=>{
 const {stockCheckAt}=await import('../public/nova/shortline-host.mjs');
 t.mock.timers.enable({apis:['Date'],now});
 const calls=[],ctx={canEdit:true,api:async(p,opt)=>{
  calls.push([p,opt.method||'GET']);return {state:{revision:7,permissions:{canWrite:true},checks:[
   {code,date:day,status:'同日校验'},{code:'600000',date:day,status:'其他证券'}]}};
 }};
 const snapshot=await stockCheckAt(ctx,code,{},new AbortController().signal,day);
 assert.equal(snapshot.record.status,'同日校验');
 assert.deepEqual(calls,[['/api/research/shortline','GET']]);
});
