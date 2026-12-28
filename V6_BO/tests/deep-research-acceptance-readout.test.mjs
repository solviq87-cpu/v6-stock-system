import versions from './versioned-source.cjs';
// WB-112: the same /api/research/deep/acceptance reply already carries
// distinctions (six terms), maintenanceWorkload.missingCostEvidence (four
// terms), journalStorage, responseObjective, criteriaHash and excluded-day
// arrays with zero literal consumers under public/. These tests drive the real
// producer report, the real acceptance-page renderer and the independent
// strict gate; no network, worker, timer, cwd-relative root or new request.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import * as deep from '../public/nova/deep-research.js';
const {renderDeepResearch}=deep;
// Namespace access keeps the HEAD (no new block) state a red assertion about
// the missing projection instead of an ESM link error.
const acceptanceReadoutReason=(...args)=>{
 assert.equal(typeof deep.acceptanceReadoutReason,'function','WB-112 需要提供独立可测的严格回执门纯函数');
 return deep.acceptanceReadoutReason(...args);
};
const acceptanceReadoutBlock=(...args)=>{
 assert.equal(typeof deep.acceptanceReadoutBlock,'function','WB-112 需要提供独立可测的只读明细纯函数');
 return deep.acceptanceReadoutBlock(...args);
};
const require=createRequire(import.meta.url);
const ROOT=path.resolve(fileURLToPath(new URL('../',import.meta.url)));
const SOURCE=fs.readFileSync(path.join(ROOT,'public/nova/deep-research.js'),'utf8');
const PRODUCER=fs.readFileSync(path.join(ROOT,'src/core/runtime-acceptance.js'),'utf8');
const {createRuntimeAcceptance}=require(path.join(ROOT,'src/core/runtime-acceptance'));
const {diagnosticImplementationManifest,SEEDS}=require(path.join(ROOT,'src/core/evolution-diagnostic-version'));
const {buildSignalRuleSourceManifest}=require(path.join(ROOT,'src/core/signal-rule-manifest'));
// Real producer shape from src/core/runtime-acceptance.js:555-635. The private
// root does not exist, so report() only reads the original contract and writes
// nothing (and avoids the Windows-only flock/permission fixture boundary).
const REPORT=await createRuntimeAcceptance({root:path.join(os.tmpdir(),'wb112-readout-'+process.pid)}).report();
const base=()=>structuredClone(REPORT);
const TITLE='运行验收回执逐项区别与成本证据缺项（只读）';
const BOUNDARY='仅原样列示原运行验收回执的六项区别与四类成本证据缺项；不认证费用、CPU 总时长、健康或送达结论，不写完成率或验收结论。';
const DISTINCTIONS=[['warning','observation only'],['queued','not delivery'],['delivered','receipt required'],
 ['intent','not an order'],['submittedOrder','not a fill'],['confirmedFill','original execution evidence only']];
const COSTS=['electricity-meter-and-tariff','hosting-invoices','authorized-data-invoices','operator-time-and-rate'];
const FORBIDDEN=/已通过|验收合格|送达已确认|费用已核定|CPU 已核定|完成率为|健康已认证/;
class El{
 constructor(tag){this.tagName=tag;this.children=[];this.dataset={};this.attributes={};this.listeners={};this.value='';this.text='';this.disabled=false;}
 append(...nodes){this.children.push(...nodes);}
 replaceChildren(...nodes){this.text='';this.children=nodes;}
 insertBefore(node,ref){const index=this.children.indexOf(ref);this.children.splice(index<0?this.children.length:index,0,node);}
 addEventListener(name,handler){this.listeners[name]=handler;}
 dispatch(name){this.listeners[name]?.({currentTarget:this,target:this});}
 setAttribute(key,value){this.attributes[key]=String(value);}
 get textContent(){return this.text+this.children.map(c=>c instanceof El?c.textContent:String(c)).join(' ');}
 set textContent(value){this.text=String(value);this.children=[];}
}
function dom(t){
 const saved={document:globalThis.document,Node:globalThis.Node};
 globalThis.Node=El;globalThis.document={createElement:tag=>new El(tag),createTextNode:text=>Object.assign(new El('#text'),{textContent:String(text)})};
 t.after(()=>{globalThis.document=saved.document;globalThis.Node=saved.Node;});
}
const walk=node=>[node,...node.children.flatMap(c=>c instanceof El?walk(c):[])];
const find=(node,tag)=>walk(node).filter(n=>n.tagName===tag);
const rows=table=>find(find(table,'tbody')[0],'tr').map(tr=>find(tr,'td').map(td=>td.textContent));
const factMap=dl=>{
 const out={};
 for(const div of dl.children){const dt=div.children.find(c=>c.tagName==='dt'),dd=div.children.find(c=>c.tagName==='dd');if(dt&&dd)out[dt.textContent]=dd.textContent;}
 return out;
};
const tick=()=>new Promise(resolve=>setImmediate(resolve));

