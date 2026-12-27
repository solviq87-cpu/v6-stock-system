'use strict';
// Offline replay of a single real field slice, not a new request.
const fs=require('fs'),p=require('path'),os=require('os'),A=require('assert/strict'),C=require('crypto');
A(Object.keys(os.networkInterfaces()).every(x=>x==='lo'));
const root=p.resolve(process.argv[2],'V6_BO'),local=p.resolve(process.argv[3]);
const sha=q=>C.createHash('sha256').update(q).digest('hex');
const fn=['stock-observation-research','public-stock-history','public-stock-status-evidence','public-market'];
const [obs,hist,status,market]=fn.map(f=>require(p.join(root,'src/core/'+f+'.js')));
const path=p.join(local,'paired-quote.bin'),packet=fs.readFileSync(path),m=JSON.parse(fs.readFileSync(path+'.meta'));
A.equal(sha(packet),m.sha256);A.equal(m.requested,46);A(m.url.includes('sz302132'));
A.equal(sha(fs.readFileSync(p.join(root,'em.js'))),m.adapterSha256);
A.equal(sha(fs.readFileSync(p.join(root,'src/core/public-market.js'))),m.unitSha256);
const symbol='302132',url='https://qt.gtimg.cn/q=sz302132',prefix='v_sz302132="';
const i=packet.indexOf(prefix);A(i>=0&&i===packet.lastIndexOf(prefix));
const end=packet.indexOf('";',i);A(end>i);
const fragment=packet.subarray(i,end+2);
const quote=market.parse('tencent',new TextDecoder('gb18030',{fatal:true}).decode(fragment),symbol);
A.equal(quote.code,symbol);A.equal(quote.volume,11620500);A.equal(quote.price,54.1);A.equal(quote.timestamp,Date.parse('2026-12-25T16:14:57+08:00'));
const opts={symbol,provider:'tencent'};
const probe=f=>{try{const r=f();return r?.status??'accepted'}catch(e){return e.message}};
const paths=Object.fromEntries(fn.map(f=>[f+'.js',sha(fs.readFileSync(p.join(root,'src/core/'+f+'.js')))]));
(async()=>{
 const dir=fs.mkdtempSync(p.join(os.tmpdir(),'stock-empty-'));
 try{
 const results={runtime:process.version,sourceSha:paths,actualPacket:{hash:sha(packet),membersRequested:m.requested,receivedAt:m.receivedAt,sliceOffset:i,sliceBytes:fragment.length,sliceSha:sha(fragment),parsedShares:quote.volume,sourceTime:quote.timestamp,actualDirectParser:'accepted'},negative:{}};
 const empty=()=>obs.readStockObservationResearch(opts,{observationRoot:dir,now:m.receivedAt,barsOnly:true});
 results.validate=probe(()=>obs.validateOptions(opts));
 results.empty=probe(empty);
 if(results.empty==='empty'){const e=empty();A.equal(e.stock,null);A(e.researchOnly&&!e.canNotify&&!e.canTrade&&!e.verifiedLive);A.equal(e.observation.revision,0)}
 results.historyID=hist.isPublicAshareSymbol(symbol);
 const seen=[];
 try{
 const r=await hist.fetchPublicStockHistory(opts,{now:m.receivedAt,requestJson:async target=>{seen.push(new URL(target).searchParams.get('param')?.split(',')[0]);throw Error('offline control, no history input')}});
 A(!r.verifiedLive&&!r.canNotify&&!r.canTrade);results.history={status:r.status,rows:r.stock.bars.length};
 }catch(e){results.history={rejected:e.message}}
 results.history.targets=seen;
 for(const date of ['2026-12-25','2026-12-24']){
  try{
   const v=await status.fetchPublicStockStatusEvidence({symbol,date},{now:m.receivedAt,requestJson:async t=>{if(t===url)return {raw:fragment};throw Error('no evidence for this source in the replay')}});
   const s=v.priceLimits;
   A.equal(s.symbol,symbol);A.equal(s.quoteAt,quote.timestamp);A.equal(s.limitUpPrice,63.36);A.equal(s.limitDownPrice,42.24);A.equal(s.preopenObserved,false);
   A.equal(s.status,date==='2026-12-25'?'observed-unverified':'dated-snapshot');
   A(!v.canTrade&&!v.canNotify&&!v.verifiedLive);
   results[date]={status:s.status,sourceDay:s.tradeDate,upper:s.limitUpPrice,lower:s.limitDownPrice,receivedAt:s.receivedAt,preopenObserved:s.preopenObserved,dividends:v.dividendEvents.status,halts:v.suspensionAnnouncements.status};
  }catch(e){if(e.message!=='A股代码无效')throw e;results[date]={rejected:e.message}}
 }
 for(const c of ['302133','302131','3021321','399106','689009','30213','302132 ','000001','300750','301072']){
  const r=probe(()=>obs.validateOptions({...opts,symbol:c}));const ok=['000001','300750','301072'].includes(c);A.equal(r==='accepted',ok);A.equal(hist.isPublicAshareSymbol(c),ok);results.negative[c]=r==='accepted'
 }
 A.deepEqual(fs.readdirSync(dir),[]);
 results.scope='Read-only empty archive; requestJson is a local adapter. Only the exact Tencent line is replayed. No actual history, entitlement, order or strategy eligibility inferred.';
 console.log(JSON.stringify(results,null,2));
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1});
