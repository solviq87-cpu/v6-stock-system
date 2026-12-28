// Read-only behavior probes from V6_BO, no external provider. Controlled contradictory rows.
import {pathToFileURL} from 'node:url';
const load=async name=>import(pathToFileURL(process.cwd()+'/public/nova/muse-'+name+'.mjs'));
const {parseSinaFundFlow,sinaDailyEvidence}=await load('fund-flow');
const {createMarketSupply}=await load('source-supply');
const {MaterializedCache}=await load('storage-snapshot');
const {coreChainSummary}=await load('core-chain');
const code='600000',market='sh',date='2026-12-18',now=Date.parse(date+'T16:00:00+08:00');
const row={opendate:date,daima:'sh'+code,trade:'10.10',netamount:'3000000',ratioamount:'0.03',r0_net:'-2000000',r0_ratio:'-0.02'};
const body=over=>JSON.stringify([{...row,...over}]);
const parse=(over={})=>parseSinaFundFlow(body(over),{code,expectedDate:date,expectedClose:10.1});
const primary=sinaDailyEvidence(parse(),code,date);
const quote={code,price:10.1,date,time:'15:00:00'};
const summary=(q,f)=>coreChainSummary({quote:q,fundFlow:f,wired:['fundFlow:old-receipt']}).includes('主力净-2000000元');
const s={baseline:summary(quote,primary),noProvider:true,source:{},display:{},cache:{}};
const dimensions={
  code:{code:'000001'},symbol:{symbol:'sz000001'},daima:{daima:'sz000001'},differentTrade:{trade:'13.25'},
  withdrawn:{withdrawn:true},retracted:{retracted:true},withdrawnAt:{withdrawnAt:now},superseded:{evidenceStatus:'superseded'},
  feedWithdrawal:{feedStatus:'withdrawn'},statusWithdrawal:{status:'withdrawn'},simulated:{simulated:true},conflict:{sourceConflict:true}
};
for(const [k,v] of Object.entries(dimensions)){
 s.source[k]=parse(v).status;
 s.display[k]=summary(quote,{...primary,raw:{...primary.raw,...v}});
}
for(const [k,v] of Object.entries({quotePrice:{price:123.45},quoteWithdrawn:{withdrawn:true},quoteCode:{code:'000001'}}))s.display[k]=summary({...quote,...v},primary);
for(const [k,v] of Object.entries({receiptPrice:{close:123.45},receiptWithdrawn:{withdrawn:true},receiptCode:{code:'000001'}}))s.display[k]=summary(quote,{...primary,...v});
for(const [name,alter] of Object.entries({
  outer:x=>x.withdrawn=true,supply:x=>x.supply.retracted=true,receipt:x=>x.receipt.withdrawn=true,
  raw:x=>x.receipt.raw.withdrawn=true,rawCode:x=>x.receipt.raw.daima='sz000001',rawTrade:x=>x.receipt.raw.trade='13.25',
  changedClose:x=>x.receipt.close=11,outerPrice:x=>x.price=17,unmodified:()=>{}
})){
 let calls=0;
 const cache=new MaterializedCache({maxEntries:16});
 const source=createMarketSupply({now:()=>now+86400000,materializedCache:cache,
    fetchImpl:async()=>{calls++;return calls===1?{ok:true,text:async()=>body()}:{ok:false,status:503};}});
 const handler=source.fetchersByField({code,market,targetDay:date}).mainForce.sina;
 await handler();
 const value=structuredClone(cache.get('sina-mainflow-daily',date,{code,market,mainField:'r0_net'},{nowMs:now+86400000}).value);
 alter(value);const write=cache.put('sina-mainflow-daily',date,{code,market,mainField:'r0_net'},value,now+86400000);const second=await handler();
 s.cache[name]={put:write.status,calls,cached:second?.cached===true,reused:second?.mainNet===-2000000};
}
console.log(JSON.stringify(s,null,2));
