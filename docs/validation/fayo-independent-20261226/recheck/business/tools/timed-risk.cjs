'use strict';
// Real paired issuer evidence and original publisher times from the market audit.
// Disposable, simulated paper position only. A defensive state does not certify
// allocation weights. No invented market quote, full-text entitlement or approval.
const req=require('node:module').createRequire(require('node:path').resolve('server.js'));
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),os=require('node:os'),assert=require('node:assert/strict');
const {readResearchRiskCenter}=req('./src/core/research-risk-center');
const {buildRiskWorkbench}=req('./src/core/risk-workbench');
const {buildAccountEquityEvidence}=req('./src/core/account-equity-evidence');
const {buildAccountSafetyRiskEvidence}=req('./src/core/account-safety-risk-evidence');
const {createPaperApplicationService}=req('./src/core/paper-application-service');
const j=req('./src/core/news-evidence-journal');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'audit-clock-'));
const sha=b=>crypto.createHash('sha256').update(b).digest('hex'),bytes=fs.readFileSync(process.argv[2]);
const docs=JSON.parse(bytes).documents;assert.equal(docs.length,2);
const file=path.join(root,'paper.json'),newsRoot=path.join(root,'news'),rawDir=process.argv[3];
const report={sha:process.env.AUDIT_SHA,node:process.version,source:'market/timed.json',sha256:sha(bytes),
 scope:'Two SZSE/CNInfo public documents with declared release times. Operator summaries only. Single artificial 100-share position and defensive restriction in a new private test account. No approved hedge weight or verified live valuation. No notification.',checks:[]};
try{
 const raw=n=>fs.readFileSync(path.join(rawDir,n)),cat=raw('refaug.json');
 const entries=docs.map(d=>{
   assert.equal(sha(cat),d.catalogueSha);const item=JSON.parse(cat).data.find(x=>x.annId===d.id);assert.equal(item.publishTime,d.venuePublicationShanghai);
   assert.equal(Date.parse(item.publishTime.replace(' ','T')+'+08:00'),d.publishedAt);assert.ok(d.publishedAt<d.pairKnownAt);
   const p=raw('ref'+d.id+'.pdf'),m=raw('cn'+d.id+'.pdf');assert.ok(p.equals(m));assert.equal(sha(p),d.bodySha);
   return {schemaVersion:1,source:'operator-szse-excerpts',kind:'original',supersedes:null,eventId:String(d.id),sourceRevisionId:d.bodySha,url:d.issuer,
     title:d.title,body:'核对人本地声明，未经自动认证。'+d.operatorNote,bodyScope:'declared-body',publishedAt:d.publishedAt,revisedAt:null,receivedAt:d.pairKnownAt,securities:[d.symbol]};
 });
 const day='2026-12-22',held=docs[0],symbol=held.symbol;let when=Date.parse(day+'T10:00:00+08:00');
 const cfg={file,clock:()=>when,calendar:{isOpen:d=>d===day}};
 const app=createPaperApplicationService(cfg);app.initialize(100000);
 const order={orderId:'one',symbol,side:'buy',quantity:100,limitPrice:10,tradeDate:day};
 app.submit(order);app.fill('one','one-fill',{symbol,source:'simulated',tradeDate:day,timestamp:when,volumeUnit:'shares',volume:100000,price:10,upperLimit:12,lowerLimit:8,suspended:false,tradable:true});
 when+=1000;app.setDefensiveControl({expectedRevision:app.read().revision,state:'restricted',reason:'测试限制，等待原审批'});
 assert.throws(()=>app.submit({...order,orderId:'blocked'}),/防御/);
 assert.throws(()=>app.setDefensiveControl({expectedRevision:app.read().revision,state:'open',reason:'测试缺批准'}),/明确审批/);
 const stamp=Date.now();assert.ok(stamp>Math.max(...entries.map(x=>x.receivedAt)));
 const receipt=j.appendBatch(newsRoot,entries,{now:stamp}),again=j.appendBatch(newsRoot,entries,{now:stamp});
 assert.ok(again.results.every(r=>r.reused));assert.equal(j.readJournal(newsRoot).length,2);
 const before=sha(fs.readFileSync(file));
 const book=createPaperApplicationService(cfg).read();
 for(const now of [held.pairKnownAt,stamp-1,stamp]){
   const research=readResearchRiskCenter({now,newsRoot,holdingSymbols:[symbol]}),equity=buildAccountEquityEvidence({book,accountId:'pool',quotes:{},now});
   const accountSafety=buildAccountSafetyRiskEvidence({book,accountId:'pool',now});
   const result=buildRiskWorkbench({accountId:'pool',accountSafety,now,equity,research});
   assert.equal(result.writesAccount,false);assert.equal(result.canTrade,false);assert.notEqual(equity.status,'complete');
   const selected=result.risks.filter(r=>r.rootCauseId.startsWith('news/holding/'));
   const defense=result.risks.find(r=>r.rootCauseId==='account/defensive-control');
   assert.equal(defense.status,'active');assert.equal(selected.length,Number(now>=stamp));
   if(selected.length){
     const e=selected[0];assert.equal(e.status,'unknown');assert.equal(e.canNotify,false);
     assert.equal(e.firstKnowableAt,stamp);const data=e.references;
     assert.equal(data.sourceEventId,String(held.id));assert.equal(data.sourceRevisionId,held.bodySha);
     assert.equal(data.publishedAt,held.publishedAt);assert.equal(data.receivedAt,held.pairKnownAt);assert.equal(data.accountEpoch,equity.accountEpoch);
     assert.deepEqual(data.holdingSymbols,[symbol]);
   }
   report.checks.push({now,symbol,quantity:equity.positions[0].quantity,records:research.news.rows.length,related:selected.length,defensiveControl:defense.status,
      valuation:equity.status,canTrade:result.canTrade,writesAccount:result.writesAccount,canNotify:research.canNotify});
 }
 assert.equal(before,sha(fs.readFileSync(file)));
 report.held={symbol,id:held.id,publishedAt:held.publishedAt,receivedAt:held.pairKnownAt,recordedAt:stamp};
 report.other=docs[1].symbol;report.otherRelated=0;report.blockedPurchase=true;report.blockedUnapprovedRelease=true;report.repeatReused=2;report.changedOnReads=false;
 console.log(JSON.stringify(report,null,2));
}finally{fs.rmSync(root,{recursive:true,force:true})}
