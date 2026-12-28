'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {createPaperApplicationService}=require(path.resolve('src/core/paper-application-service'));
const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'distinct-payments-'));
try{
 const file=path.join(dir,'book.json');
 const app=createPaperApplicationService({file,clock:()=>Date.parse('2026-11-17T10:00:00+08:00')});
 let book=app.initialize(1e12);
 function pay(cashDelta){
  book=app.settle({eventId:'dividend-'+book.revision,actionId:'money-action',sourceRecordId:'statement-'+book.revision,symbol:'600000',kind:'cash-dividend',source:'imported',provider:'isolated-not-certified',effectiveDate:'2026-11-17',publishedAt:'2026-11-16T16:00:00+08:00',expectedQuantity:0,expectedCostBasis:0,cashDelta,shareDelta:0,basisDelta:0},book.revision);
 }
 const boundary=2**46;
 while(book.account.cash<boundary)pay(Math.min(1e12,boundary-book.account.cash));
 pay(0);
 assert.equal(book.account.cash,boundary);
 const original=fs.readFileSync(file);
 assert.throws(()=>pay(.01),/整数分/);
 assert.deepEqual(fs.readFileSync(file),original);
 assert.equal(app.read().account.cash,boundary);
 pay(.02);
 assert.equal(Math.round(app.read().account.cash*100),boundary*100+2);
 console.log(JSON.stringify({scope:'temporary simulated account, distinct original records',boundary,rejectedCents:1,rejectionPreservesFile:true,acceptedCents:2,actualCents:Math.round(app.read().account.cash*100),utc:new Date()}));
}finally{fs.rmSync(dir,{recursive:true,force:true});}
