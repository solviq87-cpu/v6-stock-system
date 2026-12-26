'use strict';
// Original Tencent parser with dated bytes, then original price windows on two genuine first-price anchors.
// No writes. Prices acquired late cannot by themselves change any call made on the target day.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const req=require('node:module').createRequire(path.resolve('server.js'));
const {fetchPublicStockHistory}=req('./src/core/public-stock-history');
const {reviewOriginalPriceWindow}=req('./src/core/daily-pick-review');
const web=path.resolve(process.argv[2]),venue=JSON.parse(fs.readFileSync(process.argv[3]));
const read=f=>fs.readFileSync(path.join(web,f)),sha=x=>crypto.createHash('sha256').update(x).digest('hex'),digest=x=>sha(JSON.stringify(x));
const radar=req('../docs/validation/fayo-1149-radar-daily-roots.json'),sids=[...radar.anchors,'000837','002235'];
assert.equal(sids.length,9);assert.deepEqual(radar.views[0].pending,radar.views[1].pending);
const out={sha:process.env.AUDIT_SHA,node:process.version,scope:'Dated late Tencent day responses. Same provider, decoded request keys and basis. Original engine exercised in memory, labels are neither original journal entries nor a natural scheduler or delivery receipt. SZSE ex-date control is restricted to dated official memo and instrument code, not all actions.',receipts:[],anchors:[],checks:{barCount:0,ohlcSohu:0,ohlcSzse:0,szseWithinOneLot:0,sohuLotsAgreement:0,rootSymbolsAvailable:0}};
const qtyDelta=[],controlQuotes=new Map(),cols=['open','high','low','close'];
for(const f of ['sohuProbe.json',...Array.from({length:5},(_,i)=>'sohu'+(i+1)+'.json')]){
 const bytes=read(f);assert.equal(sha(bytes),JSON.parse(read(f+'.json')).sha256);
 for(const item of JSON.parse(new TextDecoder('gb18030').decode(bytes)))controlQuotes.set(item.code.slice(3),new Map(item.hq.map(b=>[b[0],[b[1],b[6],b[5],b[2],b[7]].map(Number)])));
}
const event=(symbol,bars,asOf,provenance)=>{
 const ev={kind:'analysis',recordedAt:asOf,data:{symbol,provider:'tencent',priceBasis:'unadjusted',currency:'CNY',asOf,observationHash:digest(bars),bars,provenance}};
 ev.hash=digest(ev);return ev;
};
(async()=>{
 for(const symbol of sids){
  const f='daily-'+symbol+'.raw',raw=read(f),r=JSON.parse(read(f+'.json'));
  assert.equal(sha(raw),r.sha256);assert.equal(r.status,200);
  const at=Date.parse(r.receivedAt);let requestUrl;
  const source=await fetchPublicStockHistory({symbol,historyDays:180,provider:'tencent'},{now:at,requestJson:async url=>{
    requestUrl=url;const x=new URL(url),y=new URL(r.url);assert.equal(x.origin+x.pathname,y.origin+y.pathname);assert.deepEqual([...x.searchParams],[...y.searchParams]);return {status:r.status,raw};
  }});
  assert.equal(source.status,'observed-unverified');assert.equal(source.rawHash,r.sha256);assert.equal(source.retrievedAt,at);
  assert.equal(source.provider,'tencent');assert.equal(source.priceBasis,'unadjusted');assert.equal(source.units.volumeMultiplier,100);
  assert.equal(source.canTrade,false);assert.equal(source.canNotify,false);assert.equal(source.metadataAvailability.corporateActions,'unknown');
  const bars=source.stock.bars;out.checks.barCount+=bars.length;
  assert.ok(bars.every(b=>b.knownAt===at));const win=bars.filter(b=>b.date>='2026-12-21');
  const same=venue.securities[symbol]?.rows;
  if(radar.anchors.includes(symbol))out.checks.rootSymbolsAvailable++;
  assert.equal(win.length,5);assert.equal(win.at(-1).date,'2026-12-25');
  const soh=controlQuotes.get(symbol);assert.equal(!!soh,symbol!=='002235');
  for(const b of win){
    if(soh){
     assert.deepEqual(cols.map(c=>b[c]),soh.get(b.date).slice(0,4));out.checks.ohlcSohu++;if(b.volume===soh.get(b.date)[4]*100)out.checks.sohuLotsAgreement++;
    }
    if(same){
     const item=same.find(s=>s.date===b.date);
     assert.deepEqual(cols.map(c=>b[c]),cols.map(c=>item[c]));out.checks.ohlcSzse++;
     const sz=Math.round(Number(item.reportedWanShares)*10000);if(Math.abs(b.volume-sz)<=100)out.checks.szseWithinOneLot++;
     qtyDelta.push({symbol,date:b.date,shares:sz-b.volume,pct:(sz-b.volume)/sz*100});
    }
  }
  out.receipts.push({symbol,url:r.url,applicationEncoding:requestUrl,sameQuery:true,status:r.status,sha256:r.sha256,size:r.size,receivedAt:r.receivedAt,first:bars[0].date,last:bars.at(-1).date,bars:bars.length,finalityConfirmed:source.provenance.supplierFinalityConfirmed,volumeMultiplier:source.units.volumeMultiplier,windowOHLCVDigest:digest(win)});
  const anchor=venue.anchors.find(x=>x.code===symbol);
  if(!anchor)continue;
  const file='../'+anchor.path;assert.equal(sha(fs.readFileSync(file)),anchor.sha256);
  assert.equal(anchor.source,source.provider);
  const dates=win.slice(2).map(b=>b.date),p={code:symbol,source:anchor.source,price:anchor.price,priceBasis:'unadjusted'};
  const original=event(symbol,win,at,{rawHash:r.sha256,receivedAt:at,requestUrl:r.url});
  const control=win.slice(2).map(b=>({...b,corporateAction:same.find(row=>row.date===b.date).exInMemo,corporateActionKnownAt:Date.parse(venue.memos['ex'+b.date.slice(-2)].xlsx.receivedAt)}));
  assert.ok(control.every(b=>b.corporateActionKnownAt<at&&b.corporateAction===false));assert.equal(venue.securities[symbol].haltNoticeInWindow,false);
  const overlay=event(symbol,control,at,{...original.data.provenance,exDateOnly:true});
  for(const n of [1,3]){
    const rawResult=reviewOriginalPriceWindow(p,dates,n,[original],at,true),before=reviewOriginalPriceWindow(p,dates,n,[original],at-1,true);
    const different=reviewOriginalPriceWindow({...p,source:'other'},dates,n,[original],at,true);
    const check=reviewOriginalPriceWindow(p,dates,n,[original,overlay],at,true);
    const atClose=reviewOriginalPriceWindow(p,dates,n,[original],Date.parse(dates[n-1]+'T16:00:00+08:00'));
    assert.equal(rawResult.status,'corporate-action-unknown');assert.equal(rawResult.receivedAt,at);assert.equal(rawResult.netReturn,null);
    assert.equal(rawResult.changePct,null);assert.ok(Math.abs(rawResult.rawChangePct-anchor.observations.find(x=>x.days===n).rawPct)<=0.00000051);
    assert.equal(check.status,'observed');assert.equal(check.changePct,rawResult.rawChangePct);
    for(const res of [different,before,atClose])assert.equal(res.status,'missing-bar');
    out.anchors.push({symbol,id:anchor.id,horizon:n,target:dates[n-1],source:p.source,priceBasis:p.priceBasis,price:anchor.price,lagMs:anchor.lagMs,receivedAt:r.receivedAt,
      rawChangePct:+rawResult.rawChangePct.toFixed(6),status:rawResult.status,changePct:rawResult.changePct,netReturn:rawResult.netReturn,
      beforeReceipt:before.status,atTargetClose:atClose.status,differentSource:different.status,exDateOnlyControl:check.status,execution:check.execution,resultDigest:digest(rawResult)});
  }
 }
 assert.equal(out.anchors.length,4);
 const maxPercent=qtyDelta.reduce((r,b)=>b.pct>r.pct?b:r);
 out.volume={n:qtyDelta.length,scope:'SZSE displayed 10,000-share field times 10000 minus late Tencent daily volume times 100. No assumption of equal coverage, original volume precision, cause or completeness.',positive:qtyDelta.filter(x=>x.shares>0).length,minShares:Math.min(...qtyDelta.map(x=>x.shares)),maxShares:Math.max(...qtyDelta.map(x=>x.shares)),maxPercentOfDisplayed:maxPercent,sha256:digest(qtyDelta)};
 console.log(JSON.stringify(out,null,2));
})().catch(e=>{console.error(e);process.exitCode=1;});
