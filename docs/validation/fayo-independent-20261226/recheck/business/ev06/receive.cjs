// Optional, authorized historical cross-check only. Offline verification never invokes this file.
// One original transport per symbol. Never retry a recorded attempt or switch source.
'use strict';
const A=require('node:assert/strict'), fs=require('node:fs'), p=require('node:path'),crypto=require('node:crypto');
const [root,w,index]=process.argv.slice(2), web=p.resolve(w), i=Number(index);
A.match(index,/^[012]$/); A.ok(process.env.V6_MARKET_REQUEST_STATE_DIR && p.isAbsolute(process.env.V6_MARKET_REQUEST_STATE_DIR));
const core=p.resolve(root,'V6_BO/src/core');
const {requestPublicStockJson,fetchPublicStockHistory}=require(p.join(core,'public-stock-history.js'));
const {marketRequests:govern}=require(p.join(core,'market-request-governor.js'));
const read=file=>JSON.parse(fs.readFileSync(file)), hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const stored=v=>p.join(web,'daily-chart-'+v+'.raw'), order=['600276','600410','600797'],symbol=order[i];
const base=p.join(web,'daily-603069.raw'),template=read(base+'.json');
A.equal(template.sha256,'13e4ddae9730c821b8d786c4c8a71f76480f4783954b9bdc6d16abc694e531bd');
A.equal(hash(fs.readFileSync(base)),template.sha256);
const target=template.url.replace('sh603069,','sh'+symbol+',');
A.deepEqual([...new URL(target).searchParams],[['param','sh'+symbol+',day,,,180,']]);
for (const code of order.slice(0,i)) {
  const prev=read(stored(code)+'.json'); A.equal(prev.valid,true); A.equal(prev.status,200); A.equal(prev.symbol,code);
  A.equal(prev.sha256,hash(fs.readFileSync(stored(code)))); A.ok(Date.now()-Date.parse(prev.receivedAt)>=20000);
}
const file=stored(symbol),meta=file+'.json';
A.equal(fs.existsSync(file),false);
const receipt={symbol,provider:'tencent',priceBasis:'unadjusted',days:180,templateDigest:template.sha256,requestAt:new Date().toISOString(),valid:false};
fs.writeFileSync(meta,JSON.stringify(receipt),{flag:'wx',mode:0o600});
(async()=>{
 const st=govern.state(target); A.equal(st.cooldownLeftMs,0); A.equal(st.stateUnavailable,false);
 const r=await requestPublicStockJson(target);
 receipt.receivedAt=new Date().toISOString();
 Object.assign(receipt,{status:r.status,size:r.raw.length,sha256:hash(r.raw)});
 fs.writeFileSync(file,r.raw,{flag:'wx',mode:0o600});
 const o=await fetchPublicStockHistory({symbol,provider:'tencent',historyDays:180},{now:Date.parse(receipt.receivedAt),requestJson:async url=>{
   A.deepEqual([...new URL(url).searchParams],[...new URL(target).searchParams]); return {status:r.status,raw:r.raw};
 }});
 A.equal(o.status,'observed-unverified'); A.equal(o.rawHash,receipt.sha256); A.equal(o.priceBasis,'unadjusted');
 A.equal(o.metadataAvailability.corporateActions,'unknown'); A.equal(o.futureCount+o.duplicateCount,0);
 receipt.bars=o.stock.bars.length; A.equal(receipt.bars,180);
 receipt.valid=true;
})().catch(e=>{
 receipt.error=typeof e.code==='string'&&/^[a-zA-Z0-9_-]+$/.test(e.code)?e.code:'failed';
 receipt.status??=e.response?.status??e.status??null;
 receipt.resumeAt=e.resumeAt??null;
 if(e.response?.raw && !fs.existsSync(file)) {
  receipt.receivedAt=new Date().toISOString(); receipt.size=e.response.raw.length;
  receipt.sha256=hash(e.response.raw); fs.writeFileSync(file,e.response.raw,{flag:'wx',mode:0o600});
 }
 process.exitCode=1;
}).finally(()=>{
 const s=govern.state(target),m=govern.measure(target);
 Object.assign(receipt,{attempts:m.transports.curl.attempts,cooldownUntil:s.cooldownUntil,unavailable:s.stateUnavailable,sharedStartBudget:m.crossProcessStartBudget});
 fs.writeFileSync(meta,JSON.stringify(receipt,null,2)+'\n'); console.log(receipt);
});
