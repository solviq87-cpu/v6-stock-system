// MD07, MD08. Native replay of historical timing and price fields. Offline and non-trading.
'use strict';
const fs=require('fs'),p=require('path'),vm=require('vm'),a=require('assert/strict'),crypto=require('crypto');
const base=p.resolve(process.argv[2]),core=p.join(base,'V6_BO/src/core'),files={};
function read(rel){
 const b=fs.readFileSync(p.join(base,rel));
 files[rel]=crypto.createHash('sha256').update(b).digest('hex');
 return b.toString('utf8');
}
const proof=n=>JSON.parse(read('docs/validation/'+n+'.json'));
const ref=proof('fayo-1149-focus-comparison'),single=proof('fayo-1149-focus-single'),prior=proof('fayo-1149-focus-order').order.example;
const now=Date.parse(ref.checkedAt);
const quotes=ref.sources.filter(s=>s.status==='eligible-for-comparison');
a.equal(ref.code,'600519');a.equal(quotes.length,2);a.equal(quotes[0].quoteAt,quotes[1].quoteAt);
a.equal(quotes[0].observedPrice,quotes[1].observedPrice);a(quotes.every(s=>s.quoteAt<=s.receivedAt&&s.receivedAt<=now&&now-s.quoteAt<=15000));
a.equal(ref.status,'sources-agree-unverified');
a(!ref.certifiedLive&&!ref.canNotify&&!ref.canTrade);
const independentCheck=quotes.map(q=>({source:q.provider,group:q.upstreamGroup,sourceAt:q.quoteAt,receivedAt:q.receivedAt,priceCents:Math.round(q.observedPrice*100),toArrivalMs:q.receivedAt-q.quoteAt,toCheckMs:now-q.quoteAt}));
const closes=proof('fayo-wb122-real-market-input-20261225').stocks.find(s=>s.symbol===ref.code);
const proxy=closes.bars.find(q=>q.date==='2026-12-21');
const quoteDay=closes.bars.find(q=>q.date==='2026-12-22');
a.equal(proxy.priceBasis,'unadjusted');a(quoteDay.low<=quotes[0].observedPrice&&quotes[0].observedPrice<=quoteDay.high);
const replay=quotes.map(q=>({id:q.provider,status:'fresh-unverified',quote:{code:ref.code,exchange:'SH',currency:'CNY',adjustment:'unadjusted',status:'market-state-unverified',price:q.observedPrice,quoteAt:q.quoteAt,receivedAt:q.receivedAt,previousClose:proxy.close}}));
for(const file of ['multi-source-price-consensus.js','data-source-lineage.js','stock-measurements.js','quote-observation-view.js'])read('V6_BO/src/core/'+file);
const {fuseMultiSourcePrices}=require(core+'/multi-source-price-consensus');
function test(sources,cutoff=now){
 const r=fuseMultiSourcePrices({code:ref.code,now:cutoff,sources,maxAgeMs:15000,timeGapMs:5000});
 a.equal(r.canTrade,false);a.equal(r.certifiedLive,false);
 return {status:r.status,reference:r.referencePrice,licensed:r.providerLicensed,candidates:r.cataloguedPublisherCandidates,support:r.supportingProviders,canTrade:r.canTrade,certifiedLive:r.certifiedLive};
}
const withAliases=[replay[0],{...replay[0],id:'easyquotation-tencent'}];
const forbiddenAlias=()=>{
 try{test([replay[0],{...withAliases[1],upstreamGroup:'sina'}]);a.fail('mislabeled upstream accepted');}
 catch(e){a.match(e.message,/登记包装源的上游身份与目录不一致/);return {status:'rejected',reason:e.message};}
};
const votes={withPriorCloseControl:test(replay),missingPreviousControl:test(replay.map(x=>({...x,quote:{...x.quote,previousClose:undefined}}))),sameUpstream:test(withAliases),relabelledSameUpstream:forbiddenAlias(),disputed:test([replay[0],{...replay[1],quote:{...replay[1].quote,price:replay[1].quote.price+30}}]),at15s:test(replay,quotes[0].quoteAt+15000),at15sPlus1:test(replay,quotes[0].quoteAt+15001)};
a.equal(votes.withPriorCloseControl.status,ref.status);
a.equal(votes.at15s.status,ref.status);
a(Object.entries(votes).every(([k,v])=>['withPriorCloseControl','at15s'].includes(k)||v.status!==ref.status));
const text=read('V6_BO/src/core/market-batch-evidence.js');
const method=text.slice(text.indexOf('function contradicts('),text.indexOf('// A provider switch'));
const fn=vm.runInNewContext('('+method+')',{require:require('module').createRequire(p.join(core,'market-batch-evidence.js')),BASE_QUOTE_MAX_AGE_MS:require(core+'/quote-observation-view').BASE_QUOTE_MAX_AGE_MS});
const obs=(quoteSource,code,quoteAt,receivedAt,price)=>({code,price,quoteSource,quoteAt,receivedAt,priceBasis:'unadjusted'});
const [tx,sina]=quotes.map(q=>obs(q.provider,ref.code,q.quoteAt,q.receivedAt,q.observedPrice));
const asCaptured=prior.received.map(v=>obs(prior.source,prior.code,v[2],v[3],v[5]));
const txOrder=[];
for(let i=1;i<asCaptured.length;i++){
 const older=asCaptured[i-1],newer=asCaptured[i],at=prior.received[i][4];
 txOrder.push({i,forwardBlocked:fn(older,newer,at),reverseBlocked:fn(newer,older,at),sourceGapMs:newer.quoteAt-older.quoteAt});
}
a(txOrder.every(x=>!x.forwardBlocked&&x.reverseBlocked));
const bothDirections=[[tx,sina],[sina,tx]].map(([first,second])=>({from:first.quoteSource,to:second.quoteSource,
 asRecorded:fn(first,second,now),
 olderBlocked:fn(first,{...second,quoteAt:second.quoteAt-1000},now),
 newerBlocked:fn(first,{...second,quoteAt:second.quoteAt+1000},now),
 centMismatchBlocked:fn(first,{...second,price:second.price+.01},now)}));
a(bothDirections.every(x=>!x.asRecorded&&x.olderBlocked&&!x.newerBlocked&&x.centMismatchBlocked));
console.log(JSON.stringify({files,original:{code:ref.code,checkedAt:ref.checkedAt,independentCheck,failed:ref.sources.filter(s=>s.status!=='eligible-for-comparison'),status:ref.status,canNotify:ref.canNotify,certifiedLive:ref.certifiedLive,singleEarlier:{status:single.status,at:single.checkedAt}},controlled:{proxy:{value:proxy.close,day:proxy.date,origin:closes.source},votes,ticker:prior.code,txOrder,bothDirections},limitations:'Original 600519 pair is same-second and same-cent. The dual-source diagnostic does not certify upstream independence, licensing, execution or account receipt. The original comparison omitted previous closes. The replay uses the separately supplied prior unadjusted daily close only as a control, never as original provider reference. Aliases, price changes and +/-1s are controlled. 605318 reversal reorders real original rows only. No natural primary recovery observed.'},null,2));
