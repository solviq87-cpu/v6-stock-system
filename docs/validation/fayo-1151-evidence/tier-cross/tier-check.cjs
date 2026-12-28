'use strict';
// Offline probe. Reuse the existing auction harness unchanged. No provider,
// notification, order, private files or historical publication are contacted.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=path.resolve(process.argv[2]||process.cwd());
const harness=path.resolve(root,'tests/auction-resonance-read-isolation.test.js');
const testcode=fs.readFileSync(harness,'utf8');
const engineEnd=testcode.indexOf("test('viewer GET recomputes");
assert.ok(engineEnd>0);
const {engine,now}=new Function('require','__dirname',testcode.slice(0,engineEnd)+'\nreturn {engine,now};')(
 require('node:module').createRequire(harness),path.dirname(harness));
const {projectMarketCardQuotes}=require(path.resolve(root,'src/core/dashboard-view.js'));
const code=fs.readFileSync(path.resolve(root,'public/nova/market.js'),'utf8');
const at=Date.parse('2026-11-09T10:00:00+08:00'),day='2026-11-09';
async function main(){
 const {poolExpiry}=await import(path.resolve(root,'public/nova/market.js'));
 const {quantResearchClock}=await import(path.resolve(root,'public/nova/close-scan-panel.mjs'));
 const aggregate=vm.runInNewContext(code.slice(code.indexOf('function aggregateResearchClock('),code.indexOf('function aggregatePoolFacts('))+';aggregateResearchClock',{poolExpiry,quantResearchClock});
 const probe=(id,d,t)=>{let onPage=null;try{onPage=poolExpiry(id,d,t)}catch(e){onPage={expired:true,reason:e.message}}
  const scope=aggregate({id,data:d},t);return {id,at:t,onPage,inSummary:!scope||scope.state==='research',summaryClock:scope};};
 const make=({zero=false,age=600000,clock=at}={})=>{
   const h=engine(),{events,S}=h;events.elapsed=clock-now;
   S.stocksAt=clock-100;
   if(zero)S.auction.strong=[];
   for(const [i,row] of S.stocks.entries())Object.assign(row,{quoteAt:clock-age-i,receivedAt:clock-500,
     tradeDate:day,priceBasis:'unadjusted',...(zero?{pct:1}:{})});
   return h;
 };
 const controls=[];
 for(const zero of [false,true]){
   const {S,events,scan}=make({zero});
   const first=await scan({board:'all',max:2});
   assert.equal(first.items.length,zero?0:1);
   const publication=projectMarketCardQuotes('auction',first,S,at);
   const obs=publication.items[0]?.currentCardObservation;
   if(!zero){assert.equal(obs.quote,null);assert.equal(obs.baseQuote.price,S.stocks[0].price);}
   const valid=probe('auction',publication,at),late=probe('auction',publication,at+1);
   events.elapsed++;
   const after=await scan({board:'all',max:2});
   const row={case:zero?'all-screened-out':'one-candidate',baseAge:600000,firstCount:first.count,
     currentQuote:obs?.quote??null,basePrice:obs?.baseQuote?.price??null,expiry:first.baseResearchUntil??null,valid,late,
     nextStatus:after.status??null,nextCount:after.count??null,computed:events.computed,
     notifications:events.pushed,ledgerWrites:events.logged,scoreWrites:events.smoothWrites};
   console.log(JSON.stringify(row));
   controls.push(valid.onPage?.deadline===at+1&&valid.inSummary&&late.onPage?.expired===true&&!late.inSummary&&
     after.status==='unavailable'&&!events.pushed&&!events.logged&&!events.smoothWrites);
 }
 for(const id of ['intraday','wash']){
  const data={asOf:at,stockSnapshotAt:at-100,stockSnapshotVersion:'a'.repeat(64),items:[{code:'000001'}],
    ...(id==='intraday'?{momentumScope:{validUntil:at}}:{baseResearchUntil:at})};
  const valid=probe(id,data,at),late=probe(id,data,at+1);
  console.log(JSON.stringify({case:id+'-summary',valid,late}));
  controls.push(valid.inSummary&&!late.inSummary&&late.onPage?.expired===true&&valid.onPage?.deadline===at+1);
 }
 // An excluded stock may expire while another eligible candidate is still current
 // for research. The candidate must not inherit an unrelated stock's deadline.
 const mixed=make({age:16000});
 mixed.S.auction.strong.length=1;
 Object.assign(mixed.S.stocks[1],{quoteAt:at-600000,pct:1});
 const m=await mixed.scan({board:'all',max:2});
 mixed.events.elapsed++;
 const repeat=await mixed.scan({board:'all',max:2});
 const cached=probe('auction',repeat,at+1);
 const outside=m.screening.outside;
 console.log(JSON.stringify({case:'mixed-expiry',count:m.count,repeat:repeat.count,outside,deadline:m.baseResearchUntil??null,
   quoteUse:m.items[0]?.quoteUse,canTrade:m.items[0]?.canTrade,canNotify:m.items[0]?.canNotify,cached,computations:mixed.events.computed}));
 controls.push(outside===1&&m.count===1&&repeat.count===1&&m.items[0]?.canTrade===false&&m.items[0]?.canNotify===false&&
   m.items[0]?.quoteUse==='base-research-only'&&m.baseResearchUntil===at+584000&&repeat.baseResearchUntil===m.baseResearchUntil&&
   cached.inSummary&&cached.onPage?.deadline===at+584001&&mixed.events.computed===1);
 const lunch=Date.parse('2026-11-09T11:29:59.999+08:00');
 const x=make({age:20000,clock:lunch}),last=await x.scan({board:'all',max:2});
 const opening=engine(),early=await opening.scan({board:'all',max:2});
 const after=probe('auction',last,lunch+1);
 const frozen=probe('auction',{...last,marketFrozen:true},lunch+1);
 console.log(JSON.stringify({case:'boundary',asOf:lunch,until:last.baseResearchUntil??null,after,frozen,openingChanged:early.baseResearchUntil!=null}));
 controls.push(last.baseResearchUntil===lunch&&after.onPage?.expired===true&&!after.inSummary&&frozen.onPage===null&&early.baseResearchUntil==null);
 console.log(JSON.stringify({controls,offline:true,originalHarness:true}));
 assert.ok(controls.every(Boolean));
}
main().catch(e=>{console.error(e.stack);process.exitCode=1;});
