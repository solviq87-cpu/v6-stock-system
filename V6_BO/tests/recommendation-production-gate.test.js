'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),{createRequire}=require('node:module');
const serverPath=require.resolve('../server.js'),source=fs.readFileSync(process.env.V6_TEST_RECOMMENDATION_BASELINE_PATH||serverPath,'utf8'),realRequire=createRequire(serverPath);
const now=Date.parse('2026-11-13T10:00:00+08:00');
const live=overrides=>({code:'000001',name:'正常股票',price:10,pct:5,prob:80,quoteAt:now-1000,receivedAt:now,
 quoteSource:'vendor-original',mode:'public-live-unverified',canNotify:true,volume:1e6,amount:2e8,mainInflow:1e7,mainPct:2,speed:1,...overrides});
// Positive sentinel cases need price, native speed and a separately timed
// order-size observation, not a bare scalar attached to a generic quote.
const observed=(overrides={})=>live({quoteSource:'eastmoney',priceBasis:'unadjusted',speedStatus:'reported',
 amountMethod:'reported',amountUnit:'CNY',volumeUnit:'shares',fundsSource:'eastmoney',fundsUnit:'CNY',
 fundsMethod:'vendor-order-size-estimate',fundsSourceTimestamp:overrides.quoteAt??now-1000,
 fundsRetrievedAt:overrides.receivedAt??now,...overrides});
function fn(name){let start=source.indexOf('function '+name+'(');if(source.slice(start-6,start)==='async ')start-=6;const end=source.indexOf('\n}\n',start)+2;assert.ok(start>=0&&end>start,'missing actual '+name);return source.slice(start,end);}
function context({quota=10,reserve=.2,cooldown=90,maxPerCode=3}={}){
 let clock=now,saves=0,resets=0;
 class Clock extends Date{constructor(...args){super(...(args.length?args:[clock]));}static now(){return clock;}}
 const c=vm.createContext({Date:Clock,require:realRequire,console:{log(){},error(){}},path,fs,KLINE_CACHE:'/nonexistent-v6-review-fixture',
  S:{stocks:[],klines:new Map()},PUSH_GOV:{total:0,codes:new Map(),lowProb:0,negEv:0,dropped:0,noScore:0},PUSH_GOV_RESERVE:reserve,
  _govCfg:key=>({pushCooldownMin:cooldown,pushMaxPerCode:maxPerCode})[key],pushMinProb:()=>55,pushMinProbEff:()=>55,pushMinProbPre:()=>45,
  fusedProb:(_code,_name,_rows,_type,prob)=>({model:prob,prob,emp:null,delta:0,valueKind:'model-estimate',target:'ztToday'}),krowsOf:()=>[],
  ztFollowOf:()=>null,evGateOf:()=>({blocked:false}),pushQuota:()=>quota,NO_SCORE_TYPES:new Set(['zt']),missingOf:()=>-1,
  govResetIfNewDay(){resets++;},savePushGov(){saves++;},ppTxt:value=>String(value),
  _ztRushPushed:new Set(),_surgePushed:new Set(),_rushCool:new Map(),_rushMomentumCache:new Map(),pushIntensityOf:()=>1,capTooSmall:()=>false,
  A:{limitPctOf:()=>10,isLimitUp:()=>false,hasMomentumConditions:()=>true},sentinelLog:[],outbound:[],
  sentLogPush:(type,record)=>c.sentinelLog.push({type,...record}),pushAll:(...args)=>c.outbound.push(args)});
 require('./helpers/news-known-empty-fixture').install(c);
 for(const name of ['reviewRecommendation','reviewedRows','reviewSnapshotFields','freezeRecommendationRows','recommendationSendOptions','prepareRecommendationDelivery','sendResultUnknown','govTake','govFilter','ztRushScan','surgeScan'])vm.runInContext(fn(name),c,{filename:'actual-server-'+name+'.js'});
 return {c,saves:()=>saves,resets:()=>resets,setNow:value=>{clock=value;}};
}
const identityState=c=>({total:c.PUSH_GOV.total,codes:[...c.PUSH_GOV.codes].map(([code,row])=>({code,n:row.n,ts:row.ts,types:[...row.types]}))});

