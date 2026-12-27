'use strict';
// Historical SDK responses retain 13 native stock columns. The two no-data
// index columns below are explicit isolated controls, not an endpoint capture.
const fs=require('fs'),path=require('path'),os=require('os'),crypto=require('crypto'),assert=require('node:assert/strict');
assert(Object.keys(os.networkInterfaces()).every(i=>i==='lo'));
const [repo,src,held,local]=process.argv.slice(2).map(p=>path.resolve(p));
const api=src+'/V6_BO/src/core/',stock='600519';
const {parseFlow,fetchPublicContext}=require(api+'public-market-context');
const {publicContextView:view}=require(api+'linked-market-intelligence');
const sha=v=>crypto.createHash('sha256').update(v).digest('hex');
const read=p=>JSON.parse(fs.readFileSync(p));
const digest={};
for (const f of ['public-market-context.js','linked-market-intelligence.js'])digest[f]=sha(fs.readFileSync(api+f));
function stockReplay(){
 const sdk=read(repo+'/V6_BO/integration/optional-final-live-result.json');
 const s=sdk.sources.find(e=>e.provider==='efinance'),records=s.data.flows.records;
 const at=sdk.observedAt,date=sdk.end;
 assert.equal(records.length,20);
 const fields=['日期','主力净流入','小单净流入','中单净流入','大单净流入','超大单净流入','主力净流入占比','小单流入净占比','中单流入净占比','大单流入净占比','超大单流入净占比','收盘价','涨跌幅'];
 const lines=records.map(r=>fields.map(k=>r[k]).join(','));
 const params={date,historyDays:20,kind:'stock',secid:'1.'+stock};
 const parse=rows=>parseFlow({rc:0,data:{code:stock,market:1,klines:rows}},params);
 const stockOnly=parse(lines);assert.equal(stockOnly.invalidCount,20);assert.equal(stockOnly.selectedCount,0);
 const mapped=lines.map(line=>line+',,');
 const rows=parse(mapped);assert.equal(rows.selectedCount,20);
 for(const [i,q] of rows.records.entries()){
  const a=records[i];
  const keys=['tradeDate','mainNetInflow','smallNetInflow','midNetInflow','bigNetInflow','superNetInflow','mainNetInflowPct','smallNetInflowPct','midNetInflowPct','bigNetInflowPct','superNetInflowPct','close','changePct'];
  for(const j of keys.keys())assert.equal(q[keys[j]],a[fields[j]]);
 }
 const data={source:'eastmoney',tradeDate:date,retrievedAt:at,stockFlow:{...rows,source:'eastmoney',symbol:stock,retrievedAt:at,firstObservedAt:at,fundsMethod:'vendor-order-size-estimate'}};
 const q=view(data,at);assert.equal(q.funds.stock.records.length,20);assert.equal(q.funds.sector,null);assert.equal(q.funds.market,null);
 assert(q.funds.stock.records.every(r=>r.dailyResearchEligible));
 assert.equal(view(data,at-1).funds.stock,null);
 const bad=[];
 for(const [tag,edit] of Object.entries({
  lateReceipt:(s,r)=>s.retrievedAt++,wrongUnit:(s,r)=>s.unit='lots',rowConflict:(s,r)=>r.fundsSourceConflict=true,
  aliasConflict:(s,r)=>r.netInflowYuan=r.mainNetInflow+1,wrongCode:(s,r)=>r.code='600000',
  wrongUpstream:(s,r)=>s.provider='sina',futureKnown:(s,r)=>r.knownAt=at+1,
  wrongDay:(s,r)=>r.fundsTradeDate='2026-11-05',duplicate:(s,r)=>s.records.push(r),
 })){
  const item=structuredClone(data),s=item.stockFlow;edit(s,s.records.at(-1));
  assert.equal(view(item,at).funds.stock,null,tag);bad.push(tag);
 }
 const duplicate=parse([...mapped,mapped.at(-1)]);
 assert.equal(duplicate.selectedCount,19);assert.equal(duplicate.matchesRequestedDate,false);
 const close=Date.parse(date+'T15:10:00+08:00');
 const edge=[];
 for(const t of [close-1,close]){
  const u=structuredClone(data);u.retrievedAt=u.stockFlow.retrievedAt=u.stockFlow.firstObservedAt=t;
  const v=view(u,t).funds.stock.records.at(-1);assert.equal(v.dailyResearchEligible,t===close);
  edge.push({at:t,allowed:v.dailyResearchEligible});
 }
 return {thirteenColumnLinesRejected:stockOnly.invalidCount,isolatedFifteenColumnMatches:rows.selectedCount,matchedFields:13,selectedReportAt:at,oneMsBeforeReceiptRejected:true,negativeControlsRejected:bad,duplicateDropsLatest:true,simulatedClosingBoundary:edge,sourceVerified:false,missingSector:true};
}
async function poolReplay(){
 const evidence=read(held+'/public-context.json'),full=fs.readFileSync(local+'/public-context.json');
 assert.equal(sha(full),evidence.rawResultHash);
 const context=JSON.parse(full),byURL=new Map(context.rawEvidence.map(x=>[x.url,x]));
 const r={};
 for(const tag of ['original','atUpper','aboveUpper','belowUpper']){
  let now=context.startedAt;
  const requestJson=async url=>{
   const entry=byURL.get(url);assert(entry);now=Math.max(now,entry.receivedAt);
   const raw=Buffer.from(entry.data,'base64');assert.equal(sha(raw),entry.sha256);
   if(entry.source.endsWith('Flow'))throw Error('retained flow unavailable');
   if(tag==='original'||entry.source.endsWith('sealed'))return {raw};
   const json=JSON.parse(raw),line=json.data.pool[0];
   assert.equal(line.c,'000837');assert.equal(line.ztp,13670);
   line.p=line.ztp+({atUpper:0,aboveUpper:10,belowUpper:-10})[tag];
   return {raw:Buffer.from(JSON.stringify(json))};
  };
  const a=await fetchPublicContext(evidence.options,{requestJson,now:()=>now}),p=a.limitPools;
  assert.equal(a.canTrade,false);assert.equal(a.canNotify,false);
  const exact=view(a,a.retrievedAt),candidate=structuredClone(context);
  if(tag!=='original')candidate.limitPools.broken.records[0].price=({atUpper:13.67,aboveUpper:13.68,belowUpper:13.66})[tag];
  const b=view(candidate,candidate.retrievedAt);
  if(tag==='original'){
   assert.equal(p.sealRate,24/39);assert.deepEqual(p.broken.records,context.limitPools.broken.records);
   assert.equal(view(a,a.retrievedAt-1).sentiment.status,'unknown');
  }
  r[tag]={sourceComplete:p.complete,brokenInvalid:p.broken.invalidCount,brokenRows:p.broken.records.length,sealRate:p.sealRate,renderedRate:exact.sentiment.sealRate??null,independentRead:b.sentiment.sealRate??null,
   interpretation:b.sentiment.reason};
 }
 return {hash:sha(full),cases:r};
}
(async()=>console.log(JSON.stringify({sha:digest,stock:stockReplay(),...(held&&local?{pool:await poolReplay()}:{}),scope:'No external fetch. Stock field reassembly uses SDK data only. First 13 retained fields plus two empty cells as a shape control. 15:10 tests change clocks only. Original Eastmoney bytes are replayed only in the December pools. Prices are changed in named controls.'},null,2)))().catch(e=>{console.error(e);process.exitCode=1});