test('WB112-01 真实生产者回执：严格门通过，六项区别与四类成本缺项逐项只读展示',t=>{
 dom(t);
 const o=base();
 assert.equal(acceptanceReadoutReason(o),null);
 assert.equal(acceptanceReadoutReason(structuredClone(o)),null,'纯门只读，不修改回执');
 assert.deepEqual(Object.keys(o.distinctions),DISTINCTIONS.map(([key])=>key));
 assert.deepEqual(o.maintenanceWorkload.missingCostEvidence,COSTS);
 assert.match(o.criteriaHash,/^[a-f0-9]{64}$/);
 const before=JSON.stringify(o),block=acceptanceReadoutBlock(o),text=block.textContent;
 assert.equal(JSON.stringify(o),before,'只读投影不改入参');
 assert.equal(acceptanceReadoutBlock(o).textContent,text,'同输入同输出');
 assert.equal(find(block,'summary')[0].textContent,TITLE);
 assert.ok(text.includes(BOUNDARY));
 const tables=find(block,'table');
 assert.equal(tables.length,2);
 assert.deepEqual(rows(tables[0]),DISTINCTIONS.map(([key,value])=>[key,value]));
 assert.deepEqual(rows(tables[1]),COSTS.map((term,index)=>[String(index+1),term]));
 const facts=factMap(find(block,'dl')[0]);
 assert.equal(facts['criteriaHash'],o.criteriaHash);
 assert.equal(facts['monetaryCostEvidence'],'unknown','原样列示 unknown');
 assert.equal(facts['totalCpuTimeCertified'],'false','原样列示 false');
 assert.equal(facts['totalMaintenanceCostCertified'],'false');
 assert.equal(facts['costMinor'],'null');assert.equal(facts['currency'],'null');
 assert.equal(facts['timingCoverage'],'not-observed');
 assert.equal(facts['responseObjective.status'],'pending-comparable-local-measurement');
 assert.equal(facts['journalStorage.atomicSnapshot'],'false');
 assert.equal(facts['responseObjective.criteriaChanged'],'false');
 assert.equal(facts['maintenanceWorkload.scope'],o.maintenanceWorkload.scope);
 assert.equal(facts['journalStorage.scope'],o.journalStorage.scope);
 assert.equal(facts['responseObjective.scope'],o.responseObjective.scope);
 assert.doesNotMatch(text,FORBIDDEN);
 assert.doesNotMatch(text,/未知 · /);
});