test('actual govTake cannot borrow a current same-code stock for a missing, old or unattributed candidate',()=>{
 for(const candidate of [undefined,live({quoteAt:now-60000}),live({quoteAt:undefined,timestamp:now}),live({quoteSource:undefined}),live({receivedAt:undefined}),live({code:'000002'})]){
  const {c,saves,resets}=context();c.S.stocks=[live()];const before=identityState(c);
  const result=c.govTake('000001','similar',false,99,candidate);assert.equal(result.ok,false);assert.match(result.why,/证据审查/);
  assert.deepEqual(identityState(c),before);assert.equal(saves(),0);assert.equal(resets(),0);
 }
});
test('actual govTake rejects source denial, ST, halt and explicit zero activity before quota or cooldown writes',()=>{
 for(const overrides of [{canNotify:false},{canTrade:false},{name:'*ST测试'},{riskWarning:true},{halt:true},{suspended:true},{tradable:false},
  {volume:0},{amount:0},{volume:undefined,amount:undefined},{mode:'simulated'},{quoteAt:now+1,receivedAt:now+1},{receivedAt:now-2000}]){
  const {c,saves}=context(),before=identityState(c),result=c.govTake('000001','similar',true,99,live(overrides));
  assert.equal(result.ok,false,JSON.stringify(overrides));assert.deepEqual(identityState(c),before);assert.equal(saves(),0);
 }
});
test('actual govTake preserves the existing model floor and force-push distinction after evidence passes',()=>{
 const {c,saves}=context();
 const low=c.govTake('000001','similar',false,54,live({prob:54}));assert.equal(low.ok,false);assert.match(low.why,/低于门槛/);assert.equal(c.PUSH_GOV.lowProb,1);assert.equal(c.PUSH_GOV.total,0);assert.equal(saves(),0);
 const normal=c.govTake('000001','similar',false,55,live({prob:55}));assert.equal(normal.ok,true);assert.equal(normal.fused.prob,55);assert.equal(c.PUSH_GOV.total,1);assert.equal(saves(),1);
 const forced=c.govTake('000002','fastin',false,5,live({code:'000002',prob:5}));assert.equal(forced.ok,true);assert.equal(c.PUSH_GOV.total,2);
 const stillInvalid=c.govTake('000003','fastin',true,99,live({code:'000003',canNotify:false}));assert.equal(stillInvalid.ok,false);assert.equal(c.PUSH_GOV.total,2);
});
test('actual govTake preserves configured ordinary reserves, strong quota, module dedup and cooldown',()=>{
 const {c}=context({quota:2,reserve:.5});
 assert.equal(c.govTake('000001','similar',false,80,live()).ok,true);
 assert.equal(c.govTake('000002','similar',false,80,live({code:'000002'})).ok,false,'ordinary reserve remains in force');
 assert.equal(c.govTake('000002','similar',true,80,live({code:'000002'})).ok,true);
 assert.equal(c.govTake('000003','similar',true,80,live({code:'000003'})).ok,false,'strong quota remains bounded');
 assert.equal(c.PUSH_GOV.total,2);
 const isolated=context().c;
 assert.equal(isolated.govTake('000001','similar',false,80,live()).ok,true);
 const record=identityState(isolated);
 assert.match(isolated.govTake('000001','similar',false,80,live()).why,/同一模块/);
 assert.match(isolated.govTake('000001','sector',false,80,live()).why,/冷却/);
 assert.deepEqual(identityState(isolated),record);
});
test('actual govFilter supplies the precise candidate row and leaves unrelated fresh snapshots unused',()=>{
 const {c}=context();c.S.stocks=[live()];
 const old=live({quoteAt:now-60000,prob:99}),unknown=live({code:'000003',quoteAt:undefined,prob:98}),good=live({code:'000002',prob:70});
 const selected=c.govFilter('similar',[old,unknown,good]);
 assert.equal(selected.length,1);assert.equal(selected[0],good);assert.equal(selected[0]._fz.prob,70);
 assert.equal(c.PUSH_GOV.total,1);assert.equal(c.PUSH_GOV.codes.has('000001'),false);assert.equal(c.PUSH_GOV.codes.has('000003'),false);
 assert.deepEqual(JSON.parse(JSON.stringify(selected.$undo)),[{code:'000002',type:'similar'}]);
});
test('actual sentinel scanners reject old, unknown and simulated quotes without consuming pushed or cooldown state',()=>{
 for(const name of ['ztRushScan','surgeScan'])for(const overrides of [{quoteAt:now-60000},{quoteAt:undefined,timestamp:now},{mode:'simulated'},{canNotify:false},{name:'*ST测试'},{halt:true},{amount:0}]){
  const {c}=context();c.S.stocks=[observed({pct:name==='ztRushScan'?8:5,...overrides})];c[name]();
  assert.equal(c.outbound.length,0,name+' '+JSON.stringify(overrides));assert.equal(c.sentinelLog.length,0);assert.equal(c._ztRushPushed.size,0);assert.equal(c._surgePushed.size,0);assert.equal(c._rushCool.size,0);
 }
});
test('actual sentinel scanners preserve valid source-row sends and existing cooldown',()=>{
 for(const name of ['ztRushScan','surgeScan']){
  const {c}=context();const row=observed({pct:name==='ztRushScan'?8:5});c.S.stocks=[row];c[name]();
  assert.equal(c.outbound.length,1,name);assert.equal(c.sentinelLog.length,1);assert.equal(c._rushCool.get(row.code),now);
  assert.match(c.outbound[0][0],/冲板预警|起涨哨兵/);assert.equal(c.outbound[0][2].private,true);
  c[name]();assert.equal(c.outbound.length,1,name+' must retain its existing no-repeat behavior');
 }
});

