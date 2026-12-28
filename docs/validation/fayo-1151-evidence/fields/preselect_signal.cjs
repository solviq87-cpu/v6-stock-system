#!/usr/bin/env node
'use strict';
// #168 STATE01 / SYS06 / C03. Exercise only the repository's temporary,
// isolated paper ledger. No transport, real credentials or trading accounts.
// Fixed eligible candidate, neutral market, no sector bonus or adverse news.
// Exercise the original limit probability, selection, pre-buy analysis and
// paper authority with a newer, independent execution quote.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const file=path.resolve('server.js'),req=require('node:module').createRequire(file);
const suite=fs.readFileSync(path.resolve('tests/paper-coherent-row.test.js'),'utf8'),end=suite.indexOf("\ntest('");
assert.ok(end>0);
const {harness,section,wire,now}=Function('require','__dirname','process',suite.slice(0,end)+
 '\nreturn {harness,section,wire,now}')(req,path.resolve('tests'),{env:{}});
const day='2026-11-06',code='600000',at=now-100;
const version='a'.repeat(64);
function probe(edit={},options={}){
 const after=[];
 try{
  const x=harness({after:f=>after.push(f)},{stocks:[]});
  const c=x.c;
  for(const field of ['PAPER_CFG','PAPER','_paperAuthority','_paperAuthorityRevision','_paperAuthorityFingerprint']){
   c[field].pre=c[field].pool;delete c[field].pool;
  }
  Object.assign(c,{A:req('./analysis'),marketMood:()=>null,newsWarnsCode:()=>options.news===true,sectorOfStock:()=>'未知',
     aShareCalendarDate:(ts=now)=>req('./src/core/a-share-calendar').aShareCalendarDate(ts),
     reviewRecommendationNews:()=>({canRecommend:!options.news,status:'available'})});
  const src=[section('function reviewSnapshotFields(','function researchSnapshotFields('),
   section('function calibratedProb(p)',"const userConfigStore ="),
   section('const NUM_NEUTRAL =','const PREV_SNAP ='),
   section('function computePreselect()', '// ---------------- 外围联动')];
  vm.runInContext(src.join('\n'),c);
  const stock=wire({canNotify:true,floatCap:70e8,turnover:7,pct:1});
  const q=wire({quoteAt:now-50,receivedAt:now-10,canNotify:true,...options.execution});
  Object.assign(c.S,{stocks:[stock],stocksAt:at,stocksVersion:version,prevPreCodes:new Set(['600009']),
    candidateScanReceipt:{day,snapshotVersion:version,observed:1,eligible:1,prescreened:1,scored:1,published:1,receivedAt:at,finishedAt:at+1,...options.scan},
    candidatePool:[{...c.reviewSnapshotFields(stock),code,name:stock.name,price:stock.price,pct:stock.pct,turnover:stock.turnover,
       mainInflow:10000000,mainPct:19,profitRatio:90,zt90:5,score:96,paths:['温和连阳'],...edit}]});
  c.ingestPx([q]);
  const before=fs.readFileSync(x.file),ps=c.computePreselect();
  const items=ps?.items||[];
  const buy=c.analyzePreBuy(items.filter(r=>!c.S.prevPreCodes.has(r.code)));
  if(buy.length)c.paperBuy('pre',buy,c.paperPrices(),r=>'涨停预选');
  const count=x.app.read().account.events.length;
  if(!count)assert.deepEqual(fs.readFileSync(x.file),before);
  assert.equal(x.failures.length,0);assert.equal(x.notices.length,count);
  return {selected:items.length,eligible:buy.length,count,bonus:buy.length?buy[0].score-buy[0].prob:null};
 }finally{after.forEach(f=>f());}
}

const positive=[{}, {firstKnownAt:at}, {validUntil:now},{quoteAt:now-18000},
 {quality:{code,receivedAt:at}}, {feed:{quoteSource:'tencent',tradeDate:day}}];
const bonus=[];
for(const patch of positive){
 const r=probe(patch);
 assert.equal(r.count,1);assert.equal(r.selected,1);
 bonus.push(r.bonus);
}
for(const [edit,extra] of [[{mainInflow:0},{}],[{mainInflow:-1},{}],[{pct:9.5},{}],[{},{news:true}]])
 assert.equal(probe(edit,extra).count,0);
const adverse={};
for(const key of ['firstKnownAt','recordedAt','availableAt','capturedAt','knownAt','revisedAt','retrievedAt','quoteAvailableAt'])adverse[key]={[key]:now+1};
for(const key of ['validUntil','expiresAt','withdrawnAt','revokedAt'])adverse[key]={[key]:now-1};
for(const key of ['quality','feed']){
 for(const [field,value] of Object.entries({revoked:true,canTrade:false,canNotify:false,validUntil:now-1,
     code:'600001',firstKnownAt:now+1,tradeDate:'2026-11-05',receivedAt:now+1,quoteSource:'eastmoney'}))
  adverse[key+'.'+field]={[key]:{[field]:value}};
}
for(const key of ['canTrade','canNotify','canOpen','tradable','currentSourceConfirmed'])adverse[key]={[key]:false};
for(const key of ['riskBlocked','isST','riskWarning','blocked','suspended','halt','sourceConflict','quoteSourceConflict',
   'revoked','expired','withdrawn','delayed','retracted','invalidated','excluded','bad','blacklisted'])adverse[key]={[key]:true};
Object.assign(adverse,{outsideBaseWindow:{quoteAt:now-600001},priorDay:{tradeDate:'2026-11-05'},
 wrongSymbol:{symbol:'600001'},incomplete:{selectionEvidenceStatus:'incomplete'},limited:{cap:'空仓'},
 previous:{quoteAt:now-86400000,receivedAt:now-86399999},future:{quoteAt:now+1,receivedAt:now+1}});
const hits={selected:[],bought:[]};
for(const [name,edit] of Object.entries(adverse)){
 const result=probe(edit);
 if(result.selected)hits.selected.push(name);
 if(result.count)hits.bought.push(name);
}
const counts=Object.fromEntries(Object.entries(hits).map(([k,v])=>[k,v.length]));
console.log(JSON.stringify({isolated:true,controls:positive.length,ordinaryVeto:4,negative:Object.keys(adverse).length,
 counts,observedBonusOverProbability:[...new Set(bonus)],hits}));
if(counts.bought)process.exitCode=1;
