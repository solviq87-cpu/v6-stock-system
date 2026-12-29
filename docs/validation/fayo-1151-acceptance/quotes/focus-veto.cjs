'use strict';
// Run from V6_BO. No server, no network, no writes. UI_ROOT is for patch checks only.
const assert=require('node:assert/strict'), path=require('node:path'), {pathToFileURL}=require('node:url');
const fs=require('node:fs'), vm=require('node:vm');
const native=require('node:module').createRequire(path.resolve('server.js'));
const {dashboardView,projectDashboardFocus}=native('./src/core/dashboard-view');
const day='2026-12-29',start=Date.parse(day+'T10:02:00+08:00'),code='600000';
const version='a'.repeat(64),session=d=>d===day;
const quote={code,tradeDate:day,quoteSource:'tencent',price:10,priceBasis:'unadjusted',canTrade:true,canNotify:true,
 priceStatus:'reported',pct:0,preClose:10,volume:20,volumeUnit:'lots',quoteAt:start-1000,receivedAt:start-200};
const server=fs.readFileSync('server.js','utf8');
const part=server.slice(server.indexOf('function ingestPx(rows)'),server.indexOf('function paperPrices()'));
const route=server.slice(server.indexOf('function boardQuotePublication('),server.indexOf('function boardQuotePublicationCurrent('))+
 server.slice(server.indexOf('function marketCardResponse('),server.indexOf('function closedMarketCard('));