test('WB112-02 严格门：缺字段/非法枚举/数组形状/标志位取反/criteriaHash 形状一律整段未知',t=>{
 dom(t);
 const cases=[
  [null,'acceptance-readout-missing'],[undefined,'acceptance-readout-missing'],
  [[],'acceptance-readout-missing'],['accepted','acceptance-readout-missing'],
  [o=>{delete o.criteriaHash;},'acceptance-criteria-hash-invalid'],
  [o=>{o.criteriaHash='abc';},'acceptance-criteria-hash-invalid'],
  [o=>{o.criteriaHash='a'.repeat(40);},'acceptance-criteria-hash-invalid'],
  [o=>{o.criteriaHash='A'.repeat(64);},'acceptance-criteria-hash-invalid'],
  [o=>{o.criteriaHash=123;},'acceptance-criteria-hash-invalid'],
  [o=>{delete o.distinctions;},'acceptance-distinctions-invalid'],
  [o=>{o.distinctions=null;},'acceptance-distinctions-invalid'],
  [o=>{o.distinctions=[];},'acceptance-distinctions-invalid'],
  [o=>{delete o.distinctions.warning;},'acceptance-distinctions-invalid'],
  [o=>{o.distinctions.extra='x';},'acceptance-distinctions-invalid'],
  [o=>{o.distinctions.delivered='delivered';},'acceptance-distinctions-invalid'],
  [o=>{o.distinctions.confirmedFill='fill confirmed';},'acceptance-distinctions-invalid'],
  [o=>{o.maintenanceWorkload.missingCostEvidence=COSTS.slice(0,3);},'acceptance-missing-cost-evidence-invalid'],
  [o=>{o.maintenanceWorkload.missingCostEvidence=[...COSTS,'extra-invoice'];},'acceptance-missing-cost-evidence-invalid'],
  [o=>{o.maintenanceWorkload.missingCostEvidence[2]='fake-invoice';},'acceptance-missing-cost-evidence-invalid'],
  [o=>{o.maintenanceWorkload.missingCostEvidence=COSTS.join(',');},'acceptance-missing-cost-evidence-invalid'],
  [o=>{o.maintenanceWorkload.missingCostEvidence=[1,2,3,4];},'acceptance-missing-cost-evidence-invalid'],
  [o=>{o.maintenanceWorkload.missingCostEvidence=null;},'acceptance-missing-cost-evidence-invalid'],
  [o=>{delete o.maintenanceWorkload;},'acceptance-maintenance-workload-invalid'],
  [o=>{delete o.maintenanceWorkload.attemptSamples;},'acceptance-maintenance-workload-invalid'],
  [o=>{o.maintenanceWorkload.extra=1;},'acceptance-maintenance-workload-invalid'],
  [o=>{o.maintenanceWorkload.scope='other-scope';},'acceptance-maintenance-workload-invalid'],
  [o=>{o.maintenanceWorkload.totalCpuTimeCertified=true;},'acceptance-maintenance-workload-invalid'],
  [o=>{o.maintenanceWorkload.totalMaintenanceCostCertified=true;},'acceptance-maintenance-workload-invalid'],
  [o=>{o.maintenanceWorkload.monetaryCostEvidence='known';},'acceptance-maintenance-workload-invalid'],
  [o=>{o.maintenanceWorkload.costMinor=0;},'acceptance-maintenance-workload-invalid'],
  [o=>{o.maintenanceWorkload.currency='CNY';},'acceptance-maintenance-workload-invalid'],
  [o=>{o.maintenanceWorkload.timingCoverage='complete';},'acceptance-maintenance-workload-invalid'],
  [o=>{o.maintenanceWorkload.timingCoverage='complete-recorded-attempts';},'acceptance-maintenance-workload-invalid'],
  [o=>{o.maintenanceWorkload.attemptSamples=-1;},'acceptance-maintenance-workload-invalid'],
  [o=>{o.maintenanceWorkload.missingTimingSamples=1;},'acceptance-maintenance-workload-invalid'],
  [o=>{delete o.journalStorage;},'acceptance-journal-storage-invalid'],
  [o=>{o.journalStorage.scope='x';},'acceptance-journal-storage-invalid'],
  [o=>{o.journalStorage.atomicSnapshot=true;},'acceptance-journal-storage-invalid'],
  [o=>{o.journalStorage.wholeDatabaseCertified=true;},'acceptance-journal-storage-invalid'],
  [o=>{o.journalStorage.growthCertified=true;},'acceptance-journal-storage-invalid'],
  [o=>{o.journalStorage.totalBytes=0;},'acceptance-journal-storage-invalid'],
  [o=>{o.journalStorage.days=[{day:'2026-02-30',bytes:1}];},'acceptance-journal-storage-invalid'],
  [o=>{o.journalStorage.days=[{day:'2026-11-23'}];},'acceptance-journal-storage-invalid'],
  [o=>{delete o.responseObjective;},'acceptance-response-objective-invalid'],
  [o=>{o.responseObjective.status='accepted';},'acceptance-response-objective-invalid'],
  [o=>{o.responseObjective.status='ready-for-target-review';},'acceptance-response-objective-invalid'],
  [o=>{o.responseObjective.comparableDays=4;},'acceptance-response-objective-invalid'],
  [o=>{o.responseObjective.criteriaChanged=true;},'acceptance-response-objective-invalid'],
  [o=>{o.responseObjective.hostIdentityCertified=true;},'acceptance-response-objective-invalid'],
  [o=>{o.responseObjective.securityPopulationIdentityCertified=true;},'acceptance-response-objective-invalid'],
  [o=>{o.responseObjective.externalEndToEndCertified=true;},'acceptance-response-objective-invalid'],
  [o=>{o.responseObjective.proposalMethod='other-method';},'acceptance-response-objective-invalid'],
  [o=>{o.responseObjective.proposedReviewTargetMs=100;},'acceptance-response-objective-invalid'],
  [o=>{o.responseObjective.extra='x';},'acceptance-response-objective-invalid'],
  [o=>{o.isolatedOrUnverifiedDays=['bad-day'];},'acceptance-isolated-days-invalid'],
  [o=>{o.isolatedOrUnverifiedDays=null;},'acceptance-isolated-days-invalid'],
  [o=>{o.isolatedOrUnverifiedDays=['2026-11-23'];},'acceptance-excluded-day-evidence-invalid'],
  [o=>{o.excludedDayEvidence=[{}];},'acceptance-excluded-day-evidence-invalid'],
  [o=>{o.excludedDayEvidence=null;},'acceptance-excluded-day-evidence-invalid'],
  [o=>{o.missingTradingDays=[1];},'acceptance-missing-trading-days-invalid'],
  [o=>{o.missingTradingDays='2026-11-23';},'acceptance-missing-trading-days-invalid']
 ];
 for(const [mutate,reason] of cases){
  const bad=typeof mutate==='function'?(()=>{const o=base();mutate(o);return o;})():mutate;
  assert.equal(acceptanceReadoutReason(bad),reason,reason);
  const node=acceptanceReadoutBlock(bad),text=node.textContent;
  assert.match(text,new RegExp('未知 · '+reason),reason);
  assert.equal(find(node,'summary')[0].textContent,TITLE,reason);
  assert.equal(find(node,'dl').length,0,'门不符不补零、不产指标 '+reason);
  assert.equal(find(node,'table').length,0,'门不符不展示逐项明细 '+reason);
  assert.doesNotMatch(text,/observation only|electricity-meter-and-tariff|operator-time-and-rate|not delivery/,reason);
  assert.doesNotMatch(text,/\d/,'未知块不得补零或显示任何计数 '+reason);
  assert.doesNotMatch(text,FORBIDDEN,reason);
  assert.ok(text.includes(BOUNDARY),reason);
 }
 assert.equal(cases.length,61);
 assert.equal(acceptanceReadoutReason(base()),null,'负例不污染合法夹具');
});

