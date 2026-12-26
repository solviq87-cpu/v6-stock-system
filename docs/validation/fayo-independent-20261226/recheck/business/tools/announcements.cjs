'use strict';
// Source announcements read from the separate market audit. Never generates an
// authorization reference, publication minute or CNINFO journal attestation.
const req=require('module').createRequire(require('path').resolve('server.js'));
const fs=require('fs'),assert=require('assert/strict'),path=require('path'),crypto=require('crypto'),os=require('os');
const {readResearchRiskCenter}=req('./src/core/research-risk-center');
const {buildRiskWorkbench}=req('./src/core/risk-workbench');
const {buildAccountEquityEvidence}=req('./src/core/account-equity-evidence');
const journal=req('./src/core/news-evidence-journal');
const {createPaperApplicationService}=req('./src/core/paper-application-service');
const bytes=fs.readFileSync(process.argv[2]),hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const docs=JSON.parse(bytes).documents;assert.equal(docs.length,5);
const root=fs.mkdtempSync(path.join(os.tmpdir(),'audit-dated-doc-'));
const target='002689',held=docs.find(d=>d.symbol===target),now=Date.now();
const out={sha:process.env.AUDIT_SHA,node:process.version,at:now,source:'market/notices.json',scope:'Dates and ID from official paired SZSE/CNInfo PDFs checked by market audit. Summaries only. No inferred minute, no private archive or binding, no assumption of current tradability. Isolated account from earlier simulated receipt, missing present valuation is intentional.',sha256:hash(bytes),target};
try{
 const newsRoot=path.join(root,'independent-journal');
 const entries=docs.map(d=>{
  assert.equal(d.firstReleaseMinute,null);assert.ok(d.pairedKnownAt&&Date.parse(d.pairedKnownAt)<now);
  assert.ok(d.issuerSource.startsWith('https://disc.static.szse.cn/'));
  assert.ok(d.matchingMirror.endsWith('/'+d.id+'.PDF'));
  return {schemaVersion:1,source:'szse-operator-notes',kind:'original',supersedes:null,eventId:String(d.id),sourceRevisionId:d.sha,
    title:d.title,url:d.issuerSource,body:'核对摘要，披露日期 '+d.day+'，发布分钟未知。'+d.verifiedSummary,bodyScope:'declared-body',
    publishedAt:null,revisedAt:null,receivedAt:Date.parse(d.pairedKnownAt),securities:[d.symbol]};
 });
 journal.appendBatch(newsRoot,entries,{now});
 const result=readResearchRiskCenter({now,newsRoot,holdingSymbols:[target]});
 assert.equal(result.canTrade,false);assert.equal(result.canNotify,false);
 assert.equal(result.news.rows.length,5);assert.equal(result.news.holdingWindow.total,1);
 const ref=result.news.holdingWindow.rows[0];
 assert.equal(ref.publishedAt,null);assert.equal(ref.sourceRevisionId,held.sha);assert.equal(ref.eventId,String(held.id));
 const when=Date.parse('2026-12-22T10:00:00+08:00');
 const file=path.join(root,'paper.json'),app=createPaperApplicationService({file,clock:()=>when,calendar:{isOpen:d=>d==='2026-12-22'}});
 app.initialize(100000);
 const order={orderId:'prior',symbol:target,side:'buy',quantity:100,limitPrice:10,tradeDate:'2026-12-22'};
 app.submit(order);app.fill('prior','prior-fill',{symbol:target,source:'simulated',tradeDate:order.tradeDate,timestamp:when,volumeUnit:'shares',volume:10000,price:10,upperLimit:11,lowerLimit:9,suspended:false,tradable:true});
 const before=hash(fs.readFileSync(file)),equity=buildAccountEquityEvidence({book:app.read(),accountId:'pool',quotes:{},now});
 const board=buildRiskWorkbench({accountId:'pool',now,equity,research:result});
 const related=board.risks.filter(r=>r.rootCauseId.startsWith('news/holding/'));
 assert.equal(related.length,0);assert.equal(board.canTrade,false);assert.equal(board.writesAccount,false);
 assert.equal(before,hash(fs.readFileSync(file)));
 Object.assign(out,{documents:entries.length,selected:result.news.holdingWindow.total,sourceRecord:String(held.id),publicationDay:held.day,publishedAt:ref.publishedAt,recordedAt:ref.recordedAt,support:ref.supportStatus,positionQuantity:equity.positions[0].quantity,
  boardRows:related.length,researchCanTrade:result.canTrade,researchCanNotify:result.canNotify,unchanged:true,
  explanation:'risk-workbench.js:130 accepts a date-only source for cninfo-operator-pdf, not an undated operator note. The note remains in research. Do not supply midnight as known publication time.'});
 console.log(JSON.stringify(out,null,2));
}finally{fs.rmSync(root,{recursive:true,force:true})}
