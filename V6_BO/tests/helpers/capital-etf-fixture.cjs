'use strict';
// Isolated ETF statements for the original import, report and card paths.
// No actual market, editor, account or vendor authorization is represented.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const assert=require('node:assert/strict');
const source='provided-feed',start=Date.parse('2026-11-20T10:00:03+08:00'),end=start+300000,receipt=end+5000;
const calendar=require('../../src/core/research-calendar-source').readResearchCalendar({asOf:receipt});
const grant=scope=>({scope,status:'granted',provider:source,evidenceId:'isolated-document',validFrom:start-172800000,validUntil:end+86400000});
const proof=(id,kind,stamp)=>({id,source,kind,publishedAt:stamp,revision:1});
const profile=(fund,group)=>({...proof('profile-'+fund,'fund-profile',start-720000),fund,class:group,exchange:'SSE',
 validFrom:start-720000,validUntil:end+600000});
const window=(fund,amount)=>({...proof('etf-'+fund,'etf-window',end),fund,profileId:'profile-'+fund,profileSource:source,
 authorization:grant('etf-minute'),unit:'CNY',amountBasis:'cumulative-traded-amount',rebalanceDay:false,
 points:Array.from({length:6},(_,i)=>({code:fund,source,quoteAt:start+60000*i,receivedAt:start+60000*i+500,
  suspended:false,sessionOpen:true,currency:'CNY',amount:10000+i*amount/5}))});
const shares=(date,total)=>({...proof('shares-'+date,'fund-shares',Date.parse(date+'T09:00:00+08:00')),fund:'510300',
 unit:'fund-shares',effectiveDate:date,shares:total,authorization:grant('fund-shares')});
const evidence=(r,recordedAt)=>({...r,recordedAt,firstKnownAt:recordedAt,archiveHash:'a'.repeat(64),
 inputOrigin:'explicit-private-import',independentlyVerified:false});
const records=()=>[evidence(profile('510300','broad'),start-600000),evidence(profile('512000','industry'),start-600000),
 evidence(window('510300',100),receipt-1000),evidence(window('512000',300),receipt)];
const endpoint='/api/research/deep/capital-policy';
async function authorizedServer(){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'etf-projection-')),clockFile=path.join(dir,'clock');
 const tick=n=>fs.writeFileSync(clockFile,String(n));
 tick(start-600000);
 let server;
 const close=async()=>{try{if(server)await server.close();}finally{fs.rmSync(dir,{recursive:true,force:true});}};
 try{
  server=await require('./v6-studio-fixture').createFixture({count:1,clockFile});
  const upload=async(records,revision)=>{
   const r=await server.request('/api/research/deep/evidence','POST',{type:'assetObservations',records,revision,requestId:'etf_asset_batch_'+revision});
   assert.equal(r.status,200,r.body?.error);
  };
  const refresh=async()=>{
   const r=await server.request('/api/research/deep');
   assert.equal(r.status,200,r.body?.error);
   return r.body.result.research.modules[69].assetTransmission.reports.F172;
  };
  await upload([profile('510300','broad'),profile('512000','industry')],0);
  tick(receipt);
  await upload([window('510300',100),window('512000',300)],1);
  const initial=await refresh();
  let revision=2;
  const policy=async()=>{
   const journal=require('../../src/core/news-evidence-journal');
   const root=path.join(server.tmp,'data/news-evidence');
   const item={schemaVersion:1,source:'isolated-policy',kind:'original',supersedes:null,eventId:'policy-a',
    sourceRevisionId:'edition-a',url:'https://example.test/disclosure',title:'隔离政策公告',body:'本地页面核验专用。',
    securities:['600001'],publishedAt:receipt-60000,revisedAt:null,firstObservedEditionRevisedAt:receipt-30000,
    receivedAt:receipt-1000};
   const newsRef=journal.appendBatch(root,[item],{now:receipt+500}).results[0].eventHash;
   tick(receipt+1000);
   const row={id:'policy-a',policyId:'policy-a',kind:'stage',stage:'announced',effectiveDate:null,
    revision:1,source:item.source,newsRef};
   const uploaded=await server.request('/api/research/deep/evidence','POST',{type:'policyEvidence',records:[row],
    revision,requestId:'policy_edition_1'});
   assert.equal(uploaded.status,200,uploaded.body?.error);revision++;
   assert.equal((await refresh()).computed,1);
   return ()=>{
    const {firstObservedEditionRevisedAt,...previous}=item;
    const now=receipt+2000;
    tick(now);
    journal.appendBatch(root,[{...previous,kind:'retracted',supersedes:newsRef,sourceRevisionId:'edition-b',
     securities:[],title:'撤回',body:'原政策撤回。',revisedAt:now,receivedAt:now}],{now});
   };
  };
  const replace=async()=>{
   tick(receipt+3000);
   const revised=window('512000',300);
   revised.revision=2;revised.points[3].amountMethod='close-times-volume-estimate';
   await upload([revised],revision);
   return refresh();
  };
  return {server,close,initial,replace,policy};
 }catch(error){await close();throw error;}
}
module.exports={start,end,receipt,calendar,records,evidence,shares,endpoint,authorizedServer};
