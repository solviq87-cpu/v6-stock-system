'use strict';
// Explicit single public probe. No poller, account or delivery is configured.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'../..');
const {probePublicQuotes,projectProbe}=require(path.join(root,'V6_BO/src/core/public-quote-probe'));
const {reviewRecommendationEvidence}=require(path.join(root,'V6_BO/src/core/recommendation-evidence-review'));
const {createQuoteCrossCheck}=require(path.join(root,'V6_BO/src/core/quote-cross-check'));
async function project(report,receipts) {
 const now=report.generatedAt,projection=projectProbe(report,now);
 const quote=projection.sources[0]?.quote;
 const stock=quote?{code:'600000',price:quote.price,quoteAt:quote.timestamp,receivedAt:report.generatedAt,
  quoteSource:'tencent',quoteMode:'public-live-unverified',canNotify:true,volume:quote.volume}:null;
 const review=stock?reviewRecommendationEvidence(stock,{purpose:'intraday-recommendation',now}):null;
 let requests=0;
 const session=await createQuoteCrossCheck({clock:()=>now,isOpenDay:()=>{throw Error('Outside-session calendar call');},
  fetchImpl:async()=>{requests++;throw Error('No closed-session request');}})('600000');
 if(session.status!=='session-closed')throw Error('Replay must use the observed closed-session sample');
 if(requests||review?.canRecommend)throw Error('Closed-session sample unexpectedly admitted');
 return {checkedAt:new Date(now).toISOString(),kind:'public-probe-and-original-consumer-replay',
  receipts,probe:report,projection,instantReview:review,sessionCheck:session,sessionNetworkRequests:requests,
  reviewUseDeclaration:'A controlled row declares canNotify solely to exercise the original stale-quote rejection. No real data entitlement or delivery permission is inferred.',
  accountDataUsed:false,formalMessages:0,production:false};
}
(async()=>{
 if(process.argv[2]==='--replay'){
  const saved=JSON.parse(fs.readFileSync(process.argv[3],'utf8'));
  console.log(JSON.stringify(await project(saved.probe,saved.receipts),null,2));
  return;
 }
 if(process.argv[2]!=='--live-single')throw Error('Use --replay <local-receipt> or --live-single; public network access is explicit');
 const receipts=[];
 const fetchImpl=async(url,options)=>{
  const startedAt=Date.now(),response=await fetch(url,options),reader=response.clone().body?.getReader(),chunks=[];
  let bytes=0,complete=false;
  if(reader)try{
   while(bytes<=8192){
    const part=await reader.read();if(part.done){complete=true;break;}
    bytes+=part.value.byteLength;chunks.push(Buffer.from(part.value));
   }
  }finally{await reader.cancel().catch(()=>{});}
  const raw=Buffer.concat(chunks);
  receipts.push({url,status:response.status,startedAt,receivedAt:Date.now(),capturedBytes:raw.length,
   completeBodyWithinLimit:complete,sha256:crypto.createHash('sha256').update(raw).digest('hex')});
  return response;
 };
 const report=await probePublicQuotes({code:'600000',providers:['tencent'],timeoutMs:8000,fetchImpl});
 console.log(JSON.stringify(await project(report,receipts),null,2));
})().catch(error=>{console.error(error.message);process.exitCode=1;});
