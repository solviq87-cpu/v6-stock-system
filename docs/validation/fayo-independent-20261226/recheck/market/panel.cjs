'use strict';
/** Replay the actual date rows through the existing retrospective and PIT gates. */
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const root=path.resolve(process.argv[2],'V6_BO'), local=process.argv[3];
const universe=require(root+'/src/core/historical-universe.js');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const checksum={};
for(const dep of ['historical-universe','a-share-price-limit','a-share-calendar','kline-source-continuity'])checksum[dep]=sha(fs.readFileSync(root+'/src/core/'+dep+'.js'));
const raw=fs.readFileSync(path.resolve(local,'panel.ndjson'),'utf8'), grouped=new Map(), periods=[], sessions=[], rejected={},omitted={};
let seen=0,known=0,listed=0;
for(const line of raw.trim().split('\n')){
 const {day,source,knownAt,observations}=JSON.parse(line);
 sessions.push(day);
 const identities=[],stocks=[];
 for(const [code,masterName,listedOn,delistedOn,suspended,isST] of observations){
  const row={code,securityId:'CN:SZSE:'+code,exchange:'SZSE'};
  stocks.push({...row,tradeDate:day});
  identities.push({...row,masterName,listedOn,delistedOn});
  const eligible=!suspended&&!isST&&!/^([NC])/.test(masterName)&&!masterName.includes('退');
  if(!grouped.has(code))grouped.set(code,[]);
  const list=grouped.get(code),last=list.at(-1);
  if(last && last.knownAt===knownAt && last.eligible===eligible && last.source===source){
   last.through=day;
  }else{
   const data={symbol:code,from:day,through:day,source,knownAt,eligible};
   list.push(data);
   periods.push(data);
  }
  seen++;
 }
 const report=universe.describeHistoricalIdentities({identities,stocks,source,date:day,historicalOnly:true},Date.parse(knownAt));
 assert.equal(report.date,day);
 listed+=report.rows.length;
 const ok=new Set(report.rows.map(x=>x.code));
 for(const {code} of identities)if(!ok.has(code))omitted[code]=(omitted[code]||0)+1;
 for(const {code} of identities)for(const at of ['open','close']){
  const check=universe.universeObservation(grouped.get(code),code,day,{at});
  if(check.eligible||check.verified)known++;
  const reason=at+':'+check.reason;
  rejected[reason]=(rejected[reason]||0)+1;
 }
}
assert.equal(known,0);
assert.equal(rejected['open:NO_POINT_IN_TIME_MEMBERSHIP'],seen);
assert.equal(rejected['close:NO_POINT_IN_TIME_MEMBERSHIP'],seen);
const check=universe.auditHistoricalRosterCompleteness(periods,sessions);
assert.equal(check.missingDates.length,0);
assert.equal(check.lateKnownRows,seen);
assert.equal(check.canTrade,false);
assert.equal(check.fullHistoricalUniverseVerified,false);
const missingSecurityMaster=check.dates.reduce((n,r)=>n+r.masterMissing,0);
assert.equal(missingSecurityMaster,seen);
const out={checksum,rawSha256:sha(raw),sessions:sessions.length,seen,retrospectiveLabels:listed,omitted,
 periods:periods.length,rejected,known,nativeRoster:{status:check.status,lateKnownRows:check.lateKnownRows,
 missingDates:check.missingDates,missingSecurityMaster,entriesLackingMaster:check.unexplainedEntryCount,
 exitsLackingMaster:check.unexplainedExitCount,canTrade:check.canTrade,fullHistoricalUniverseVerified:check.fullHistoricalUniverseVerified},
 remark:'Venue dates and lifecycle matched separately. No securityMaster was fabricated to stand in for missing PIT fee/action records. These inputs were read after their observation windows.'};
console.log(JSON.stringify(out,null,2));