const html=fs.readFileSync('public/nova/tianshu.html','utf8');
const integrated=process.argv.includes('--integrated');
const ctx=(value)=>JSON.parse(JSON.stringify(value));
const load=f=>import(pathToFileURL(path.resolve(process.env.UI_ROOT||'public/nova',f)));
async function main(){
 const {independentCardQuote,independentCardBaseQuote,stockPriceReadout}=await load('market.js');
 const marketEvidence=await load('market-evidence.js'),{projectCardPrices}=marketEvidence;
 const API={};
 vm.runInNewContext(html.slice(html.indexOf('API.poolObservation=function'),html.indexOf('window.TianShuAPI = API;',html.indexOf('API.poolObservation=function'))),
  {API,marketEvidence,nativeMarket:await load('market.js'),timeText:t=>new Date(t+28800000).toISOString().slice(11,19)});
 // Minimal text-only DOM for the production readout, following research-card-current-quotes.test.js.
 class TextNode {
  constructor(text=''){this.text=text;this.attrs={};this.children=[]}
  append(...c){this.children.push(...c)}
  setAttribute(k,v){this.attrs[k]=v}
  get textContent(){return this.text+this.children.map(n=>n.textContent).join('')}
 }
 Object.assign(globalThis,{Node:TextNode,document:{createElement:()=>new TextNode(),createTextNode:s=>new TextNode(s)}});
 function fields(row,screen,at){
  const previous=Date.now;
  Date.now=()=>at;
  try {
   const dom=stockPriceReadout(row,{state:screen});
   return Object.fromEntries(dom.children.filter(c=>c.attrs?.['data-price-role']).map(c=>[c.attrs['data-price-role'],c.textContent]));
  }finally{Date.now=previous}
 }
 const out=[];
 for(const [caseName,delay] of [['original',0],['newFocus',5000],['expiredBaseTick',20000],['lateOlder',5000],['focusConflict',5000],['sameTickConflict',5000],['reader',5000],['snapshot',5000],['otherGeneration',5000],
  ...(integrated?[['cachedFocus',5000],['cachedFocusConflict',5000],['cachedSameTickConflict',5000]]:[])]){
  const cached=caseName.startsWith('cached');
  let at=start;
  const state={stocks:[quote],stocksAt:at,stocksVersion:version,candidatePool:[{...quote,focused:true}],measureSession:session,lastPx:new Map()};
  const writer=vm.createContext({S:state,require:native,
   marketCardContext:()=>({session:{trading:true,day}}),closingCardSnapshots:{remember(){}},measureSession:session,
   Date:class extends Date {static now(){return at}}});
  vm.runInContext(part+route,writer);writer.ingestPx([quote]);
  const kindList=['quant','auction','intraday'];
  const fetchCard=kind=>{
   const originalNow=Date.now;
   Date.now=()=>at;
   try{return ctx(writer.marketCardResponse(kind,'all',
    {board:'all',status:'ready',items:[{...quote}],stockSnapshotAt:start,stockSnapshotVersion:version,asOf:at},20).items[0]);}
   finally{Date.now=originalNow}
  };
  const opened=cached?new Map(kindList.map(kind=>[kind,fetchCard(kind)])):null;
  at+=delay;
  const tick={...quote,price:9.9,pct:-1,quoteAt:at-1000,receivedAt:at-100};
  if(caseName!=='original'&&!/sameTickConflict$/i.test(caseName))writer.ingestPx([tick]);
  if(caseName==='lateOlder')writer.ingestPx([{...quote,receivedAt:at-50}]);
  if(caseName.endsWith('Conflict'))writer.ingestPx([{...(/focusConflict$/i.test(caseName)?tick:quote),quoteSource:'eastmoney',price:10.3,pct:3,receivedAt:at-50}]);
  const view={...dashboardView(state,null,at,{measureSession:session}),trading:true};
  const owner=caseName!=='reader',dashboard=ctx(owner?projectDashboardFocus(view,state,at,session,owner):view);
  const screen={authenticated:integrated?owner:true,sessionRole:owner?'edit':'view',trading:true,isSnapshot:caseName==='snapshot',marketClock:{day,trading:true},dashboard};
  const shared=dashboard.rows[0],focus=shared.currentQuote;
  const projected={};
  for(const kind of kindList){
   const row=cached?opened.get(kind):fetchCard(kind);
   assert.ok(row.currentCardObservation);
   if(caseName==='otherGeneration')row.currentCardObservation.snapshotVersion='b'.repeat(64);
   const chosen=independentCardQuote(screen,row,at),{current,reason}=projectCardPrices(row,chosen,at);
   const fallback=current?null:independentCardBaseQuote(screen,row,at)?.quote;
   const readerOnly=integrated&&!owner;
   const expected=readerOnly||caseName==='snapshot'||caseName==='otherGeneration'||caseName.endsWith('Conflict')?null:
    ['original','reader'].includes(caseName)?10:9.9;
   assert.equal(focus?.price??null,caseName.endsWith('Conflict')?null:['original','reader'].includes(caseName)?10:9.9);
   const rendered=fields(row,screen,at);
   rendered.tianshu=API.poolObservation(row,screen,false,at).text;
   if(current)assert.ok(rendered.tianshu.includes('独立观察 '+current.price.toFixed(2)));
   assert.ok(rendered.record.includes('10.00'));
   assert.ok(rendered.current.includes(current?current.price.toFixed(2):'待核验'));
   projected[kind]={rendered,current:current?.price??null,currentAt:current?.quoteAt??null,base: fallback?.price??null,reason,expected,
    pass:(current?.price??null)===expected&&(readerOnly?fallback?.price===10&&!rendered.tianshu.includes('9.90'):!fallback)};
  }
  out.push({caseName,readAt:at,dashboardPrice:focus?.price??null,dashboardAt:focus?.quoteAt??null,
   veto:shared.quoteReview?.status??null,projected});
 }
 console.log(JSON.stringify({source:'synthetic; original server ingest, dashboard, independent card projection and UI selectors, no transport',
  tests:out.length*3,failed:out.flatMap(x=>Object.values(x.projected)).filter(x=>!x.pass).length,out},null,2));
 if(process.argv.includes('--strict'))assert.ok(out.every(x=>Object.values(x.projected).every(q=>q.pass)));
}
main().catch(e=>{console.error(e);process.exitCode=1});