test('WB112-03 严格门接受生产者形状变体：计时覆盖三态、目标状态两态与已核验字节',t=>{
 dom(t);
 const variants=[
  ['complete-recorded-attempts',o=>{
   Object.assign(o.journalStorage,{listedDays:1,verifiedDays:1,knownBytes:120,totalBytes:120,days:[{day:'2026-11-23',bytes:120}]});
   Object.assign(o.maintenanceWorkload,{attemptSamples:2,timedSamples:2,missingTimingSamples:0,observedCollectionWallMs:8,
    totalRecordedCollectionWallMs:8,timingCoverage:'complete-recorded-attempts',verifiedJournalBytes:120});
  },'complete-recorded-attempts'],
  ['partial-or-invalid-total',o=>{
   Object.assign(o.maintenanceWorkload,{attemptSamples:3,timedSamples:2,missingTimingSamples:1,observedCollectionWallMs:4,
    totalRecordedCollectionWallMs:null,timingCoverage:'partial-or-invalid-total'});
  },'partial-or-invalid-total'],
  ['remediation-required',o=>{
   Object.assign(o.responseObjective,{status:'remediation-required',comparableDays:5,worstObservedDailyP95Ms:6000,
    logicalCpus:4,expectedSymbols:2,minAvailableBytes:1000,proposedReviewTargetMs:null});
  },'remediation-required'],
  ['ready-for-target-review',o=>{
   Object.assign(o.responseObjective,{status:'ready-for-target-review',comparableDays:5,worstObservedDailyP95Ms:1000,
    logicalCpus:4,expectedSymbols:2,minAvailableBytes:1000,proposedReviewTargetMs:1300});
  },'ready-for-target-review'],
  ['isolated-day-evidence',o=>{
   o.isolatedOrUnverifiedDays=['2026-11-23'];o.excludedDayEvidence=[{day:'2026-11-23',attemptSamples:0}];
   o.missingTradingDays=['2026-11-24'];
  },'null']
 ];
 for(const [label,mutate,expected] of variants){
  const o=base();mutate(o);
  assert.equal(acceptanceReadoutReason(o),null,label);
  const node=acceptanceReadoutBlock(o),text=node.textContent,facts=factMap(find(node,'dl')[0]);
  assert.ok(text.includes(expected),label);
  assert.equal(facts['timingCoverage'],o.maintenanceWorkload.timingCoverage,label);
  assert.equal(facts['responseObjective.status'],o.responseObjective.status,label);
  assert.doesNotMatch(text,/未知 · /,label);
  assert.doesNotMatch(text,FORBIDDEN,label);
 }
 assert.equal(variants.length,5);
});

