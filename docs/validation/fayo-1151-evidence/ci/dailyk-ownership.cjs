'use strict';
// From V6_BO, Node 22. Exercise the original daily parser and close consumer.
// Only locally constructed response bytes. Neither a credential nor a transport
// is provided. The test must not be used as a supplier availability receipt.
const path=require('node:path'),assert=require('node:assert/strict');
const {requestFor,parseHistory}=require(path.resolve('src/core/hithink-history.js'));
const {fetchCloseFlags}=require(path.resolve('src/research/close-stock-details.js'));
const day='2026-12-24',at=Date.parse(day+'T18:00:00+08:00');
const fixture=[];
for(let stamp=Date.parse(day+'T00:00:00+08:00');fixture.length<30;stamp-=86400000){
  if([0,6].includes(new Date(stamp+28800000).getUTCDay()))continue;
  fixture.unshift({date_ms:stamp,open_price:10,high_price:11,low_price:9,close_price:10.5,volume:12345,turnover:129622.5});
}
const failures=[];
async function exercise(symbol,exchange,market,other,otherMarket){
  const identity=symbol+'.'+exchange;
  const request=requestFor(symbol,30,at);
  assert.equal(request.thscode,identity);
  function response(){
    return {code:0,data:{interval:'1d',adjust:'none',item:[{thscode:identity,timestamp:fixture.at(-1).date_ms,item:structuredClone(fixture)}]}};
  }
  const parse=packet=>parseHistory(Buffer.from(JSON.stringify(packet)),request,at);
  const unavailable={status:'unavailable',stock:null};
  let calls=0;
  async function consume(candidate,primary=unavailable,enabled=true){
    return fetchCloseFlags(symbol,day,{clock:()=>at,hithinkEnabled:enabled,
      history:async()=>primary,hithinkHistory:async()=>{calls++;return candidate;}});
  }
  const good=parse(response());
  assert.equal(good.stock.bars.length,30);
  assert.equal(good.stock.symbol,symbol);
  assert.equal(good.verifiedLive,false);
  assert.equal(good.canTrade,false);
  assert.equal(good.canNotify,false);
  assert.equal(good.researchOnly,true);
  assert.equal((await consume(good)).barSource,'hithink-finance');
  assert.equal(calls,1);
  const corroborated=response();
  Object.assign(corroborated.data.item[0].item[27],{symbol,exchange:market,priceBasis:'unadjusted',
     knownAt:at,source:'hithink-finance',volumeUnit:'shares',amountUnit:'CNY'});
  assert.equal((await consume(parse(corroborated))).code,symbol);
  assert.equal(calls,2);
  for(const primary of [{...unavailable,withdrawn:true},{...unavailable,errors:[{code:'adverse-history'}]},
    {...unavailable,stock:{symbol:other}},{...unavailable,clockInvalid:true}]){
    assert.equal(await consume(good,primary),null);
  }
  assert.equal(await consume(good,unavailable,false),null);
  assert.equal(calls,2);
  const close=Date.parse(day+'T15:00:00+08:00');
  for(const field of ['knownAt','recordedAt','quoteAt','revisedAt']){
    const packet=response(),row=packet.data.item[0].item.at(-1);
    row[field]=close;
    assert.equal(parse(packet).stock.bars.at(-1).date,day);
    row[field]=close-1;
    try{parse(packet);failures.push({exchange,field,layer:'before-close'});}
    catch(error){assert.equal(error.code,'HITHINK_INVALID_BAR_IDENTITY_TIME');}
  }
  const adverse={symbol:other,exchange:otherMarket,priceBasis:'qfq',adjust:'forward',knownAt:at+1,revisedAt:at+1,recordedAt:at+1,quoteAt:at+1,
    source:'sina',volumeUnit:'lots',amountUnit:'ten-thousands',withdrawn:true,conflict:true};
  let tested=0,rejected=0;
  for(const layer of ['envelope','data','group','row']){
    const changes={...adverse};
    if(layer==='row'||layer==='group'){
      changes.thscode=other+'.'+(exchange==='SH'?'SZ':'SH');
      if(layer==='row')changes.ticker=other;
    }
    for(const [field,value] of Object.entries(changes)){
      const packet=response(),group=packet.data.item[0];
      const target={envelope:packet,data:packet.data,group,row:group.item[27]}[layer];
      target[field]=value;
      tested++;
      let result;
      try{result=parse(packet);}
      catch(error){
        if(!/^HITHINK_[A-Z_]+$/.test(error.code))throw error;
        rejected++;continue;
      }
      const projected=await consume(result);
      failures.push({exchange,layer,field,normalized:true,projected:projected!==null});
    }
  }
  for(const [field,value] of Object.entries({symbol:other,exchange:otherMarket,priceBasis:'qfq',
       source:'sina',withdrawn:true,conflict:true,knownAt:at+1,revisedAt:at+1,recordedAt:at+1,quoteAt:at+1})){
    const candidate=structuredClone(good);
    candidate.stock.bars[27][field]=value;
    if(await consume(candidate)!==null)failures.push({exchange,layer:'normalized',field,projected:true});
  }
  console.log(JSON.stringify({exchange,positive:2,blockedPriorOrDisabled:5,wireTested:tested,wireRejected:rejected,normalizedControls:10,closeBoundaryControls:8}));
}
(async()=>{
  await exercise('302132','SZ','SZSE','600519','SSE');
  await exercise('600519','SH','SSE','302132','SZSE');
  console.log(JSON.stringify({failures}));
  assert.equal(failures.length,0,'inconsistent explicit data must not be projected onto the requested security');
})().catch(error=>{console.error(error);process.exitCode=1;});
