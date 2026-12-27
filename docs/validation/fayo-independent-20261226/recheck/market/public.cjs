'use strict';
/** Bounded free public routes. Manual one-off probes only. Preserve the original shared governor. */
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const root=path.resolve(process.argv[2],'V6_BO'), folder=path.resolve(process.argv[3]), action=process.argv[4];
assert(['context','board','breadth'].includes(action));
const out=folder+'/public-'+action+'.json';
assert(!fs.existsSync(out),'One stored run per endpoint. Do not retry a restricted response.');
process.env.V6_MARKET_REQUEST_STATE_DIR=path.resolve(folder,'public-state');
const {marketRequests}=require(root+'/src/core/market-request-governor');
const context=require(root+'/src/core/public-market-context');
const boards=require(root+'/src/core/eastmoney-current-board-members');
const breadth=require(root+'/src/core/eastmoney-market-snapshot');
const redact=x=>String(x).replace(/https?:\/\/[^\s]+/g,'[original endpoint]').slice(0,145);
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const s={action,at:Date.now(),moduleChecksums:{}};
for(const n of ['public-market-context','research-curl-bytes','market-request-governor','eastmoney-current-board-members','eastmoney-market-snapshot'])s.moduleChecksums[n]=sha(fs.readFileSync(root+'/src/core/'+n+'.js'));
function digestRows(x){return {status:x?.status??null,fetched:x?.fetchedCount??null,invalid:x?.invalidCount??null,total:x?.totalCount??null,
 selected:x?.records?.length??0,last:x?.lastTradeDate??null,tradeDate:x?.tradeDate??null,dateMatched:x?.dateMatched??null,
 firstObservedAt:x?.firstObservedAt??null,unit:x?.unit??null,fundsMethod:x?.fundsMethod??null,
 first:x?.records?.[0]?.tradeDate??null,partial:x?.partial??null};}
async function collect(){
 if(action==='context'){
  s.options={date:'2026-12-25',symbol:'000001',historyDays:10};
  return await context.fetchPublicContext(s.options,{retainRawEvidence:true});
 }
 if(action==='board'){
  s.options={maxBoards:1,historyDays:5};
  return await boards.fetchEastmoneyCurrentBoards(s.options);
 }
 s.options={};
 return await breadth.createDefaultBreadthReader()();
}
(async()=>{
 try{
  const result=await collect();
  fs.writeFileSync(out,JSON.stringify(result),{mode:0o600,flag:'wx'});
  s.rawResultHash=sha(fs.readFileSync(out));s.responseTime=result.retrievedAt||null;
  s.errors=(result.errors||[]).map(x=>({request:x.source||x.name||x.code||x.kind||null,error:redact(x.message||x.error),status:x.status||null,resumeAt:x.resumeAt||null}));
  s.raw=(result.rawEvidence||[]).map(x=>{
   const b=Buffer.from(x.data||x.rawBase64,'base64');
   assert.equal(sha(b),x.sha256||x.rawHash);
   const hint={bytes:b.length,sha256:sha(b),request:x.kind||x.name||null,observedAt:x.firstObservedAt||x.observedAt||null};
   try{
    const j=JSON.parse(b);hint.rc=j.rc??null;hint.qdate=j.data?.qdate??null;
    hint.rows=j.data?.pool?.length??j.data?.klines?.length??j.data?.diff?.length??null;
   }catch{hint.decode='not JSON';}
   return hint;
  });
  if(action==='context'){
   const {limitPools:p}=result;
   s.scopes={market:digestRows(result.marketFlow),stock:digestRows(result.stockFlow),sealed:digestRows(p.sealed),broken:digestRows(p.broken)};
   s.pools={complete:p.complete,tradeDate:p.tradeDate,sealRate:p.sealRate,overlap:p.overlapDetected};
  }else if(action==='board'){
   s.catalogue={count:result.catalogue?.length??null,status:result.status,requestedDate:result.requestedDate,tradeDate:result.tradeDate,
      selectionRequired:result.selectionRequired,boards:result.boards?.length,daily:result.dailyHistoryEligible,requests:result.requestCount};
  }else s.snapshot=result.snapshotMetadata;
 }catch(e){
  s.failed=redact(e.message);s.httpStatus=e.status||null;
  if(e.cause)s.cause=redact(e.cause?.code||e.cause?.message||'unknown');
  if(!fs.existsSync(out))fs.writeFileSync(out,JSON.stringify({failed:s.failed}),{mode:0o600,flag:'wx'});
 }
 s.end=Date.now();
 console.log(JSON.stringify(s,null,2));
})();