test('WB112-04 真实渲染：acceptance 页原六段顺序不变，只追加只读明细块，仍只有一次读取',async t=>{
 dom(t);
 let calls=0;const observation=base();
 const ctx={role:'edit',api:async url=>{
  calls++;assert.equal(url,'/api/research/deep/acceptance');
  return {ok:true,result:{release:{status:'verified-local-manifest'},observation,tasks:[]}};
 }};
 const root=renderDeepResearch(ctx);
 const choose=find(root,'select').find(n=>n.attributes['aria-label']==='深度研究主题');
 assert.ok(choose);
 choose.value='acceptance';choose.dispatch('change');
 await tick();await tick();
 assert.equal(calls,1,'不新增请求');
 const exportButton=find(root,'button').find(n=>n.textContent==='导出版本与运行证据');
 const output=walk(root).find(n=>n.children.includes(exportButton));
 assert.ok(output);
 assert.deepEqual(output.children.map(c=>c.tagName),['dl','div','section','section','details','button','details']);
 const original=output.children.slice(0,6);
 assert.match(original[0].textContent,/安装核验/);
 assert.match(original[1].textContent,/观察窗口/);
 assert.match(original[2].textContent,/运行观察与持仓覆盖/);
 assert.match(original[3].textContent,/逐项交付状态（78项）/);
 assert.equal(original[4].children[0].textContent,'逐日缺口与版本分段');
 assert.equal(original[5].textContent,'导出版本与运行证据');
 const block=output.children[6];
 assert.equal(block.attributes['data-acceptance-readout'],'');
 assert.equal(block.children[0].textContent,TITLE);
 assert.equal(block.textContent,acceptanceReadoutBlock(observation).textContent,'纯函数与真实消费链一致');
 assert.match(block.textContent,/observation only|operator-time-and-rate/);
 const bad=base();bad.distinctions.delivered='delivered';
 choose.dispatch('change');
 assert.equal(calls,1,'同一回执不重复请求');
});

