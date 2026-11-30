'use strict';

const test=require('node:test'),assert=require('node:assert/strict');
const {readAssistantPreferences,assistantSubscription}=require('../src/core/investment-assistant-preferences');
const {createAssistantIntradayProducer}=require('../src/server/assistant-intraday-producer');
const {createStockProducerGuard}=require('../src/server/assistant-stock-producer');
const prefs=investmentHorizon=>readAssistantPreferences({enabled:true,investmentHorizon});
const row=()=>({code:'000001',type:'原盘中信号',signalId:'a'.repeat(64),ts:1796004000000,
  quoteAt:1796003999000,strategyVersion:'original-v1',sector:'银行'});

function intraday(investmentHorizon){
  let value=investmentHorizon===undefined?undefined:prefs(investmentHorizon);
  const producer=createAssistantIntradayProducer({readConfiguration:()=>({configured:value!==undefined,preferences:value}),
    readHoldings:()=>[],readWatchlist:()=>[]});
  return {producer,save:horizon=>{value=prefs(horizon);}};
}
function stock(investmentHorizon,kind='intraday-recommendation',originalBeforeSend){
  let value=investmentHorizon===undefined?undefined:prefs(investmentHorizon);
  const r=row(),delivery={ok:true,kind};
  const guard=createStockProducerGuard({delivery,text:'原股票 000001',bodyCodes:['000001'],
    options:{recommendationRows:[r],beforeSend:originalBeforeSend},
    readConfiguration:()=>({configured:value!==undefined,preferences:value}),readHoldings:()=>[],readWatchlist:()=>[],personalAllowed:()=>true});
  return {guard,row:r,delivery,save:horizon=>{value=prefs(horizon);}};
}

test('saved unspecified horizon and legacy users retain original intraday selection',()=>{
  for(const horizon of [undefined,'unspecified','intraday']){
    const f=intraday(horizon),entry=f.producer.captureRow(row());
    assert.equal(f.producer.select([entry]).accepted.length,1);
    assert.equal(f.producer.beforeSend([entry])().ok,true);
  }
});

for(const horizon of ['short','medium','long'])test('P03 does not invent '+horizon+' strategy duration from its intraday observation',()=>{
  const f=intraday(horizon),entry=f.producer.captureRow({...row(),horizon,investmentHorizon:horizon,
    horizonDays:({short:5,medium:20,long:60})[horizon],approved:true});
  const selected=f.producer.select([entry]);
  assert.equal(selected.accepted.length,0);
  assert.equal(selected.rejected[0].reason,'investment-horizon-unavailable');
  assert.equal(f.producer.beforeSend([entry])().ok,false);
});

test('P03 rereads a newly narrowed investment horizon before flushing and transport',()=>{
  const f=intraday('unspecified'),entry=f.producer.captureRow(row()),check=f.producer.beforeSend([entry]);
  assert.equal(check().ok,true);f.save('long');
  assert.equal(f.producer.select([entry]).accepted.length,0);
  assert.equal(check().ok,false);
});

test('an original intraday callback cannot change the saved horizon after its first check',()=>{
  const f=intraday('intraday'),entry=f.producer.capturePart('原盘中正文 000001',{
    recommendationRows:[row()],beforeSend:()=>{f.save('medium');return {ok:true};}});
  assert.equal(f.producer.beforeSend([entry])().ok,false);
});

test('the shared structured stock boundary consumes its original delivery kind, not row horizon labels',()=>{
  for(const horizon of ['short','medium','long']){
    const f=stock(horizon);f.row.horizon=horizon;f.row.investmentHorizon=horizon;
    assert.equal(f.guard.beforeSend().ok,false);
    assert.equal(f.guard.beforeSend().reason,'investment-horizon-unavailable');
  }
  assert.equal(stock('intraday').guard.beforeSend().ok,true);
  assert.equal(stock('intraday','dated-stock-observation').guard.beforeSend().ok,false);
});

test('all original structured stock kinds remain available without a requested investment horizon',()=>{
  for(const horizon of [undefined,'unspecified'])for(const kind of ['intraday-recommendation','historical-trigger-observation','dated-stock-observation'])
    assert.equal(stock(horizon,kind).guard.beforeSend().ok,true);
});

test('the shared stock boundary rereads saved horizon before original transport',()=>{
  const f=stock('unspecified');assert.equal(f.guard.beforeSend().ok,true);
  f.save('short');assert.equal(f.guard.beforeSend().ok,false);
});

test('changing the delivery result object cannot relabel a captured dated observation as intraday',()=>{
  const f=stock('intraday','dated-stock-observation');
  f.delivery.kind='intraday-recommendation';
  assert.equal(f.guard.beforeSend().ok,false);
  assert.equal(f.guard.beforeSend().reason,'investment-horizon-unavailable');
});

test('original risk, correction, security and non-stock news subscriptions are not suppressed by horizon',()=>{
  for(const horizon of ['intraday','short','medium','long'])for(const [center,kind] of [
    ['portfolio','risk'],['portfolio','correction'],['operations','security'],['research','news']]){
    const result=assistantSubscription(prefs(horizon),{center,kind,authorization:{authorized:true,allowHoldings:true}});
    assert.equal(result.matches,true,center+'/'+kind+'/'+horizon);
    assert.equal(result.canTrade,false);
  }
});
