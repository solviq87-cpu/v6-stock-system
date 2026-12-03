'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
async function seed(repo,tmp){
 const {observeStock}=require(path.join(repo,'V6_BO/src/core/stock-observation-research'));
 const {fetchPublicStockStatusEvidence}=require(path.join(repo,'V6_BO/src/core/public-stock-status-evidence'));
 const receipts=[];
 for(const [symbol,provider] of [['600000','eastmoney'],['600000','tencent'],['600001','eastmoney']]){
  const now=Date.now(),day=new Date(now+28800000).toISOString().slice(0,10),plan='合成分红计划 '+symbol+' '+provider;
  const bars=Array.from({length:36},(_,i)=>({date:new Date(Date.parse(day+'T00:00:00Z')-(36-i)*86400000).toISOString().slice(0,10),open:10,close:10.4,high:10.6,low:9.8,volume:10000,knownAt:now}));
  const raw=Buffer.from(JSON.stringify(bars.map(({knownAt,...row})=>row))),rawHash=crypto.createHash('sha256').update(raw).digest('hex');
  const history={status:'observed-unverified',source:provider,provider,priceBasis:'unadjusted',retrievedAt:now,rawHash,rawEvidence:{encoding:'base64',data:raw.toString('base64'),byteLength:raw.length,sha256:rawHash},units:{volume:'shares',amount:null},errors:[],provenance:{source:provider,rawHash,firstObservedAt:now,sourceTimestamp:null},stock:{symbol,name:'合成分红档案',source:provider,provider,priceBasis:'unadjusted',observedAt:now,bars}};
  const result=await observeStock({symbol,provider,includeContext:true},{observationRoot:path.join(tmp,'data/stock-observations'),memoryRoot:path.join(tmp,'data/stock-intelligence-memory'),fetchHistory:async()=>history,fetchContext:async()=>null,fetchSectors:async()=>null,fetchStatus:query=>fetchPublicStockStatusEvidence(query,{requestJson:async target=>{
   const url=new URL(target),name=url.searchParams.get('reportName');
   if(name==='RPT_SHAREBONUS_DET')return {raw:Buffer.from(JSON.stringify({success:true,result:{count:1,pages:1,data:[{SECURITY_CODE:symbol,SECUCODE:symbol+'.SH',SECURITY_NAME_ABBR:'合成分红档案',REPORT_DATE:'2026-06-30',PLAN_NOTICE_DATE:'2026-11-30',NOTICE_DATE:'2026-11-30',PUBLISH_DATE:'2026-11-30',EQUITY_RECORD_DATE:'2026-12-09',EX_DIVIDEND_DATE:'2026-12-10',IMPL_PLAN_PROFILE:plan,ASSIGN_PROGRESS:'预案',PRETAX_BONUS_RMB:provider==='eastmoney'?0:0.0001}]}}))};
   if(name==='RPT_CUSTOM_SUSPEND_DATA_INTERFACE')return {raw:Buffer.from(JSON.stringify({success:true,result:{count:0,pages:0,data:[]}}))};
   throw Error('synthetic limits unavailable');
  }})});
  assert.equal(result.stockStatus.dividendEvents.records.length,1);assert.equal(result.evidenceBundle.stockStatus.dividendEvents.records[0].planText,plan);assert.match(result.evidenceBundle.hash,/^[a-f0-9]{64}$/);
  receipts.push({symbol,provider,bundleHash:result.evidenceBundle.hash,plan,knownAt:result.stockStatus.dividendEvents.records[0].knownAt});
 }
 return receipts;
}
if(require.main===module)seed(process.argv[2],process.argv[3]).then(rows=>console.log(JSON.stringify(rows))).catch(e=>{console.error(e);process.exitCode=1;});
module.exports={seed};