test('actual intraday price-volume sentinel eligibility does not require positive news coverage',()=>{
 for(const name of ['ztRushScan','surgeScan']){
  const {c,setNow}=context();c.S.stocks=[observed({pct:name==='ztRushScan'?8:5})];
  Object.defineProperty(c.S.news,'riskSnapshot',{configurable:true,value:{status:'unknown',checkedAt:now-300001}});
  c[name]();assert.equal(c.outbound.length,1,name);
  const [text,,options]=c.outbound[0];
  assert.equal(options.newsCoverageRequired,false,name);
  const current=c.prepareRecommendationDelivery(text,options,now);
  assert.equal(current.ok,true,name);assert.equal(current.canRecommend,true,name);
  assert.equal(current.newsReview.reviews[0].coverageStatus,'unknown',name);
  setNow(now+16000);assert.equal(c.prepareRecommendationDelivery(text,options,now+16000).canRecommend,false,name+' keeps quote expiry');
  setNow(now);c.S.news.badAll=[{id:'unbound-negative',codes:['000001']}];
  assert.equal(c.prepareRecommendationDelivery(text,options,now).ok,false,name+' keeps unbound negative veto');
  c.S.news.badAll=[];c.newsEvidenceCurrent=()=>({unknown:true,latest:new Map()});
  assert.equal(c.prepareRecommendationDelivery(text,options,now).ok,false,name+' keeps archive integrity veto');
 }
});

