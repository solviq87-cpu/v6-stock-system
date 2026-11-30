'use strict';
const fs=require('node:fs'),path=require('node:path'),{createRequire}=require('node:module');
const root='/workspace/scratch/fe6b8063ab0c/fayo-push/V6_BO',file=path.join(root,'server.js');
const source=fs.readFileSync(file,'utf8'),requireServer=createRequire(file);
function original(name,async=false){const start=source.indexOf((async?'async ':'')+'function '+name+'('),end=source.indexOf('\n}',start);if(start<0||end<start)throw Error(name);return source.slice(start,end+2);}
const index={version:1,day:'2026-11-30',entries:{}};
// This is the real pre-cutover state: a valid original daily index is readable,
// but the new archive is not yet in the durable document. No corrupt-history
// flag is set merely because the capture writer has not persisted a cutover.
const deps={require:requireServer,todayStr:()=> '20261130',pushGovDay:value=>String(value).replaceAll('-',''),pushGovIsoDay:()=> '2026-11-30',
  verifyPushGovStorage:()=>true,_pushGovPersistence:{assistantHistoryBlocked:'',document:{assistantMessages:index}},
  PUSH_GOV:{assistantMessages:index},assistantDispatchIndexRecord:state=>requireServer('./src/server/assistant-dispatch-index').normalizeIndex(state),
  userConfigStore:{verify:()=>1},investmentAssistantPreferences:()=>({enabled:true}),
  investmentAssistantSnapshot:()=>({input:{session:{day:'2026-11-30',calendarKnown:true}}}),PUSH_LOG:[],
  investmentAssistantPolicy:{status:()=>({available:true,sourceKind:'repository-rule-catalog',readiness:{schemaVersion:1,
    scope:'scheduled-report-policy-prerequisites',ready:false,blockerCodes:['FINAL_MESSAGE_REVIEWS_MISSING']}})},
  investmentAssistantRuntime:()=>({preview:async()=>({authorityReady:true,reports:[]}),status:()=>({})}),
  configError:(_code,_status,message)=>Error(message),S:{config:{investmentAssistant:{enabled:true}}},DEFAULT_INVESTMENT_ASSISTANT:{},
  buildAssistantCenter:()=>({}),privReady:()=>true};
const code=['readAssistantDispatchLog','storedAssistantDeliveryHistory','assistantDeliveryArchiveStatus'].map(name=>original(name)).join('\n')+
  '\n'+original('investmentAssistantView',true)+'\nreturn investmentAssistantView;';
new Function(...Object.keys(deps),code)(...Object.values(deps))().then(result=>{
  const proof={historyStatus:result.historyStatus,historyCoverage:result.historyCoverage,
    readinessBlockers:result.deliveryReadiness.blockerCodes,
    historyUnavailableVisible:result.deliveryReadiness.blockerCodes.includes('DELIVERY_HISTORY_UNAVAILABLE')};
  process.stdout.write(JSON.stringify(proof,null,2)+'\n');
}).catch(error=>{process.stderr.write(error.stack+'\n');process.exitCode=1;});