test('WB112-05 源码门：纯追加，既有调用/渲染顺序与 :488 回复合同逐字未动',()=>{
 const start=SOURCE.indexOf('// WB-112:'),end=SOURCE.indexOf('export function renderBackgroundArchive',start);
 assert.ok(start>0&&end>start);
 const added=SOURCE.slice(start,end);
 assert.ok(added.length>1000);
 assert.match(added,/export function acceptanceReadoutReason\(observation\)/);
 assert.match(added,/export function acceptanceReadoutBlock\(observation\)/);
 assert.doesNotMatch(added,/innerHTML|fetch\s*\(|XMLHttpRequest|WebSocket|setTimeout|setInterval|setImmediate|crypto\.randomUUID|ctx\.api|button\(|import |Date\.now|new Image|AbortController/);
 for(const line of [
  "   output.append(facts([['安装核验',release.status]",
  "    table([{label:'观察窗口',value:r=>r.tradingDays+'个交易日'}",
  '   renderRuntimeObservationCoverage(observation),',
  '   renderTaskDeliveryStatus(acceptance.tasks??observation.tasks),',
  "   h('details',{class:'fy-details'},h('summary',{},'逐日缺口与版本分段'),evidence({days:observation.days,versionSegments:observation.versionSegments,criteria:observation.criteria})),",
  "   button('导出版本与运行证据',()=>exportReport(acceptance,'fayo-runtime-acceptance.json'),'secondary'));",
  "    if(!r?.release?.status||!Array.isArray(r.observation?.stages))throw Error('运行记录与请求不一致');",
  "   const response=await ctx.api('/api/research/deep'+(audit?'/acceptance':''),{signal:ctx.signal,timeoutMs:60000});",
  'export function renderDeepResearch(ctx){','async function load(){','function draw(){'
 ])assert.ok(SOURCE.includes(line),line);
 assert.equal((SOURCE.match(/output\.append\(acceptanceReadoutBlock\(observation\)\);/g)||[]).length,1);
 assert.ok(SOURCE.indexOf('output.append(acceptanceReadoutBlock(observation));')>
  SOURCE.indexOf("button('导出版本与运行证据'"),'只读明细块纯追加在既有导出按钮之后');
 assert.doesNotMatch(SOURCE,/innerHTML/);
 assert.match(SOURCE,/if\(choose\.value==='acceptance'\)/);
});

test('WB112-06 只读增量不新增控件、请求、定时器或可操作监听器',t=>{
 dom(t);
 const saved=globalThis.fetch;let fetches=0;
 globalThis.fetch=()=>{fetches++;throw Error('意外的额外请求');};
 t.after(()=>{globalThis.fetch=saved;});
 for(const o of [base(),(()=>{const x=base();delete x.distinctions;return x;})()]){
  const node=acceptanceReadoutBlock(o),nodes=walk(node);
  assert.equal(nodes.filter(n=>['button','input','select','textarea','a','form','iframe','script','img'].includes(n.tagName)).length,0);
  assert.equal(nodes.filter(n=>Object.keys(n.listeners).length).length,0);
  assert.equal(nodes.filter(n=>Object.keys(n.attributes).some(k=>k.startsWith('on'))).length,0);
  assert.ok(!('innerHTML' in node));
 }
 assert.equal(fetches,0,'只读展示不发起额外请求');
});

test('WB112-07 逐项复刻生产者形状：六项区别、四类缺项、三处 scope 与 criteriaHash 同源',()=>{
 assert.ok(PRODUCER.includes("distinctions:{warning:'observation only',queued:'not delivery',delivered:'receipt required',intent:'not an order',submittedOrder:'not a fill',confirmedFill:'original execution evidence only'}"));
 assert.ok(PRODUCER.includes("missingCostEvidence:['electricity-meter-and-tariff','hosting-invoices','authorized-data-invoices','operator-time-and-rate']"));
 assert.ok(PRODUCER.includes("criteriaHash:profileHash"));
 assert.ok(PRODUCER.includes('journalStorage,responseObjective,maintenanceWorkload'));
 for(const [key,value] of DISTINCTIONS){assert.ok(PRODUCER.includes(key+":'"+value+"'"),key);assert.ok(SOURCE.includes("['"+key+"','"+value+"']"),key);}
 for(const term of COSTS)assert.ok(SOURCE.includes("'"+term+"'"),term);
 for(const scope of ['verified-runtime-observation-journal-files-only','five-comparable-local-collector-days',
  'qualified-local-collector-attempts-and-verified-journal-bytes-only']){assert.ok(PRODUCER.includes("scope:'"+scope+"'"),scope);assert.ok(SOURCE.includes("'"+scope+"'"),scope);}
 for(const flag of ['atomicSnapshot:false','wholeDatabaseCertified:false','growthCertified:false',
  'totalCpuTimeCertified:false','totalMaintenanceCostCertified:false','criteriaChanged:false',
  'hostIdentityCertified:false','securityPopulationIdentityCertified:false','externalEndToEndCertified:false'])
  assert.ok(PRODUCER.includes(flag),flag);
 assert.ok(SOURCE.includes('worst-daily-p95-plus-25-percent-rounded-up-100ms-capped-by-existing-criterion'));
});

test('WB112-08 诊断闭包与四名单冻结（显式 V6_BO 根，不使用 cwd）',()=>{
 const manifest=diagnosticImplementationManifest({root:ROOT});
 versions.verifyCurrent(manifest);
 {
   const manifest = versions.historical().diagnostic;
   assert.equal(manifest.files.length,456);
   assert.equal(manifest.fingerprint,'76a314100881122a910b5ebcb36934b4e593bdc7340b5bb0b68292c8a0eaa525');
 }
 assert.equal(manifest.files.some(f=>String(f.path).includes('public/nova/deep-research.js')),false);
 assert.equal(SEEDS.length,26);
 const count=(file,pattern)=>{
  const source=fs.readFileSync(path.join(ROOT,file),'utf8');
  const match=source.match(pattern);assert.ok(match,file);
  return match[1].split(',').filter(x=>x.trim()).length;
 };
 assert.equal(count('src/core/factor-candidate-prereg.js',/const policyFiles=\[([\s\S]*?)\];/),16);
 assert.equal(count('src/core/evolution-diagnostic-version.js',/const SEEDS=Object\.freeze\(\[([\s\S]*?)\]\.sort\(\)\)/),26);
 assert.equal(count('src/core/research-workspace.js',/const files=\[([\s\S]*?)\];/),24);
 assert.equal(count('src/core/signal-rule-manifest.js',/const FILES=Object\.freeze\(\[([\s\S]*?)\]\.sort\(\)\)/),25);
 const s=buildSignalRuleSourceManifest(ROOT);
 assert.equal(s.status,'complete');assert.equal(s.files.length,25);
 assert.ok(s.files.every(f=>f.status==='known'));
 assert.equal(s.files.some(f=>String(f.path).includes('public/nova/deep-research.js')),false);
});

test('深度研究须本人身份。旧权限和单独的可编辑标志不能发起读取',async t=>{
 dom(t);let calls=0;
 for(const options of [{canEdit:true},{role:'view',canEdit:true},
  {role:'edit',canEdit:false},{role:'edit',canEdit:true,readOnlyPreview:true}]){
  const root=renderDeepResearch({...options,api:async()=>{calls++;}});
  const choose=find(root,'select')[0];
  choose.value='acceptance';choose.dispatch('change');
  await tick();
  assert.equal(calls,0);
  assert.ok(find(root,'button').every(b=>b.disabled));
  assert.equal(root.textContent.includes(TITLE),false);
 }
});

test('深度研究在会话丢失后清空旧读数并丢弃迟到结果',async t=>{
 dom(t);
 for(const timing of ['before','after']){
  let calls=0,reply,onState;
  const ctx={role:'edit',canEdit:true,onState(fn){onState=fn;},
   api:()=>{calls++;return new Promise(resolve=>{reply=resolve;});}};
  const root=renderDeepResearch(ctx),choose=find(root,'select')[0];
  choose.value='acceptance';choose.dispatch('change');
  assert.equal(calls,1);
  if(timing==='before')ctx.role=null;
  reply({ok:true,result:{release:{status:'verified-local-manifest'},observation:base(),tasks:[]}});
  await tick();await tick();
  if(timing==='after'){
   assert.ok(root.textContent.includes(TITLE));
   ctx.role='view';onState();
  }
  assert.equal(root.textContent.includes(TITLE),false);
  assert.ok(find(root,'button').every(b=>b.disabled));
  choose.dispatch('change');await tick();
  assert.equal(calls,1);
 }
});
