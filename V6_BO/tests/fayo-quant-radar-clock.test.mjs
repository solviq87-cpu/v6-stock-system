import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import {createOpportunityRadar} from '../src/server/opportunity-radar.js';
import {radarRowClock} from '../public/nova/radar-card-check.mjs';
import {radarEmptyMessage} from '../public/nova/discovery-map.mjs';
import {fastObservationWindow} from '../public/nova/market.js';

const html=fs.readFileSync(new URL('../public/nova/tianshu.html',import.meta.url),'utf8');
const body=(from,to)=>{
 const start=html.indexOf(from),stop=html.indexOf(to,start+1);
 assert.ok(start>0&&stop>start);
 return html.slice(start,stop);
};
const project=new vm.Script(body('function num(v){','function sourceAtOf(')+
 body('function evidenceText(','function statusText(')+body('function mapRadar(','var SIX_FORMS=')+
 body('var radarDeadline,radarSince','\nrenderRadar();'));
const day='2026-12-04',now=Date.parse(day+'T10:30:00+08:00'),code='600001';
const quoteAt=now-500;
function original(t,actor){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-radar-home-'));t.after(()=>fs.rmSync(root,{force:true,recursive:true}));
 const strategyVersion='live-signal-v3:complete:'+'a'.repeat(64);
 const radar=createOpportunityRadar({root,clock:()=>now,canWrite:()=>true,activeVersion:strategyVersion});
 const q={code,name:'样本股份',price:10,quoteAt,receivedAt:now-200,quoteSource:'tencent',quoteMode:'public-live-unverified',priceBasis:'unadjusted',pct:0,canNotify:true,canTrade:true};
 const signal={...q,ts:now,type:'趋势票',publicMarketDiscovery:true,signalId:'b'.repeat(64),evidenceArchiveStatus:'archived',qualityEvidence:{canNotify:true},
  logic:'原条件',strategyVersion,matchedStrategies:[{id:'radar/flow-trend',label:'A',family:'funds'}]};
 radar.observe({signals:[signal],quotes:[q]});
 const frame=radar.view({day,quotes:[q],now,actor});
 assert.equal(frame.items[0].currentValid,true);
 return {trading:true,marketClock:{trading:true,day},opportunityRadar:frame};
}
function screen(data){
 const box={},registered=[];
 let clock=now;
 const ui=vm.createContext({Date:class extends Date {static now(){return clock;}},isLive:()=>true,
  nativeMarket:{fastObservationWindow},radarEmptyMessage,radarRowClock,esc:String,$:()=>box,chKey:{fails:0},paused:false,
  receiptAhead:()=>false,regStock:(stock,pool)=>registered.push({stock,pool})});
 project.runInContext(ui);
 ui.RADAR=ui.mapRadar(data);
 return {registered,ui,paint(at=now){clock=at;ui.renderRadar();return box.innerHTML;}};
}
test('C38 the native original public confirmation expires on its quote, survives neither a reversed clock nor a failed read',t=>{
 const v=screen(original(t));
 assert.match(v.paint(),/dot ok/);assert.match(v.paint(),/雷达观察/);
 assert.match(v.paint(quoteAt+15000),/dot ok/);
 for(const at of [now-1,quoteAt+15001]){
  assert.doesNotMatch(v.paint(at),/dot ok/);assert.match(v.paint(at),/历史观察/);
 }
 v.ui.chKey.fails=1;assert.doesNotMatch(v.paint(),/dot ok/);
 v.ui.chKey.fails=0;v.ui.paused=true;assert.doesNotMatch(v.paint(),/dot ok/);
 assert.equal(v.registered[0].stock.quoteAt,quoteAt);
});
test('C38 invalid, conflicting, waiting, stale, future, suspended or off-session rows cannot carry a green dot or publish a current quote',t=>{
 const fixture=original(t);
 for(const [patch,state] of [[{kind:'invalid'},'已失效'],[{kind:'conflict'},'证据冲突'],[{kind:'waiting'},'待确认'],[{currentValid:false}], [{currentQuoteAt:now+1}], [{observedAt:now+1}], [{currentQuoteAt:now-15001}], [{executionRestriction:{reason:'suspended'}}], [{currentPrice:0}], [{sourceConflict:true}], [{bad:true}]]){
  const d=structuredClone(fixture);
  Object.assign(d.opportunityRadar.items[0],patch);
  const s=screen(d),html=s.paint();
  if(state)assert.ok(html.includes(state));
  assert.doesNotMatch(html,/dot ok/);
  assert.ok(s.registered.every(x=>x.stock.currentPrice==null&&x.stock.price==null));
 }
 for(const key of ['marketFrozen','isSnapshot','snapshotRetained'])assert.doesNotMatch(screen({...fixture,[key]:true}).paint(),/dot ok/);
 for(const patch of [{day:'2026-12-03'},{status:'partial'},{asOf:now+1},{asOf:now-1}]){
  const d=structuredClone(fixture);
  Object.assign(d.opportunityRadar,patch);assert.doesNotMatch(screen(d).paint(),/dot ok/);
 }
});
test('C38 retained discoveries and signal logs cannot resuscitate a current confirmation',()=>{
 const item={code,name:'样本股份',quoteAt:now-16000,ts:now-15900,price:10,type:'原条件',canTrade:true};
 const d={trading:true,marketClock:{day,trading:true},intradayDiscoveries:{day,items:[item]},signals:[item]};
 const s=screen(d),html=s.paint();
 assert.match(html,/盘中发现.*留档/);assert.match(html,/信号留档/);assert.doesNotMatch(html,/dot ok/);
 assert.ok(s.registered.every(x=>x.stock.canTrade!==true&&x.stock.price==null));
});
test('C38 keeps the existing radar link and makes the editor review discoverable',()=>{
 const link=body('if(id==="C38")[$(spec[1])','$(spec[1]).insertAdjacentHTML');
 assert.match(link,/\/nova\/index.html#\/opportunities\/intraday/);
 assert.match(link,/雷达接收与异动盯盘设置/);
 assert.match(link,/editorMenu\(\).*次日复盘.*战绩/);
});
test('C38 a validated original empty batch, missing state and an incomplete archive show different messages',()=>{
 const frame={day,asOf:now,scope:'original-journal-observed-candidates',status:'valid-empty',items:[],total:0,
  scanReceipt:{checkedAt:now,qualified:1,day},statusEvidenceMissing:[]};
 const read=patch=>screen({opportunityRadar:{...frame,...patch}}).paint();
 assert.match(read({}),/合法空结果/);
 assert.match(read({status:'partial'}),/不完整/);
 assert.match(read({status:'scanning'}),/尚未确认/);
 for(const patch of [{items:null},{scanReceipt:null},{asOf:now+1},{statusEvidenceMissing:['missing']}])
  assert.doesNotMatch(read(patch),/合法空结果/);
 assert.match(screen({}).paint(),/待核验/);
});

test('C38 a recent quote cannot authorize a later revision or one future part of a merged radar row',async t=>{
 const {checkedRadarResult}=await import('../public/nova/radar-card-check.mjs');
 const data=original(t,'edit'),frame=data.opportunityRadar;
 const read=d=>checkedRadarResult({ok:true,result:d.opportunityRadar},day);
 t.mock.method(Date,'now',()=>now+1000);
 // A public market scope never grants access to the owner's receipt.
 for(const role of [undefined,'view']){
  const denied=original(t,role);
  assert.equal(denied.opportunityRadar.receiver.status,'unavailable');
  assert.equal(read(denied),null);
 }
 assert.equal(read(data),frame);
 for(const change of [
  (row,f)=>{f.asOf=now-1},
  row=>{row.lastConfirmedAt=now+1},
  row=>{row.sourceConclusions.push({...row.sourceConclusions[0],scope:'private',observedAt:now+1})},
  row=>{row.sourceConclusions[0].firstDiscoveredAt=now+1},
  row=>{row.firstDiscoveredAt=now+1}
 ]){
  const d=structuredClone(data);
  change(d.opportunityRadar.items[0],d.opportunityRadar);
  assert.equal(read(d),null);
  assert.doesNotMatch(screen(d).paint(),/dot ok/);
 }
 const merged=structuredClone(data);
 merged.opportunityRadar.items[0].sourceConclusions.push({...frame.items[0].sourceConclusions[0],scope:'private'});
 assert.equal(read(merged),merged.opportunityRadar);
 assert.match(screen(merged).paint(),/dot ok/);
});
