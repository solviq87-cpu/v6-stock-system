'use strict';
// Pages are retained with their original bytes. A snapshot is a private
// observation, never a permission to send, learn from or trade its contents.
const path=require('node:path');
const {aShareCalendarDate}=require('../core/a-share-calendar');
const {readBoundedJson}=require('../core/bounded-evidence-json');
const {parsePage,toStock}=require('../core/eastmoney-market-snapshot');
const {marketEvidenceAdverse}=require('../core/market-evidence-quality');
const {validResearchContext}=require('../core/market-research-context');
const {retainableQuote}=require('../core/quote-evidence');
const {decision,executionFacts}=require('../core/quote-order');
const {snapshotVersionOf}=require('../server/market-snapshot-runtime');
const {verifiedBoardCoverage}=require('./ranked-roster');
const {chartPercent}=require('../core/kline-source-continuity');
const {digest,options}=require('./checkpoint');
const location='data/personal-market.json';
function permitted(catalog,id='eastmoney'){
 if(!['eastmoney','tencent'].includes(id))return false;
 // Re-read on dispatch and commitment. An installed policy may be revoked
 // while a request is waiting in the original provider governor.
 if(catalog===undefined){
  try{catalog=readBoundedJson(path.resolve(__dirname,'../../config/data-source-catalog.json'),
    {maxBytes:256*1024,localOnly:true,rejectPublic:true});}catch{return false;}
 }
 const sources=catalog?.sources;
 if(catalog?.scope!=='private-research'||catalog.schemaVersion!==1||!Array.isArray(sources))return false;
 const rows=sources.filter(r=>r?.id===id);
 return rows.length===1&&rows[0].upstream===id&&rows[0].adapter==='public-quotes'&&
   rows[0].access==='enabled-private-research';
}
function originalPage(batch,day,now){
 const {original,receivedAt,target}=batch;
 if(!Number.isSafeInteger(receivedAt)||receivedAt>now||aShareCalendarDate(receivedAt)!==day||
    typeof original!=='string'||!original||original.length>5600000)throw Error('行情原件时点不可核');
 const url=new URL(target);
 if(url.origin!=='https://push2.eastmoney.com'||url.username||url.password||url.searchParams.get('fltt')!=='2'||
    url.pathname!==(batch.requested?'/api/qt/ulist.np/get':'/api/qt/clist/get'))throw Error('行情原件来源不符');
 const raw=Buffer.from(original,'base64');
 if(raw.toString('base64')!==original)throw Error('行情原件不完整');
 const packet=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));
 const clean=r=>r&&!marketEvidenceAdverse(r)&&retainableQuote(r)&&validResearchContext(r,day,receivedAt)&&
   !['authorized','available','usable','valid','complete','success','ok','currentSourceConfirmed','canNotify','canTrade'].some(k=>r[k]===false);
 const {items,total}=parsePage(packet);
 if(!clean(packet)||!clean(packet.data)||!batch.requested&&total!==batch.total)throw Error('行情原件冲突');
 const rows=[];
 for(const item of items){
  if(!clean(item))continue;
  const stock=toStock(item);
  if(!stock)continue;
  const {code,name,latestPrice:price,preClose,pctChange:pct,vendorQuoteAt:quoteAt}=stock;
  if(!name||!price||!preClose||!Number.isSafeInteger(quoteAt)||quoteAt>receivedAt||
    aShareCalendarDate(quoteAt)!==day||Number(item.f13)!==(code[0]==='6'?1:0)||
    [item.symbol,item.code].some(v=>v!=null&&v!==code)||batch.requested&&!batch.requested.includes(code)||
    item.quoteAt!=null&&item.quoteAt!==quoteAt||item.price!=null&&item.price!==price||
    item.preClose!=null&&item.preClose!==preClose||item.priceBasis!=null&&item.priceBasis!=='unadjusted'||
    item.quoteSource!=null&&item.quoteSource!=='eastmoney'||item.suspended||item.halt||item.fieldIssues)continue;
  const expected=chartPercent(price,preClose,preClose);
  if(expected==null||Math.abs(expected-pct)>.005001)continue;
  rows.push({code,name,price,preClose,pct,tradeDate:day,priceBasis:'unadjusted',quoteAt,receivedAt,
   quoteSource:'eastmoney',quoteMode:'public-live-unverified',baseAnalysisAllowed:true,
   open:stock.open,volume:stock.volumeLots,volumeUnit:'lots',sharesPerLot:100,amount:stock.amount,amountUnit:'CNY',
   turnover:stock.turnoverPct,floatCap:stock.floatMarketValue,mktcap:stock.totalMarketValue,
   eastmoneyMarketId:Number(item.f13),speedStatus:stock.speed==null?'missing':'reported',
   speed:stock.speed,volumeRatio:stock.volumeRatio,fiveMinuteChangePct:stock.fiveMinuteChangePct,
   mainInflow:stock.mainNetInflow,mainPct:stock.mainNetInflowPct,fundsSource:'eastmoney',
   fundsRetrievedAt:receivedAt,fundsSourceTimestamp:null,fundsUnit:'CNY',researchOnly:true,verifiedLive:false});
 }
 return rows;
}
function segment(at){
 const window=require('../core/market-snapshot-quote-time').chinaMarketWindowHint(at);
 const minute=Math.floor(at/60000+480)%1440;
 if(minute>=9*60+25&&minute<9*60+30)return 'matched';
 return window.continuousTradingWindowHint?window.window:null;
}
function mergeRound(S,packet,now,active=false){
 const {day,base,focus}=packet;
 if(day!==S.day||!Array.isArray(base)||base.length>30||!verifiedBoardCoverage(S.dailyRoster,now))return S;
 const rows=new Map(S.stocks.map(r=>[r.code,r])),conflicts=new Set(),members=new Set();
 let received=0,at=S.stocksAt??0;
 for(const [i,batch] of [...base,...(focus?[focus]:[])].entries()){
  if(i<base.length&&(batch.requested||batch.pn!==i+1||batch.total!==base[0].total))throw Error('行情页码冲突');
  if(batch.receivedAt<S.dailyRoster.receivedAt)continue;
  const group=originalPage(batch,day,now);
  at=Math.max(at,batch.receivedAt);
  for(const r of group){
   const {code}=r;
   if(S.dailyRoster.names.get(code)!==r.name)continue;
   if(i<base.length){received++;if(members.has(code))conflicts.add(code);members.add(code);}
   const old=rows.get(code);
   const status=decision(old&&{...old,facts:executionFacts(old)},r);
   if(status==='conflict')conflicts.add(code);
   if(status==='replace'||status==='same'&&r.receivedAt>old.receivedAt&&old.quoteSource===r.quoteSource&&
      old.researchOnly===true&&old.verifiedLive===false)rows.set(code,r);
  }
 }
 for(const code of conflicts)rows.delete(code);
 const stocks=[...rows.values()];
 const complete=!!base.at(-1)?.last&&members.size===base[0].total&&!conflicts.size&&members.size===S.dailyRoster.names.size;
 const startedAt=base[0]?.startedAt??null,receivedAt=base.at(-1)?.receivedAt??null;
 const current=active===true&&!!segment(now)&&base.length>0&&base.every((b,i)=>
  Number.isSafeInteger(b.startedAt)&&b.startedAt>0&&b.startedAt<=b.receivedAt&&
  segment(b.startedAt)===segment(now)&&aShareCalendarDate(b.startedAt)===day&&
  (!i||b.startedAt>=base[i-1].receivedAt)&&b.receivedAt>=S.dailyRoster.receivedAt);
 const round={startedAt,receivedAt,active:current,pages:base.length,total:base[0]?.total??null,received,complete,disputed:conflicts.size};
 if(!stocks.length||!at)return {...S,round};
 return {...S,round,stocks,stocksAt:at,stocksVersion:snapshotVersionOf({at,rows:stocks}),roster:S.dailyRoster,
  stockCoverage:{received:stocks.length+conflicts.size,accepted:stocks.length,excluded:conflicts.size}};
}
function intake(root,state,now,activeDigest){
 if(!permitted()||process.env.V6_LOCAL_READONLY_MARKET==='1')return state;
 try{
  const {packet,sha256}=readBoundedJson(path.join(root,location),options);
  if(sha256!==digest(packet))throw Error('批次原件异常');
  return mergeRound(state,packet,now,sha256===activeDigest);
 }catch(e){if(e.code!=='ENOENT')state.inputWarnings.push('增量行情批次不可核实');return state;}
}
module.exports={permitted,location,segment,intake,originalPage,mergeRound};