test('actual similar and abnormal movement producers carry explicit technical coverage policy to final review',async()=>{
 for(const kind of ['similar','abnormal']){
  const states=[];
  const {c}=context(),row=live({sim:80,ref:'原形态',refPct:3,why:'原形态条件',evidenceDay:'2026-11-13',gain:21,threshold:20,status:'top'});
  c.S.stocks=[row];c.S.stocksAt=now;c.S.stocksVersion='a'.repeat(64);c.S.simPushed=new Map();
  Object.defineProperty(c.S.news,'riskSnapshot',{configurable:true,value:{status:'unknown',checkedAt:now-300001}});
  Object.assign(c,{taskSet:(_key,state)=>states.push(state),outN:()=>1,outWhy:()=>'',sseSend(){},modDayTake:()=>true,
   modDayKeepOrDrop:(_name,rows)=>rows,govTrim:rows=>rows,logSignal:()=>null,learningSignalExtra:()=>({}),
   similarStats:()=>({n:0}),probDef:()=> '原概率口径',fuseLine:()=>'',govFoot:()=>'',_similarPublished:null,
   findSimilarStocks:async()=>[row],feishuSecReady:()=>true,isReplica:()=>false,isContinuousTrading:()=>true,aShareCalendarDate:()=> '2026-11-13'});
  if(kind==='similar'){
   vm.runInContext(fn('similarPublicationCurrent')+'\n'+fn('scanSimilarPush'),c);
   await c.scanSimilarPush();
  }else{vm.runInContext(fn('notifyAbnormalMoves'),c);c.notifyAbnormalMoves({items:[row]});}
  assert.equal(c.outbound.length,1,kind+' '+JSON.stringify(states));
  const [text,,options]=c.outbound[0];assert.equal(options.newsCoverageRequired,false,kind);
  const reviewed=c.prepareRecommendationDelivery(text,options,now);
  assert.equal(reviewed.ok,true,kind);assert.equal(reviewed.canRecommend,true,kind);
  assert.equal(reviewed.newsReview.reviews[0].coverageStatus,'unknown',kind);
 }
});

test('technical reservation policy is explicit and cannot skip model, known-risk or required-news gates',()=>{
 for(const type of ['similar','abmove']){
  const {c}=context();Object.defineProperty(c.S.news,'riskSnapshot',{configurable:true,value:{status:'unknown',checkedAt:now-300001}});
  assert.equal(c.govTake('000001',type,false,54,live({prob:54})).ok,false,'model threshold remains');
  assert.equal(c.PUSH_GOV.total,0);
  c.S.news.badAll=[{id:'unbound-negative',codes:['000001']}];
  assert.equal(c.govTake('000001',type,false,80,live()).ok,false,'unbound negative remains');assert.equal(c.PUSH_GOV.total,0);
  c.S.news.badAll=[];c.newsEvidenceCurrent=()=>({unknown:true,latest:new Map()});
  assert.equal(c.govTake('000001',type,false,80,live()).ok,false,'damaged archive remains');assert.equal(c.PUSH_GOV.total,0);
 }
 const {c}=context();Object.defineProperty(c.S.news,'riskSnapshot',{configurable:true,value:{status:'unknown',checkedAt:now-300001}});
 assert.equal(c.govTake('000001','news-driven',true,99,live({newsCoverageRequired:false})).ok,false,'a raw row cannot waive a required strategy dependency');
 assert.equal(c.PUSH_GOV.total,0);
});

test('confirmed synchronous non-send releases only original sentinel markers; acceptance keeps dedup',()=>{
 for(const [name,marker] of [['ztRushScan','_ztRushPushed'],['surgeScan','_surgePushed']]){
  const {c}=context(),row=observed({pct:name==='ztRushScan'?8:5}),old=now-2*3600000;c.S.stocks=[row];c._rushCool.set(row.code,old);
  let attempts=0;c.pushAll=()=>{attempts++;return false;};c[name]();
  assert.equal(attempts,1);assert.equal(c[marker].size,0);assert.equal(c._rushCool.get(row.code),old);
  c.pushAll=()=>{attempts++;return true;};c[name]();c[name]();
  assert.equal(attempts,2);assert.equal(c[marker].has(row.code),true);assert.equal(c._rushCool.get(row.code),now);
 }
});
test('new dated surge signals are not permanently blocked by a prior session; reversed dates stay closed',()=>{
 const {c,setNow}=context();c.S.stocks=[observed()];c.surgeScan();c.surgeScan();assert.equal(c.outbound.length,1);
 const monday=now+3*86400000;setNow(monday);c.S.stocks=[observed({quoteAt:monday-1000,receivedAt:monday})];
 c.surgeScan();c.surgeScan();assert.equal(c.outbound.length,2);
 setNow(now);c.S.stocks=[observed()];c.surgeScan();assert.equal(c.outbound.length,2);
});

