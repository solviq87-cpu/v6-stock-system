'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(process.env.V6_TEST_PRODUCER_CLAIM_BASELINE||require.resolve('../server.js'),'utf8');
const now=Date.parse('2026-11-13T10:00:00+08:00'),prior=now-3*3600000;
function fn(name){let a=source.indexOf('function '+name+'(');if(source.slice(a-6,a)==='async ')a-=6;const b=source.indexOf('\n}\n',a)+2;assert.ok(a>0&&b>a,name);return source.slice(a,b);}
function fixture({kind='pre',result=true,receipt=null,cap=true,rows=1,hour=10,governor=true}={}){
 const deliveries=[],releases=[];let clock=now;
 class Clock extends Date{constructor(...args){super(...(args.length?args:[clock]));}static now(){return clock;}getHours(){return hour;}getMinutes(){return 0;}}
 const items=Array.from({length:rows},(_,i)=>({code:String(i+1).padStart(6,'0'),name:'隔离样本',quoteAt:now,price:10,pct:3,prob:80,ztP:20,ztBase:10,sector:'板块',reason:'原条件',secZT:3,leaderName:'龙头',leaderLb:2,startSignal:true,launchReady:true,ctx:{flowKind:'趋势中加仓'},source:'em',mainPct:2,mainInflow:1e7}));
 for(const row of items)row.fundsProof={code:row.code,source:'eastmoney',mode:'vendor-order-size-estimate',unit:'CNY',analysisEligible:true,
  analysisValue:row.mainInflow,quoteAt:now,receivedAt:now,tradeDate:'2026-11-13'};
 const c=vm.createContext({require:require('node:module').createRequire(require.resolve('../server.js')),Date:Clock,Map,Set,console:{log(){},error(){}},S:{prePushed:new Map(items.map(x=>[x.code,prior])),bzPushed:new Map(items.map(x=>[x.code,prior])),bigMoneyPushed:new Map(items.map(x=>[x.code,prior])),bzLastPush:prior},
  _prePublished:{},_bmPublished:{},boardQuotePublicationCurrent:()=>true,bigMoneyBatchCurrent:()=>true,
  scanPreBreakout:async()=>items,scanBigMoney:async()=>items,isTradingTime:()=>true,inQuietHours:()=>false,
  govTake:()=>({ok:governor,undo:{code:'000001',type:kind}}),govFilter:(type,list)=>{Object.defineProperty(list,'$undo',{value:list.map(row=>({code:row.code,type})),configurable:true});return list;},govUndoOf:(...batches)=>batches.flatMap(batch=>batch.$undo||[]),govReleaseAll:list=>releases.push('gov:'+list.map(row=>row.code).join(',')),
  modDayTake:()=>cap,modDayKeepOrDrop:(_type,list)=>list,modDayRelease:()=>releases.push('module'),
  annotateSignalConditions(){},logSignal:()=>null,learningSignalExtra:()=>({}),fuseLine:()=>'',govFoot:()=>'',typeHist:()=>'',pushLog(){},sseSend(){},
  recommendationSendOptions:(_rows,opts)=>opts,pushIntensityOf:()=>1,bmEmpBuckets:()=>({}),bmBucket:()=>'',missingOf:()=>-1,bmHotFactors:()=>0,
  BM_HOT_FACTOR_MIN:2,BM_PUSH_END_MIN:870,BIGMONEY_GAP_HOT:300000,BIGMONEY_GAP_NORMAL:900000,BIGMONEY_CARD_PER_ROUND:2,
  bigMoneyLastPush:{hot:prior,normal:prior},FLOW_WIN:'当日累计',probDef:()=>'',probTag:()=>'',pickLogic:()=>'',bmHist:()=>'',_govCfg:()=>1,
  pushAll:(...args)=>{deliveries.push(args);if(receipt)args[2].onReceipt?.(receipt);return result;}});
 vm.runInContext(fn('sendResultUnknown')+'\n'+fn('fundsObservationDay')+'\n'+fn('scanPrePush')+'\n'+fn('scanBigMoneyPush'),c);
 const bz=fn('computeBuZhang'),start=bz.indexOf('  try {\n    if (isTradingTime()');assert.ok(start>0,'actual original delivery block');
 vm.runInContext('async function runBuZhangDelivery(out){\n'+bz.slice(start),c);
 return {c,items,deliveries,releases,setNow:t=>{clock=t;},run:()=>kind==='pre'?c.scanPrePush():kind==='buzhang'?c.runBuZhangDelivery(items):c.scanBigMoneyPush(),map:()=>kind==='pre'?c.S.prePushed:kind==='buzhang'?c.S.bzPushed:c.S.bigMoneyPushed};
}
for(const kind of ['pre','buzhang','bigmoney']){
 test('actual '+kind+' restores only its own confirmed non-send markers and keeps newer claims',async()=>{
  for(const mode of ['sync','async','inline']){
   const f=fixture({kind,result:mode!=='sync',receipt:mode==='inline'?{ok:false,notSent:true,msg:'blocked before transport'}:null});await f.run();assert.equal(f.deliveries.length,1);
   if(mode==='async'){assert.equal(typeof f.deliveries[0][2].onReceipt,'function');f.deliveries[0][2].onReceipt({ok:false,notSent:true,msg:'blocked before transport'});f.deliveries[0][2].onReceipt({ok:false,notSent:true,msg:'blocked before transport'});}
   assert.equal(f.map().get('000001'),prior,mode);
   if(kind==='buzhang')assert.equal(f.c.S.bzLastPush,prior,mode);
   if(kind==='bigmoney')assert.equal(f.c.bigMoneyLastPush.normal,prior,mode);
   assert.deepEqual(f.releases,[],'central sender owns reservation release; producer must not decrement twice');
  }
  const newer=fixture({kind});await newer.run();newer.map().set('000001',now+1);
  if(kind==='buzhang')newer.c.S.bzLastPush=now+1;if(kind==='bigmoney')newer.c.bigMoneyLastPush.normal=now+1;
  newer.deliveries[0][2].onReceipt({notSent:true});assert.equal(newer.map().get('000001'),now+1);
  if(kind==='buzhang')assert.equal(newer.c.S.bzLastPush,now+1);if(kind==='bigmoney')assert.equal(newer.c.bigMoneyLastPush.normal,now+1);
 });
 test('actual '+kind+' preserves rejected, unknown, accepted, contradictory and incomplete delivery claims',async()=>{
  for(const receipt of [{ok:false,msg:'code=9499'},{ok:false,status:'rejected',notSent:true,deliveryAudit:{attemptCount:1,events:[{gatewayStatus:'rejected'}]}},{ok:true,msg:'ok'},{ok:false,msg:'送达结果未知：timeout'},{status:'unknown',notSent:true},{ok:true,status:'rejected'},
   {status:'rejected',deliveryAudit:{truncated:true,events:[]}},{ok:false,msg:'code=9499',deliveryAudit:{events:[{gatewayStatus:'accepted'}]}},
   {ok:false,msg:'code=9499',deliveryAudit:{events:[{gatewayStatus:'unknown'}]}},{}]){
   const f=fixture({kind});await f.run();assert.equal(typeof f.deliveries[0][2].onReceipt,'function');f.deliveries[0][2].onReceipt(receipt);
   assert.equal(f.map().get('000001'),now,JSON.stringify(receipt));assert.deepEqual(f.releases,[]);
  }
 });
}
test('actual big-money shared interval survives one accepted or unresolved card and releases only an entirely unsent batch',async()=>{
 for(const other of ['accepted','unknown','rejected','local']){
  const f=fixture({kind:'bigmoney',rows:2});await f.run();assert.equal(f.deliveries.length,2);
  f.deliveries[0][2].onReceipt({ok:false,notSent:true,msg:'blocked before transport'});
  assert.equal(f.c.bigMoneyLastPush.normal,now,'second unresolved card retains interval');
  f.deliveries[1][2].onReceipt(other==='accepted'?{ok:true,msg:'ok'}:other==='unknown'?{ok:false,msg:'timeout'}:other==='rejected'?{ok:false,msg:'code=9499'}:{ok:false,notSent:true,msg:'blocked before transport'});
  assert.equal(f.c.bigMoneyLastPush.normal,other==='local'?prior:now);
 }
});
test('actual pre-selection big-money module cap does not leave a never-sent stock marked delivered',async()=>{
 const f=fixture({kind:'bigmoney',cap:false});await f.run();assert.equal(f.deliveries.length,0);assert.equal(f.map().get('000001'),prior);
 assert.deepEqual(f.releases,['gov:000001']);
});

