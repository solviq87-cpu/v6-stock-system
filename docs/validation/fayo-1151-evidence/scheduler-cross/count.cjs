'use strict';
// Offline counting controls. Keep the actual producer, guard, schedule and
// quote verification logic. Replace providers and all write/transport sinks.
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(process.argv[2]||process.cwd());
const fixture=path.join(root,'tests/recommendation-purpose-producers.test.js');
const read=f=>fs.readFileSync(f,'utf8'),prefix=read(fixture);
const {engine,dated,fn,source}=new Function('require',prefix.slice(0,prefix.indexOf("test('actual post-close"))+';return {engine,dated,fn,source}')(require('node:module').createRequire(fixture));
const start=Date.parse('2026-11-13T10:00:00+08:00');
const drain=()=>new Promise(resolve=>setImmediate(resolve));
function rig({two=false,visibleWatch=[]}={}){
 const e=engine(start),{c}=e,errors=[],reads=[],timers=[],intervals=[],alerts=[],names=[];
 const control={at:start,trading:true,rows:null,stocks:null,inflight:0,peak:0,focusInFlight:0,focusPeak:0};
 const ms=()=>control.at-start;
 const quote=(code,patch={})=>({...dated(),code,pct:4,quoteAt:control.at-1000,receivedAt:control.at,quoteSource:'vendor-original',mode:'public-live-unverified',canNotify:true,volume:1e6,amount:4e8,...patch});
 const stocks=node=>[node==='y'?'000003':'000002','000001'].map(code=>({code,name:'离线'+code}));
 const ctx=c;
 Object.assign(ctx,{fundsNumber:value=>typeof value==='number'?value:null,_prevSectorFlow:new Map(),_sectorAlertMap:new Map(),
  prevSnapUsable:()=>true,prevSnapMark(){},isTradingTime:()=>control.trading,isDataWindow:()=>true,themeOfSec:()=> '板块',calibratedProb:value=>value,
  govFilter:(_type,list)=>{alerts.push(list.map(r=>[r.code,r.price]));return list;},govTrim:list=>list,modDayKeepOrDrop:(_type,list)=>list,
  A:{nextDayLimitProb:()=>80},probTag:()=>'',pickLogic:()=>'',fuseLine:()=>'',signTxt:value=>value,
  console:{error:(...args)=>errors.push(args.map(String).join(' ')),log(){}},
  PAPER:{pool:{positions:{}},pre:{positions:{}}},monitorCodes:[],fastStockWatch:{read:()=>visibleWatch.map(code=>({code}))},ingestPx(){},
  em:{fetchSinaSectorStocks:async node=>{names.push([ms(),node]);return control.stocks?control.stocks(node):stocks(node);},
    async fetchBatchSnapshot(requested,options){
     const focus=options?.monitor===true,kind=focus?'focus':'sector',symbols=Array.from(requested),at=control.at;
     reads.push({at:ms(),kind,symbols});control.peak=Math.max(control.peak,++control.inflight);
     if(focus)control.focusPeak=Math.max(control.focusPeak,++control.focusInFlight);
     try{
      const rows=await (control.rows?control.rows(symbols,kind):symbols.map(code=>quote(code)));
      if(options?.dispatches)for(const row of rows)options.dispatches.set(row,at);
      return rows;
     }finally{control.inflight--;if(focus)control.focusInFlight--;}
    }}});
 c.Date.now=()=>control.at;
 Object.assign(c.S,{loop:{running:false},candidatePool:[{code:'000001'}],inflowHistory:new Map(),sectors:[{name:'甲板',mainInflow:4e7,pct:3,leaderCode:'000001'}],
   extCache:{sectors:[{name:'甲板',node:'x'},{name:'乙板',node:'y'}]},ztBySector:{}});
 if(two)c.S.sectors.push({name:'乙板',mainInflow:3e7,pct:3,leaderCode:'000001'});
 for(const name of ['pickNotableSectors','sectorSurgeScan','scheduledTraceForTimers','guard'])vm.runInContext(fn(name),c);
 const tickStart=source.indexOf('const observeFastStockMoves ='),tickEnd=source.indexOf('    const alerts = [];',tickStart);
 assert.ok(tickStart>0&&tickEnd>tickStart);
 const tail=source.indexOf('\n  } catch (e) {\n    root.fail(e);',tickEnd),end=source.indexOf('\nfunction countStreak(',tail);
 assert.ok(tail>tickEnd&&end>tail);
 vm.runInContext(source.slice(tickStart,tickEnd)+source.slice(tail,end),c);
 const actual=c.require('./src/core/refresh-cadence'),orig=c.require;
 const queue=(cb,t)=>timers.push({cb,at:ms()+t});
 c.require=name=>name==='./src/core/refresh-cadence'?{...actual,scheduleFocus:(run,t)=>actual.scheduleFocus(run,t,{now:ms,later:queue})}:orig(name);
 c.setInterval=(cb,t)=>intervals.push({cb,t});c._taskBusy=new Map();
 c._scheduleTrace=c.scheduledTraceForTimers(orig('./src/core/runtime-trace').createScheduledTrace({clock:()=>control.at,monotonic:ms}));
 c._scheduleTrace.expect([{id:'market-tick',intervalMs:5000,maxRunMs:60000},{id:'sectorszt',intervalMs:10000,maxRunMs:60000}]);
 c.refreshSectorsZT=async()=>{vm.runInContext(source.match(/^  sectorSurgeScan\(\)\.catch\(.+$/m)[0],c);};
 for(const pat of [/^function tracedInterval.+$/m,/^const \{REFRESH_LAYERS\}=.+$/m,/^const TICK_MS =.+$/m,/^const SECTORS_ZT_MS =.+$/m,
  /^  tracedInterval\('market-tick'.+$/m,/^  tracedInterval\('sectorszt'[\s\S]+?SECTORS_ZT_MS\);/m])vm.runInContext(source.match(pat)[0],c);
 assert.equal(timers[0].at,5000);assert.equal(intervals[0].t,10000);
 return {c,e,quote,stocks,control,errors,reads,alerts,names,timers,
  set:t=>{control.at=start+t;},focus:()=>{const timer=timers.shift();assert.ok(timer.at<=ms());return timer.cb();},
  sector:async()=>{await intervals[0].cb();await drain();},
  facts:()=>({reads,names,peak:control.peak,focusPeak:control.focusPeak,logged:e.logged.map(r=>[r[1],r[3]]),alerts,errors})};
}
const checks=[];
function check(label,x,ok,more={}){const row={label,...x.facts(),...more,passed:ok===true};checks.push(row.passed);console.log(JSON.stringify(row));}
async function main(){
 {
  const x=rig(),wait=Promise.withResolvers();x.control.rows=()=>wait.promise;
  x.set(5000);const first=x.focus();await drain();
  x.set(16100);assert.equal(x.timers.length,0);wait.reject(Error('offline controlled error'));await first;
  assert.equal(x.timers[0].at,16101);x.control.rows=null;x.set(16101);await x.focus();
  x.set(73101);await x.focus();x.set(78101);await x.focus();
  check('focus-serial-failure-sleep-recovery',x,x.control.focusPeak===1&&x.reads.length===4&&x.timers.length===1&&x.timers[0].at===83101,{next:x.timers[0]?.at});
 }
 {
  const x=rig(),p=Promise.withResolvers();x.control.stocks=()=>[{code:'000001',name:'离线甲'}];
  x.control.rows=ids=>x.reads.length===1?p.promise:ids.map(code=>x.quote(code,{price:11}));
  x.set(10000);await x.sector();
  x.set(20000);await x.sector();p.resolve([x.quote('000001',{price:10,quoteAt:start+9500})]);await drain();
  check('same-board-overlap',x,x.reads.length===1&&x.names.length===1&&x.e.logged.length===1&&x.alerts.length===1);
 }
 {
  const x=rig(),p=Promise.withResolvers();x.control.stocks=()=>[{code:'000001',name:'离线甲'}];x.control.rows=()=>p.promise;
  x.set(10000);await x.sector();
  x.set(20000);x.c.S.sectors=[{name:'甲板',mainInflow:-1,pct:-1}];await x.sector();
  p.resolve([x.quote('000001',{price:10,quoteAt:start+9500})]);await drain();
  check('superseded-sector-not-allowed-to-publish',x,x.e.logged.length===0&&!x.c._sectorAlertMap.size&&!x.alerts.length);
 }
 {
  const x=rig({two:true}),wait=Promise.withResolvers();x.control.rows=(ids,kind)=>kind==='focus'?wait.promise:ids.map(code=>x.quote(code));
  x.set(10000);const work=x.focus();await drain();await x.sector();
  wait.resolve([x.quote('000001')]);await work;await drain();
  const ids=x.reads.flatMap(r=>r.symbols);
  check('same-round-focus-and-sector-overlap',x,ids.length===3&&new Set(ids).size===3&&x.alerts.length===2&&x.e.logged.length===4);
 }
 {
  const x=rig(),fail=Promise.withResolvers();x.control.rows=()=>fail.promise;
  x.set(10000);await x.sector();fail.reject(Error('controlled source failure'));await drain();x.control.rows=null;
  x.set(20000);await x.sector();x.set(30000);await x.sector();
  check('failure-retry-valid-cooldown',x,x.reads.length===2&&x.e.logged.length===2&&x.alerts.length===1&&x.errors.length===1);
 }
 {
  const x=rig({two:true});x.c.S.extCache.sectors[1].node='x';
  x.set(10000);await x.sector();
  check('same-sina-node-and-members-coalesced',x,x.reads.length===1&&x.names.length===1&&x.alerts.length===2&&x.e.logged.length===4);
 }
 {
  const x=rig({visibleWatch:['000009']});
  x.control.rows=(ids,k)=>ids.map(code=>x.quote(code,{price:k==='focus'?99:10}));
  x.control.stocks=()=>[{code:'000009',name:'非策略观察'}];x.set(10000);await x.focus();await x.sector();
  check('watch-only-does-not-supply-sector-evidence',x,x.reads.length===2&&x.reads[0].symbols.includes('000009')&&
    x.e.logged.length===1&&x.e.logged[0][3]===10);
 }
 for(const [label,patch,deliver] of [['15s',{},true],['15s+1',{},false],['withdrawn',{feedStatus:'withdrawn'},false],
    ['explicit-conflict',{sourceConflict:true},false],['known-conflict',{},false],['stale-cache-conflict',{},false],['no-row',{},false]]){
  const x=rig();x.control.stocks=()=>[{code:'000001',name:'离线甲'}];
  const at=start+10000,quoteAt=at-(label==='15s'?15000:label==='15s+1'?15001:1000);
  x.c.S.lastPx=new Map();
  if(label==='known-conflict')x.c.S.lastPx.set('000001',{p:12,quoteAt,priceConflict:true});
  x.control.rows=(ids,k)=>k==='focus'?(label==='no-row'?[]:[x.quote('000001',{quoteAt,...patch})]):[x.quote('000001')];
  x.set(10000);await x.focus();
  if(label==='stale-cache-conflict')x.c.S.lastPx.set('000001',{p:12,quoteAt,priceConflict:true});
  await x.sector();
  check('focus-'+label,x,x.reads.length===1&&x.e.logged.length===(deliver?1:0)&&!x.errors.length);
 }
 {
  const x=rig(),wait=Promise.withResolvers();
  x.control.stocks=()=>[{code:'000001',name:'离线甲'}];x.control.rows=()=>wait.promise;
  x.set(10000);const active=x.focus();await drain();await x.sector();wait.reject(Error('controlled outage'));
  await active;await drain();x.set(20000);x.control.rows=null;await x.focus();await x.sector();
  check('inflight-failure-unlocks-next-round',x,x.reads.length===2&&x.reads.every(r=>r.kind==='focus')&&x.e.logged.length===1&&x.alerts.length===1);
 }
 {
  const x=rig(),wait=Promise.withResolvers();
  x.control.stocks=()=>wait.promise;x.set(10000);await x.sector();x.control.trading=false;
  wait.resolve(x.stocks('x'));await drain();
  check('market-closed-during-members-read',x,x.reads.length===0&&!x.e.logged.length);
 }
 {
  const x=rig(),p=Promise.withResolvers(),q=Promise.withResolvers();
  x.control.stocks=()=>[{code:'000001',name:'离线甲'}];
  x.control.rows=()=>x.reads.length===1?p.promise:q.promise;
  x.set(10000);await x.sector();
  x.c.S.sectors=[{name:'甲板',mainInflow:20e7,pct:4}];x.set(20000);await x.sector();
  p.resolve([x.quote('000001',{price:10,quoteAt:start+9600})]);await drain();
  x.set(20100);await x.sector();
  q.resolve([x.quote('000001',{price:11})]);await drain();
  check('superseded-flight-cannot-unlock-new-publication',x,x.reads.length===2&&x.e.logged.length===1&&x.e.logged[0][3]===11);
 }
 for(const [label,latestAt,latestPrice,deliver] of [['newer',9000,11,false],['same-conflict',8000,11,false],['identical',8000,10,true],['legitimate-new-sector-price',7000,9,true]]){
  const x=rig(),read=Promise.withResolvers();
  x.c.S.lastPx=new Map();vm.runInContext(fn('ingestPx'),x.c);
  x.control.stocks=()=>[{code:'000001',name:'离线甲'}];
  x.control.rows=(_codes,kind)=>kind==='focus'?[x.quote('000001',{price:latestPrice,canTrade:true,quoteAt:start+latestAt})]:read.promise;
  x.set(10000);await x.sector();x.set(10050);await x.focus();
  const mark=x.c.S.lastPx.get('000001');assert.equal(mark?.p,latestPrice);
  x.set(11000);read.resolve([x.quote('000001',{price:10,quoteAt:start+8000,canTrade:true})]);await drain();
  check('sector-started-before-focus-'+label,x,x.e.logged.length===(deliver?1:0)&&!x.errors.length&&x.c.S.lastPx.get('000001')===mark,{mark:[mark.quoteAt-start,mark.p]});
 }
 {
  const x=rig(),wait=Promise.withResolvers();
  x.control.stocks=()=>wait.promise;
  x.set(10000);await x.sector();x.set(10010);await x.focus();
  wait.resolve(x.stocks('x'));await drain();
  check('members-resolve-after-focus-no-duplicate',x,x.reads.length===2&&x.reads[1].symbols.join()==='000002'&&x.e.logged.length===2);
 }
 {
  const x=rig();x.set(10000);await x.focus();x.set(15000);await x.sector();
  check('no-completed-focus-reuse-across-slots',x,x.reads.length===2&&x.reads[1].symbols.includes('000001')&&x.e.logged.length===2);
 }
 console.log(JSON.stringify({offline:true,checks}));assert.ok(checks.every(Boolean));
}
main().catch(e=>{console.error(e.stack);process.exitCode=1;});
