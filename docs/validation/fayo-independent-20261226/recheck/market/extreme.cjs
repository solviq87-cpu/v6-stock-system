'use strict';
/** Compare mathematical barriers to official openings, then apply actual receipt timestamps. */
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const root=path.resolve(process.argv[2],'V6_BO'),local=path.resolve(process.argv[3]);
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const price=require(root+'/src/core/a-share-price-limit');
const {atLockedLimit}=require(root+'/src/strategy/historical-session');
const {buyLimitBlock}=require(root+'/src/core/paper-execution-preflight');
const {projectExtremeSessions}=require(root+'/src/core/market-mechanism-risk');
const b=fs.readFileSync(local+'/extreme-input.json'),{days,checks}=JSON.parse(b);
const received=Object.fromEntries(days.map(x=>[x.day,x.receivedAt]));
const perDay={},unknown=[],symbols=new Set();
for(const [date,code,line,st,preClose,open,upper,lower,upClose,downClose] of checks){
 const key=date+'/'+code;assert(!symbols.has(key));symbols.add(key);
 const c=perDay[date]??={rows:0,upperOpen:0,lowerOpen:0,blockedBuyUpper:0,blockedSellLower:0,buyGateUpper:0,
    sameNameCountsOnce:0,lateLimitRejected:0,mathUnsupported:0};
 c.rows++;
 c.upperOpen+=Number(open===upper);
 c.lowerOpen+=Number(open===lower);
 c.sameNameCountsOnce+=Number(upClose&&open===upper);
 const block=buyLimitBlock({upperLimit:upper,lowerLimit:lower},open);
 assert.equal(Boolean(block),open===upper||open===lower);
 if(open===upper){
  assert(block.includes('无法确认排队买入'));
  c.buyGateUpper++;
 }
 const market=code.startsWith('30')?'chinext':'main';
 const stock={code,market,priceBasis:'unadjusted'};
 const observed={code,date,open,isST:st,priceBasis:'unadjusted',limitUpPrice:upper,limitDownPrice:lower,limitKnownAt:received[date]};
 const actual=atLockedLimit(observed,null,stock,'buy');
 assert.equal(actual.blocked,true);assert(actual.reason.includes('开盘时不可知'));
 c.lateLimitRejected++;
 const result=price.exactLimitPrices({code,preClose,asOf:date,st});
 if(result.status!=='ok'){
  c.mathUnsupported++;
  unknown.push({date,code,line,reason:result.reason});
  continue;
 }
 assert.equal(result.limitUpCents/100,upper);
 assert.equal(result.limitDownCents/100,lower);
 const current={code,date,open,isST:st,priceBasis:'unadjusted'};
 const prior={code,close:preClose,priceBasis:'unadjusted'};
 const buy=atLockedLimit(current,prior,stock,'buy'),sell=atLockedLimit(current,prior,stock,'sell');
 assert.equal(buy.blocked,open===upper,key+' buy '+JSON.stringify(buy));
 assert.equal(sell.blocked,open===lower,key+' sell '+JSON.stringify(sell));
 assert.equal(buy.boundary,upper);assert.equal(sell.boundary,lower);
 c.blockedBuyUpper+=Number(buy.blocked);
 c.blockedSellLower+=Number(sell.blocked);
}
const projection=projectExtremeSessions(days.map(x=>({date:x.day,universeCount:x.eligibleForComparison,advancers:x.advancers,decliners:x.decliners,
 flat:x.flat,limitUp:x.limitUp,limitDown:x.limitDown,turnover:x.turnoverCny})));
assert.equal(projection.sessions.length,days.length);
assert.equal(projection.queueFill,'unknown-daily-data-cannot-prove-fill');
assert.equal(projection.acceptanceClaimed,false);
const modules={};
for(const file of ['core/a-share-price-limit','strategy/historical-session','core/paper-execution-preflight','core/market-mechanism-risk']){
 modules[file]=hash(fs.readFileSync(root+'/src/'+file+'.js'));
}
const samples=projection.sessions.filter(x=>['2015-07-13','2015-09-16','2024-10-08','2025-04-07'].includes(x.date));
console.log(JSON.stringify({modules,inputSha256:hash(b),rows:checks.length,unknown,perDay,samples,
 queueFill:projection.queueFill,exitability:projection.exitability,
 scope:'Daily activity only. Prior close field in arithmetic-only checks uses venue limit reference. No historical order, threshold, fill or PIT permission.',
 duplicateMeaning:'Opening at upper limit and closing there counts as one security day, not two trades.'},null,2));
