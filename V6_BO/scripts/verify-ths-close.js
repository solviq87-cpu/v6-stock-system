'use strict';
// Replay the preserved input archive, never contact a live provider.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {prepare}=require('./prepare-ths-close');
const {buildCloseScan,reportedHistory}=require('../src/core/close-market-scan');
const {withThsSessionClose}=require('../src/core/ths-close-history');
async function verify(){
 const dir=path.join(process.env.FAYO_DATA_ROOT,'fayo-history'),dirs=process.env.V6_CLOSE_HISTORY_DIR.split(path.delimiter);
 const code='600884',file=path.join(dirs[0],code+'.json'),day='2026-12-21';
 const original=fs.readFileSync(file,'utf8'),doc=JSON.parse(original);
 const scan=buildCloseScan(dir,dirs,day,Date.now(),null,'2026-12-18');
 const {quote,history}=reportedHistory(scan,dirs,code);
 assert.equal(history.sessionClose.providerFinalityCertified,false);
 assert.deepEqual([history.historicalOnly,history.canTrade,history.canNotify],[true,false,false]);
 assert.equal(history.rows.at(-1).reportedVolumeShares,22578198);
 assert.equal(history.rows.at(-1).amount,221017650);
 const codes=[...scan.reportedBars.keys()];
 let attempts=0;
 const report=await prepare(dir,day,dirs[0],codes,new Proxy({},{get(){attempts++;throw Error('unexpected download');}}));
 assert.deepEqual(report.retained,codes);
 assert.equal(attempts,0);
 assert.equal(fs.readFileSync(file,'utf8'),original);
 const rejected=[];
 function reject(name,h=doc.history,t=doc.head,q=quote){
  assert.equal(withThsSessionClose(h,t,q,day),null,name);
  rejected.push(name);
 }
 for(const [key,value] of Object.entries({preClose:9.61,volume:quote.volume+1,turnover:null,amount:quote.amount+10000,
     baseAnalysisAllowed:false,quoteSource:'ths',withdrawn:true,quoteAt:Date.parse(day+'T14:59:00+08:00')})){
  reject('quote.'+key,undefined,undefined,{...quote,[key]:value});
 }
 const {raw}=doc.head;
 for(const [key,value] of Object.entries({5:'600000',6:'9.61',13:'22578198.50',19:null,stop:1,stockStatus:'交易中',
     updateTime:day+' 14:58',conflict:true,1968584:null,199112:'-2.50'})){
  const body=JSON.parse(raw.slice(raw.indexOf('(')+1,raw.lastIndexOf(')')));
  body.items[key]=value;
  reject('head.'+key,undefined,{...doc.head,raw:raw.slice(0,raw.indexOf('(')+1)+JSON.stringify(body)+')'});
 }
 reject('callback',undefined,{...doc.head,raw:raw.replace(code,'600000')});
 reject('gap',{...doc.history,rows:doc.history.rows.filter((_,i)=>i!==8)});
 reject('basis',{...doc.history,adjust:'hfq'});
 reject('estimated',{...doc.history,amountMethod:'estimated'});
 const tmp=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'bar-check-'));
 try{
  const changed={...doc,head:{...doc.head,raw:raw+' '}};
  fs.writeFileSync(path.join(tmp,code+'.json'),JSON.stringify(changed),{mode:0o600});
  assert.throws(()=>reportedHistory(scan,[tmp],code),/日线归档已变化/);
  rejected.push('changed-after-scan');
 }finally{fs.rmSync(tmp,{recursive:true,force:true});}
 return {day,snapshot:scan.snapshotId,counts:scan.counts,codes,attempts,rejected};
}
verify().then(result=>console.log(JSON.stringify(result,null,2))).catch(e=>{console.error(e);process.exitCode=1;});