test('the original acceleration branch never invents funds or investor identity in its notice',()=>{
 for(const mainPct of [null,0]){
  const {c}=context();c.S.stocks=[observed({speed:3,mainPct,mainInflow:null,superNet:null,bigNet:null})];c.surgeScan();
  assert.equal(c.outbound.length,1);const text=c.outbound[0][0];
  assert.match(text,/涨速加速分支触发，未将资金净流入作为入选条件/);assert.doesNotMatch(text,/主力在买|放量起涨/);
  assert.match(text,mainPct===null?/资金净占比未取得/:/资金净占比0%/);
 }
});

test('every audited technical reservation type survives missing broad news coverage and retains necessary risk gates',()=>{
 for(const type of ['sector','pool','trend','bigmoney','bigmoney-B','pre','buzhang','ztprob','fastin','trendsig','zt']){
  const {c}=context();Object.defineProperty(c.S.news,'riskSnapshot',{configurable:true,value:{status:'unknown',checkedAt:now-300001}});
  assert.equal(c.govTake('000001',type,true,80,live()).ok,true,type);
  const negative=context().c;Object.defineProperty(negative.S.news,'riskSnapshot',{configurable:true,value:{status:'unknown',checkedAt:now-300001}});
  negative.S.news.badAll=[{id:'unbound-negative',codes:['000001']}];
  assert.equal(negative.govTake('000001',type,true,80,live()).ok,false,type+' known or unbound risk');
  assert.equal(negative.PUSH_GOV.total,0);
  negative.S.news.badAll=[];negative.newsEvidenceCurrent=()=>({unknown:true,latest:new Map()});
  assert.equal(negative.govTake('000001',type,true,80,live()).ok,false,type+' damaged archive');
  const invalid=context().c;assert.equal(invalid.govTake('000001',type,true,99,live({quoteAt:now-60000})).ok,false,type+' stale price');
  assert.equal(invalid.PUSH_GOV.total,0);
 }
});

