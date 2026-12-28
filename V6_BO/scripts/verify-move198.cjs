'use strict';
// Historical admission check only. Never run a server, call a provider or send signals.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync(require.resolve('../server.js'),'utf8');
const read=require('node:module').createRequire(require.resolve('../server.js'));
const {quoteUseEligibility}=read('./src/core/quote-observation-view');
const {chinaMarketWindowHint}=read('./src/core/market-snapshot-quote-time');
const {aShareCalendarDate:dayOf}=read('./src/core/a-share-calendar');
const root=process.argv[2],s=JSON.parse(fs.readFileSync(path.join(root,'stocks_snapshot.json')));
const day=dayOf(s.at),KLINE_CACHE=process.argv[3],prior='2026-12-18';
const sessions=['2026-12-16','2026-12-17',prior,'2026-12-21'];
assert.equal(day,sessions.at(-1));
const cut=(start,end)=>source.slice(source.indexOf(start),source.indexOf(end,source.indexOf(start)+1));
const context={fs,path,require:read,S:{klines:new Map()},KLINE_CACHE,process:{env:{V6_CLOSE_HISTORY_DIR:process.env.V6_CLOSE_HISTORY_DIR}},
 Buffer,setImmediate,Date:class extends Date{static now(){return s.at;}},latestTradeDate:()=>day,
 prevTradeDay:d=>sessions[sessions.indexOf(d.slice(0,10))-1],isContinuousTrading:t=>chinaMarketWindowHint(+t).continuousTradingWindowHint,
 A:read('./analysis')};
const {groups,rows,eligible,endpoint}=vm.runInNewContext([
 cut('async function* quantHistoryBatches(','\nasync function quantPicksScan('),
 cut('function klineLastDate(rows)','\n'),cut('function capTooSmall(s)','\n'),
 cut('function intradayEndpoint(q,history,now)','function abMoveResult('),
 cut('async function klineRows(code)','\nfunction stockNameOf(code)'),
 '({groups:quantHistoryBatches,rows:klineRows,eligible:abMoveCandidate,endpoint:intradayEndpoint})'].join('\n'),context);
(async()=>{
 const candidates=s.rows.filter(eligible),fresh=candidates.filter(q=>quoteUseEligibility(q,s.at).canNotify);
 const archived=[],blocked={};
 for await(const group of groups(fresh,day,prior,s.at,true,null,new Set(fresh))){
  for(const {s:q,k,priorArchive} of group){
   if(!priorArchive)continue;
   assert(!fs.existsSync(path.join(KLINE_CACHE,q.code+'.json')));
   const v=endpoint(q,k,s.at);
   if(v.reason){blocked[v.reason]=(blocked[v.reason]||0)+1;continue;}
   assert.equal(v.historyThrough,prior);
   assert.equal(v.endPrice,q.price);
   assert.equal(v.expiresAt,q.quoteAt+15000);
   assert.equal(endpoint(q,k,v.expiresAt+1).reason,'unusableQuote');
   archived.push({code:q.code,source:v.source,through:v.historyThrough,at:v.receivedAt,quoteAt:q.quoteAt,start:v.start.close,end:v.endPrice});
  }
 }
 for(const a of archived.slice(0,8)){
  const q=fresh.find(x=>x.code===a.code),audit={quote:q};
  assert.equal((await rows(q.code,4,{cacheOnly:true,scanAudit:audit})).length,0);
  assert.equal(audit.endpoint?.endPrice,a.end);
  assert.equal(audit.endpoint.start.close,a.start);
 }
 assert(archived.length>=8&&!context.S.klines.size);
 console.log(JSON.stringify({live:false,replayAt:s.at,snapshot:s.snapshotVersion,received:s.rows.length,
  candidates:candidates.length,fresh:fresh.length,additionalBaselines:archived.length,blocked,samples:archived.slice(0,8)}));
})().catch(e=>{console.error(e);process.exitCode=1;});
