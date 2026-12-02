'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../public/nova/research.js'),'utf8');
const original=source.slice(source.indexOf('function renderReport('),source.indexOf('\nfunction workbench('));
function render(result){
 const boxes=[],evidence=[],nodes=[],metrics=[],buttons=[],downloads=[],events=[];
 const node=(...values)=>{const out={values,append(...children){this.values.push(...children);}};nodes.push(out);return out;};
 const c=vm.createContext({Object,Array,Number,Set,labels:{},arr:x=>Array.isArray(x)?x:[],clock:String,val:x=>x??'未知',finite:Number.isFinite,
  n:node,box:(...x)=>{boxes.push(x);events.push({kind:'box',label:x[0]});return node(...x);},facts:node,metrics:x=>{metrics.push(x);events.push({kind:'metrics'});return node(x);},toolbar:node,
  btn:(label,click)=>{buttons.push({label,click});return node(label);},download:(...x)=>downloads.push(x),
  readingLayer:x=>x,professionalDetail:node,evidenceTree:x=>{evidence.push(x);return node(x);},empty:node,
  marketExpansionView:()=>null,turnoverCrowdingView:()=>null});
 vm.runInContext(original,c);c.renderReport(result,{});return {boxes,evidence,metrics,buttons,downloads,events};
}
test('native report preserves captured stock, original evidence and its nested 36-rule observation together',()=>{
 const observation={stock:{symbol:'600000',name:'captured',bars:[{date:'2026-12-01'}]},research36:{status:'insufficient-evidence',matched:0},history:{rawHash:'original-history'},evidenceBundle:{hash:'original-bundle'},canTrade:false};
 const before=JSON.stringify(observation),r=render({result:observation});
 assert.ok(r.boxes.some(x=>x[0]==='captured 600000'));assert.ok(r.boxes.some(x=>x[0]==='36项规则观察'));
 assert.ok(r.evidence.some(x=>x.history?.rawHash==='original-history'&&x.evidenceBundle?.hash==='original-bundle'&&x.canTrade===false));
 assert.equal(r.buttons.filter(x=>x.label==='导出本次证据').length,1);
 r.buttons.find(x=>x.label==='导出本次证据').click();assert.equal(r.downloads[0][1],observation);
 assert.equal(JSON.stringify(observation),before);
});
test('native report retains rules-only compatibility and bounds nested rule presentation',()=>{
 assert.ok(render({result:{research36:{status:'unknown',matched:0}}}).evidence.some(x=>x.matched===0));
 const r=render({result:{stock:{symbol:'600000'},research36:{research36:{research36:{status:'unknown'}}}}});
 assert.equal(r.boxes.filter(x=>x[0]==='36项规则观察').length,1);
});
test('native report distinguishes per-stock factor records from scalar observations without inventing missing values',()=>{
 const values={roc5:null,volumeRatio20:null};const r=render({result:{observations:[{symbol:'600000',status:'unavailable',values}]}});
 assert.equal(r.metrics.length,0);assert.ok(r.boxes.some(x=>x[0]==='逐股因子观察'));
 assert.ok(r.evidence.some(x=>Array.isArray(x)&&x[0].symbol==='600000'&&x[0].values===values));
 const scalar=render({result:{observations:[{name:'真实零值',value:0,unit:'%'},{name:'未知值',value:null}]}});
 assert.equal(scalar.metrics[0][0][1],'0 %');assert.equal(scalar.metrics[0][1][1],'未知');
});
test('executed native report presents the original blocked release gate before scalar and research metrics',()=>{
 const gate={allowed:false,blockers:['既有风险拦截']};
 const r=render({result:{releaseGate:gate,observations:[{name:'观察数',value:0,unit:'条'}]}});
 const before=r.events.findIndex(x=>x.kind==='box'&&x.label==='研究门禁'),after=r.events.findIndex(x=>x.kind==='metrics');
 assert.ok(before>=0&&after>=0&&before<after);assert.ok(r.evidence.includes(gate));
});