test('actual sentinel terminal receipts release only confirmed non-send claims and protect newer or uncertain outcomes',()=>{
 for(const name of ['ztRushScan','surgeScan'])for(const receipt of [{notSent:true},{status:'rejected',deliveryAudit:{attemptCount:0,events:[]}}]){
  const {c}=context();c.S.stocks=[observed({pct:name==='ztRushScan'?8:5})];
  const prior=now-3600000;c._rushCool.set('000001',prior);c[name]();
  c.outbound[0][2].onReceipt(receipt);c.outbound[0][2].onReceipt(receipt);
  assert.equal(c._rushCool.get('000001'),prior);assert.equal((name==='ztRushScan'?c._ztRushPushed:c._surgePushed).has('000001'),false);
 }
 for(const name of ['ztRushScan','surgeScan'])for(const receipt of [{status:'rejected'},{ok:false,msg:'code=9499'},
  {notSent:true,deliveryAudit:{attemptCount:1,events:[{gatewayStatus:'rejected'}]}},{ok:true,msg:'ok'},{ok:false,msg:'送达结果未知：timeout'},
  {status:'unknown',notSent:true},{ok:true,status:'rejected'},{status:'rejected',msg:'timeout'},{status:'rejected',deliveryAudit:{truncated:true,events:[]}},
  {ok:false,msg:'code=9499',deliveryAudit:{events:[{gatewayStatus:'unknown'}]}},{}]){
  const {c}=context();c.S.stocks=[observed({pct:name==='ztRushScan'?8:5})];c[name]();c.outbound[0][2].onReceipt(receipt);
  assert.equal(c._rushCool.get('000001'),now);assert.equal((name==='ztRushScan'?c._ztRushPushed:c._surgePushed).has('000001'),true);
 }
 for(const name of ['ztRushScan','surgeScan']){
  const {c}=context();c.S.stocks=[observed({pct:name==='ztRushScan'?8:5})];c[name]();c._rushCool.set('000001',now+1);
  c.outbound[0][2].onReceipt({notSent:true});assert.equal(c._rushCool.get('000001'),now+1);
  assert.equal((name==='ztRushScan'?c._ztRushPushed:c._surgePushed).has('000001'),true);
 }
});
async function actualSimilarCase(immediateFalse=false){
 const {c}=context(),row=live({sim:80,ref:'原形态',refPct:3,why:'原条件'});
 c.S.stocks=[row];c.S.stocksAt=now;c.S.stocksVersion='a'.repeat(64);c.S.simPushed=new Map([['000001',now-7200000]]);
 Object.assign(c,{taskSet(){},outN:()=>1,outWhy:()=>'',sseSend(){},modDayTake:()=>true,modDayKeepOrDrop:(_k,rows)=>rows,
  govTrim:rows=>rows,logSignal:()=>null,learningSignalExtra:()=>({}),similarStats:()=>({n:0}),probDef:()=>'',fuseLine:()=>'',govFoot:()=>'',
  _similarPublished:null,findSimilarStocks:async()=>[row]});
 if(immediateFalse)c.pushAll=(...args)=>{c.outbound.push(args);return false;};
 vm.runInContext(fn('similarPublicationCurrent')+'\n'+fn('scanSimilarPush'),c);await c.scanSimilarPush();assert.equal(c.outbound.length,1);return c;
}
test('actual similar scanner restores its own one-hour marker on synchronous and confirmed asynchronous non-send',async()=>{
 const immediate=await actualSimilarCase(true);assert.equal(immediate.S.simPushed.get('000001'),now-7200000);
 for(const receipt of [{notSent:true},{status:'rejected',deliveryAudit:{attemptCount:0,events:[]}}]){
  const c=await actualSimilarCase();c.outbound[0][2].onReceipt(receipt);assert.equal(c.S.simPushed.get('000001'),now-7200000);
 }
 for(const receipt of [{status:'rejected'},{ok:false,msg:'code=9499'},
  {notSent:true,deliveryAudit:{attemptCount:1,events:[{gatewayStatus:'rejected'}]}},{ok:true,msg:'ok'},{ok:false,msg:'送达结果未知：timeout'},{status:'unknown',notSent:true},{status:'rejected',msg:'timeout'},{status:'rejected',deliveryAudit:{truncated:true,events:[]}},
  {ok:false,msg:'code=9499',deliveryAudit:{events:[{gatewayStatus:'accepted'}]}},{}]){
  const c=await actualSimilarCase();c.outbound[0][2].onReceipt(receipt);assert.equal(c.S.simPushed.get('000001'),now);
 }
 const c=await actualSimilarCase();c.S.simPushed.set('000001',now+1);c.outbound[0][2].onReceipt({notSent:true});
 assert.equal(c.S.simPushed.get('000001'),now+1);
});

