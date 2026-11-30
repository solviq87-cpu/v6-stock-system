'use strict';

const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),{createRequire}=require('node:module');
const {configError}=require('../src/server/user-config-store');
const {normalizeIndex}=require('../src/server/assistant-dispatch-index');
const {beginAssistantDeliveryHistory:begin,appendAssistantDeliveryHistory:append}=require('../src/server/assistant-delivery-history');
const serverFile=path.resolve(__dirname,'../server.js'),source=fs.readFileSync(serverFile,'utf8');
const serverRequire=createRequire(serverFile),DAY='2026-11-30',NOW=Date.parse(DAY+'T10:00:00+08:00');

// Exercise the real read adapters and view without starting unrelated workers
// or a server. Only the original clock, storage boundary and preview are held.
function original(name,asynchronous=false){
  const start=source.indexOf((asynchronous?'async ':'')+'function '+name+'('),end=source.indexOf('\n}',start);
  assert.ok(start>=0&&end>start,'original '+name+' exists');
  return source.slice(start,end+2);
}
const adapterSource=['readAssistantDispatchLog','storedAssistantDeliveryHistory','assistantDeliveryArchiveStatus']
  .map(name=>original(name)).join('\n')+'\n'+original('investmentAssistantView',true)+
  '\nreturn {view:investmentAssistantView,readDispatch:readAssistantDispatchLog};';

function fixture({archive=true}={}){
  const index={version:1,day:DAY,entries:{}},started=begin({index,at:NOW-1000});
  assert.equal(started.ok,true);
  const f={index,history:started.history,revision:1,
    document:{assistantMessages:index,...(archive?{assistantHistory:started.history}:{})},
    preview:async()=>({authorityReady:true,reports:[]})};
  const persistence={assistantHistoryBlocked:'',get document(){return f.document;}};
  const runtime={preview:()=>f.preview(),status:()=>({})};
  const deps={require:serverRequire,Date:{now:()=>NOW},todayStr:()=>DAY.replaceAll('-',''),
    pushGovDay:value=>String(value??'').replaceAll('-',''),pushGovIsoDay:()=>DAY,
    verifyPushGovStorage:()=>true,_pushGovPersistence:persistence,PUSH_GOV:{assistantMessages:index},
    assistantDispatchIndexRecord:normalizeIndex,loadPushGov:()=>assert.fail('a history GET must not create its archive'),
    userConfigStore:{verify:()=>f.revision},configError,
    investmentAssistantPreferences:()=>({enabled:true}),
    investmentAssistantSnapshot:()=>({input:{session:{day:DAY,calendarKnown:true}}}),PUSH_LOG:[],
    investmentAssistantPolicy:{status:()=>({available:true,sourceKind:'repository-rule-catalog',
      readiness:{schemaVersion:1,scope:'scheduled-report-policy-prerequisites',ready:false,
        blockerCodes:['FINAL_MESSAGE_REVIEWS_MISSING']}})},
    investmentAssistantRuntime:()=>runtime,S:{config:{investmentAssistant:{enabled:true}}},
    DEFAULT_INVESTMENT_ASSISTANT:{},buildAssistantCenter:()=>({}),privReady:()=>true};
  Object.assign(f,new Function(...Object.keys(deps),adapterSource)(...Object.values(deps)));
  return f;
}

test('a readable daily index without a durable capture archive remains visibly unavailable',async()=>{
  const f=fixture({archive:false}),before=JSON.stringify(f.document);
  assert.deepEqual(f.readDispatch({day:DAY}),[],'the original daily index is independently readable');
  const result=await f.view();
  assert.equal(result.historyStatus,'unavailable');
  assert.deepEqual(result.historyCoverage,{status:'unavailable',wholeHistoryComplete:false});
  assert.ok(result.deliveryReadiness.blockerCodes.includes('DELIVERY_HISTORY_UNAVAILABLE'));
  assert.ok(result.deliveryReadiness.blockerCodes.includes('FINAL_MESSAGE_REVIEWS_MISSING'));
  assert.equal(result.deliveryReadiness.state,'blocked');
  assert.equal(result.deliveryReadiness.receiverConfirmed,false);
  assert.equal(JSON.stringify(f.document),before,'reading does not manufacture a durable cutover');
});

test('history coverage belongs to the same saved snapshot even when a checkpoint advances during preview',async()=>{
  const f=fixture(),next=append(f.history,{previousIndex:f.index,nextIndex:f.index,record:null,at:NOW-500,
    expected:{revision:f.history.revision,digest:f.history.digest}});
  assert.equal(next.ok,true);
  f.preview=async()=>{
    f.document={assistantMessages:f.index,assistantHistory:next.history};
    return {authorityReady:true,reports:[]};
  };
  const result=await f.view();
  assert.equal(result.historyStatus,'available');
  assert.equal(result.historyCoverage.status,'captured-range');
  assert.deepEqual(result.historyCoverage.coverage,f.history.coverage);
  assert.notEqual(result.historyCoverage.coverage.throughAt,next.history.coverage.throughAt);
  assert.equal(result.historyCoverage.wholeHistoryComplete,false);
  assert.equal(result.deliveryReadiness.blockerCodes.includes('DELIVERY_HISTORY_UNAVAILABLE'),false);
});

test('a configuration revision changed while awaiting preview rejects the mixed view with the original 409',async()=>{
  const f=fixture();let release,previewEntered=false;
  const gate=new Promise(resolve=>{release=resolve;});
  f.preview=()=>{previewEntered=true;return gate;};
  const pending=f.view();
  assert.equal(previewEntered,true,'change the revision during the actual asynchronous preview');
  f.revision=2;
  release({authorityReady:true,reports:[]});
  await assert.rejects(pending,{code:'CONFIG_CONFLICT',statusCode:409});
});
