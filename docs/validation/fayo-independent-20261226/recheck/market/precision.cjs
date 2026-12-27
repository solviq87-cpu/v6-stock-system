'use strict';
// Explicit one-off governed sample, saved privately. Further runs replay saved rows.
const fs=require('fs'),p=require('path'),a=require('assert/strict'),crypto=require('crypto');
const root=p.resolve(process.argv[2],'V6_BO'),local=p.resolve(process.argv[3]);
process.env.V6_MARKET_REQUEST_STATE_DIR=p.join(local,'public-state');
const sample=p.join(local,'precision.json');
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const codes=['000001','000002','000010','300750'];
(async()=>{
 if(!fs.existsSync(sample)){
  a.equal(process.argv[4],'--collect');
  const {fetchBatchSnapshotTx}=require(root+'/em');
  const start=Date.now();
  const rows=await fetchBatchSnapshotTx(codes);
  fs.writeFileSync(sample,JSON.stringify({start,received:Date.now(),rows,sha:hash(fs.readFileSync(root+'/em.js'))}),{mode:0o600,flag:'wx'});
 }
 const receipt=JSON.parse(fs.readFileSync(sample));
 a.equal(receipt.sha,hash(fs.readFileSync(root+'/em.js')));
 const observed=receipt.rows.map(r=>({code:r.code,day:r.tradeDate,price:r.price,reference:r.preClose,reported:r.pct,fromPrices:+((r.price/r.preClose-1)*100).toFixed(8),quoteAt:r.quoteAt,receivedAt:r.receivedAt}));
 a.deepEqual(observed.map(r=>r.code).sort(),codes);
 a(observed.every(r=>r.day==='2026-12-25'));
 const {auditClose}=require(root+'/src/core/local-close-breadth');
 const roster={entries:codes.map(code=>({code})),rosterComplete:true,coverage:{expectedTotal:codes.length},source:'control-four-symbols-only',fetchedAt:receipt.received};
 const result=auditClose(roster,receipt.rows,'2026-12-25');
 const keys=['up','down','flat','observed','omittedCount','canTrade','canNotify','fullMarketVerified'];
 const by=(r,k)=>r.price>r.reference?'up':r.price<r.reference?'down':'flat';
 const fromPrices=Object.fromEntries(['up','down','flat'].map(k=>[k,observed.filter(x=>by(x)===k).length]));
 const header={em:receipt.sha,audit:hash(fs.readFileSync(root+'/src/core/local-close-breadth.js')),breadth:hash(fs.readFileSync(root+'/src/core/market-breadth.js')),sample:hash(fs.readFileSync(sample))};
 const {localCloseBreadth,observeCloseRegime,localReviewContext}=require(root+'/src/core/local-close-breadth');
 const dir=fs.mkdtempSync(p.join(require('os').tmpdir(),'fayo-rounding-'));
 let projection;
 try {
  // 3996 controlled unchanged rows only to meet the production reader's roster guard.
  const blank=receipt.rows.find(x=>x.code==='000001');
  a.equal(blank.price,blank.preClose);
  const all=[...receipt.rows,...Array.from({length:3996},(_,i)=>({...blank,code:String(600000+i)}))];
  const members={entries:all.map(({code})=>({code})),rosterComplete:true,source:'sina-hs_a',coverage:{expectedTotal:all.length},fetchedAt:receipt.received};
  const day='2026-12-25',state={closeSession:{day,archiveOnlyRead:true},marketClock:{trading:false}};
  const rep={...auditClose(members,all,day),roster:members};
  const file=p.join(dir,day+'.json');
  fs.writeFileSync(file,JSON.stringify(rep),{mode:0o600});
  const b=localCloseBreadth(state,dir);
  const fields=['day','quoteAt','knownAt','total','observed','adv','dec','flat'];
  const current=Object.fromEntries(fields.map(k=>[k,b[k]]));
  const r=observeCloseRegime(state,dir,{closeReceipt:current});
  const cmp=r.analysis.breadth;
  const raw=[...localReviewContext(state,dir).observations()].find(x=>x.code==='300750');
  a.equal(raw.pct,0);a.equal(raw.pctChange,0);
  a.equal(cmp.up,b.adv);a.equal(cmp.down,b.dec);a.equal(cmp.flat,b.flat);
  a.equal(r.canTrade,false);a.equal(r.canNotify,false);a.equal(r.analysis.usable,false);
  projection={controlledUnchanged:3996,archiveRawFlat:rep.summary.flat,archive300750Pct:raw.pct,lessControls:{up:b.adv,down:b.dec,flat:b.flat-3996},receiptMatches:true,usable:r.analysis.usable};
 } finally { fs.rmSync(dir,{recursive:true,force:true}); }
 console.log(JSON.stringify({header,observed,fromPrices,projection,audit:Object.fromEntries(keys.map(k=>[k,result.summary[k]])),omitted:result.omitted,scope:'Four-symbol controlled denominator, original Tencent quote reader and auditClose. No claim of a complete venue or intraday receipt.'},null,2));
})();