test('surge and rush never turn mere spot f124, bad units or active orders into qualifying funds',()=>{
 for(const name of ['ztRushScan','surgeScan'])for(const patch of [
  {fundsSourceTimestamp:null,sourceTimestamp:now-1000},{fundsSourceTimestamp:now-2000},
  {fundsRetrievedAt:now+1},{fundsConflict:true},{fundsMethod:'vendor-active-order-estimate'},
  {fundsUnit:'万元'},{mainPct:-10},{amountMethod:'close-times-volume-estimate'},
  {amountUnit:null},{superNet:1,bigNet:1},{fundsSource:'tencent'}]){
   const {c}=context();c.S.stocks=[observed({pct:name==='ztRushScan'?8:5,...patch})];c[name]();
   assert.equal(c.outbound.length,0,name+JSON.stringify(patch));assert.equal(c.sentinelLog.length,0);
   assert.equal(c._rushCool.size+c._surgePushed.size+c._ztRushPushed.size,0);
 }
});
test('surge does not upgrade local returns or a mismatched donor to native acceleration',()=>{
 for(const patch of [{quoteSource:'tencent'},{speedStatus:'computed-60s'},{fieldIssues:{f22:'object'}},
  {speedEvidence:{value:3}},{speedStatus:'missing'},{speed:'3'},{speed:2}]){
   const {c}=context();c.S.stocks=[observed({speed:3,fundsSourceTimestamp:null,...patch})];c.surgeScan();
   assert.equal(c.outbound.length,0,JSON.stringify(patch));assert.equal(c._rushCool.size,0);
 }
 const {c}=context();c.S.stocks=[observed({speed:2.01,fundsSourceTimestamp:null,mainPct:12})];c.surgeScan();
 assert.equal(c.outbound.length,1);assert.match(c.outbound[0][0],/资金净占比未取得/);assert.doesNotMatch(c.outbound[0][0],/12%/);
});
test('independent positive big or super bucket, percentage and recovered native receipt retain the original surge paths',()=>{
 for(const patch of [{bigNet:1},{superNet:1},{mainPct:0.31},{mainInflow:1}]){
  const {c}=context();c.S.stocks=[observed({speed:2,mainInflow:null,mainPct:null,...patch})];c.surgeScan();
  assert.equal(c.outbound.length,1,JSON.stringify(patch));
  const [text,,opts]=c.outbound[0];assert.equal(c.prepareRecommendationDelivery(text,opts,now).canRecommend,true);
 }
 const {supplementQuoteFields}=require('../src/core/quote-observation-view');
 const {c}=context(),donor=observed({speed:3,receivedAt:now-10}),base=observed({quoteSource:'tencent',speed:null,mainPct:null,mainInflow:null});
 const row=supplementQuoteFields(base,donor,now);
 assert.equal(row.speed,3);c.S.stocks=[row];c.surgeScan();assert.equal(c.outbound.length,1);
 const [text,,opts]=c.outbound[0];assert.equal(c.prepareRecommendationDelivery(text,opts,now).canRecommend,true);
 assert.notEqual(opts.sentinelProof.speed.priceRecordId,opts.sentinelProof.speed.recordId);
});
test('private sentinel dispatch rechecks the original identity, field correction and deadline independently of price',()=>{
 for(const name of ['ztRushScan','surgeScan']){
  const {c}=context(),row=observed({pct:name==='ztRushScan'?8:5});c.S.stocks=[row];c[name]();
  const [text,,opts]=c.outbound[0];assert.equal(c.prepareRecommendationDelivery(text,opts,now).canRecommend,true);
  assert.ok(Object.isFrozen(opts.sentinelProof));assert.equal(opts.sentinelProof.fundsSourceTimestamp,row.fundsSourceTimestamp);
  for(const patch of [{sentinelProof:null},{recommendationRows:undefined},{recommendationRows:[{...opts.recommendationRows[0],code:'000002'}]},
   {recommendationRows:[{...opts.recommendationRows[0],receivedAt:now-1}]}])
   assert.equal(c.prepareRecommendationDelivery(text,{...opts,...patch},now).ok,false);
  c.S.stocks=[{...row,...(name==='ztRushScan'?{fundsWithdrawn:true}:{speed:0})}];
  assert.equal(c.prepareRecommendationDelivery(text,opts,now).canRecommend,false);
  c.S.stocks=[row];assert.equal(c.prepareRecommendationDelivery(text,opts,now+14000).canRecommend,true);
  assert.equal(c.prepareRecommendationDelivery(text,opts,now+14001).ok,false);
 }
});

test('a current individual price cannot carry a withdrawn or expired sector-flow fallback through a private queue',()=>{
 const {sectorFlowReceipt}=require('../src/core/candidate-fund-evidence');
 const {c}=context(),sector={code:'BK0088',name:'板块',source:'eastmoney',mainInflow:123,
  fundsMethod:'vendor-order-size-estimate',fundsUnit:'CNY',retrievedAt:now-100,sourceTimestamp:now-15000};
 c.S.sectors=[sector];
 const proof=sectorFlowReceipt(sector,now);assert.equal(proof.value,123);
 const opts=c.recommendationSendOptions([{...observed(),sectorFlowReceipt:proof}],{private:true,newsCoverageRequired:false});
 const check=at=>c.prepareRecommendationDelivery('板块观察',opts,at);
 assert.equal(check(now).canRecommend,true);
 assert.equal(check(now+1).kind,'expired-or-mismatched-sector-flow');
 for(const next of [[],[sector,sector],[{...sector,fundsRetracted:true}],[{...sector,mainInflow:222}],
  [{...sector,sourceTimestamp:now-1000}],[{...sector,fundsMethod:'vendor-active-order-estimate'}]]){
   c.S.sectors=next;assert.equal(check(now).ok,false);
 }
});
