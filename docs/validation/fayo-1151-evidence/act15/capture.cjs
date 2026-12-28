'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),old=fs.rmSync;
fs.rmSync=function(target,...args){
 if(typeof target==='string'&&path.dirname(target)===process.env.TMPDIR&&/^paper-evidence-/.test(path.basename(target))&&fs.existsSync(path.join(target,'pool.json'))){
  const file=path.join(target,'pool.json'),book=JSON.parse(fs.readFileSync(file)),event=book.account.events[0];
  const kind=event?.fillEvidence?.executionKind || (book.legacyFillEvidenceCount===1&&book.orders?.['new-format-order']?'mixed-history':null);
  if(['automatic-paper','research-manual','mixed-history'].includes(kind)){
   const dir=path.join(process.env.P,'data',kind);fs.mkdirSync(dir,{recursive:true});
   const files=fs.readdirSync(target).filter(f=>fs.statSync(path.join(target,f)).isFile());
   for(const f of files)fs.copyFileSync(path.join(target,f),path.join(dir,f));
   const digest=crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
   fs.appendFileSync(path.join(process.env.P,'logs','capture.ndjson'),JSON.stringify({kind,source:path.basename(process.argv[1]),files,digest,price:event.price,limit:book.orders[event.orderId].order.limitPrice,canTrade:event.fillEvidence?.canTrade??null,verifiedLive:event.fillEvidence?.verifiedLive??null})+'\n');
  }
 }
 return old.apply(this,[target,...args]);
}