test('actual per-card big-money undo cannot release a different already queued stock',async()=>{
 const f=fixture({kind:'bigmoney',rows:2});await f.run();assert.equal(f.deliveries.length,2);
 for(let i=0;i<2;i++)assert.deepEqual(Array.from(f.deliveries[i][2].undo,row=>row.code),[f.items[i].code]);
});
test('actual big-money cutoff returns only its unsent per-stock reservations',async()=>{
 const f=fixture({kind:'bigmoney',rows:2,hour:15});await f.run();assert.equal(f.deliveries.length,0);
 assert.deepEqual(f.releases,['gov:000001','gov:000002']);assert.equal(f.c.bigMoneyLastPush.normal,prior);
});
test('actual big-money delivery rejects receipt-only or expired evidence before reserving',async()=>{
 const f=fixture({kind:'bigmoney',rows:2});
 f.items[0].fundsProof={...f.items[0].fundsProof,analysisEligible:false,quoteAt:null};
 f.items[1].fundsProof={...f.items[1].fundsProof,quoteAt:now-15001};
 await f.run();assert.equal(f.deliveries.length,0);assert.deepEqual(f.releases,[]);
 assert.equal(f.c.bigMoneyLastPush.normal,prior);
});
test('actual empty qualified BuZhang batch returns its one unused module reservation',async()=>{
 const f=fixture({kind:'buzhang',governor:false});await f.run();assert.equal(f.deliveries.length,0);assert.deepEqual(f.releases,['module']);
});
test('big-money reservations and private queue preserve the original funds/quote pair',async()=>{
 const a=fixture({kind:'bigmoney'});a.items[0].quoteAt-=1;
 await a.run();assert.equal(a.deliveries.length,0);assert.equal(a.releases.length,0);
 const h=fixture({kind:'bigmoney'}),c=h.c;
 Object.assign(c,{reviewSnapshotFields:r=>({quoteAt:r.quoteAt}),reviewRecommendation:()=>({canRecommend:true}),
  recommendationNewsReview:()=>({canRecommend:true})});
 vm.runInContext(fn('freezeNewsRecommendationRows')+'\n'+fn('freezeRecommendationRows')+'\n'+fn('prepareRecommendationDelivery'),c);
 const rows=c.freezeRecommendationRows(h.items);
 const opt={modDay:'bigmoney',recommendationRows:rows};
 assert.ok(Object.isFrozen(rows[0].fundsProof));h.items[0].fundsProof.quoteAt=now+1000;
 assert.equal(c.prepareRecommendationDelivery('local',opt,now+15000).canRecommend,true);
 for(const [check,t] of [[opt,now+15001],[{...opt,recommendationRows:[{...rows[0],quoteAt:now+1}]},now+1],
  [{...opt,recommendationRows:[{...rows[0],fundsProof:null}]},now]]){
  const r=c.prepareRecommendationDelivery('local',check,t);
  assert.equal(r.canRecommend,false);assert.equal(r.ok,false);assert.equal(r.text,'');
  assert.equal(r.kind,'expired-or-mismatched-order-size-evidence');
 }
});
