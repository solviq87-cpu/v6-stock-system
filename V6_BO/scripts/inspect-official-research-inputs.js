#!/usr/bin/env node
'use strict';
const path=require('node:path');
const {readOfficialObservations,securityObservationAt,bseTradingDisclosures}=require('../src/core/official-security-observations');
function inspect(directory){
 const input=readOfficialObservations({directory,asOf:Date.now()});
 const calendar=require('../src/core/research-calendar-source').readResearchCalendar({symbol:'920092',calendarFile:path.join(directory,'BSE-calendar.json'),asOf:input.asOf});
 if(calendar.status!=='available'||Date.parse(calendar.metadata.knowledgeAvailableAt)!==Date.parse(input.calendar.firstObservedAt))throw Error('北交所研究日历输入不一致');
 const disclosures=bseTradingDisclosures({directory,asOf:input.asOf});
 const securityChecks=[['SZSE','000001'],['SZSE','000003'],['BSE','920092'],['SSE','600000']].map(([exchange,symbol])=>
  securityObservationAt(input,{exchange,symbol,studyDate:'2026-12-11'}));
 return {mode:'held-official-evidence-research-consumption',datasetHash:input.datasetHash,asOf:input.asOf,
  counts:input.bundle.counts,shanghai:input.shanghai?{knownAt:input.shanghai.knownAt,counts:input.shanghai.counts,datasetHash:input.shanghai.datasetHash}:null,securityChecks,calendar:{status:calendar.status,exchange:calendar.metadata.exchange,
   sessions:calendar.tradeDates.length,knowledgeAvailableAt:calendar.metadata.knowledgeAvailableAt,
   sourcePrintedYear:input.calendar.sourcePrintedYear,yearBinding:input.calendar.yearBinding},
  disclosures,completeHistoricalUniverse:false,researchOnly:true,canTrade:false,canNotify:false};
}
if(require.main===module){
 try{
  if(process.argv.length!==3||!path.isAbsolute(process.argv[2]))throw Error('需要官方研究档案的本地绝对目录');
  console.log(JSON.stringify(inspect(process.argv[2]),null,2));
 }catch(error){console.error(error.message);process.exitCode=1;}
}
module.exports={inspect};
