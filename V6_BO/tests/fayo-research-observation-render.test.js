'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../public/nova/research.js'),'utf8');
const coverageSource=fs.readFileSync(path.join(__dirname,'../public/nova/strategy-comparison-view.mjs'),'utf8');
const original=source.slice(source.indexOf('const number=value'),source.indexOf('const clock=value'))+source.slice(source.indexOf('function renderReport('),source.indexOf('\nfunction workbench('));
async function render(result){
 const {projectSixPatternReadout}=await import('../public/nova/native-pattern-readout.mjs');
 const boxes=[],evidence=[],nodes=[],metrics=[],buttons=[],downloads=[],events=[],tables=[];
 const node=(...values)=>{const out={values,append(...children){this.values.push(...children);}};nodes.push(out);return out;};
 const append=(parent,...children)=>{parent.append(...children.flat(Infinity).filter(x=>x!=null));return parent;};
 const dataTable=(columns,rows)=>{const table={headers:Array.from(columns,([label])=>label),cells:Array.from(rows,row=>Array.from(columns,([,get])=>get(row)))};tables.push(table);return node(table);};
 // Execute the actual imported coverage helper with the same isolated DOM factory.
 const coverage=vm.createContext({h:node});
 for(const name of ['evidenceCoverage','evidenceCoverageMeter']){
  const start=coverageSource.indexOf('export function '+name+'(');
  const end=coverageSource.indexOf('\n}',start)+2;
  assert.ok(start>=0&&end>start,'coverage helper must be present in native source: '+name);
  vm.runInContext(coverageSource.slice(start,end).replace(/^export /,''),coverage);
 }
 const c=vm.createContext({Object,Array,Number,Set,projectSixPatternReadout,evidenceCoverageMeter:coverage.evidenceCoverageMeter,append,dataTable,labels:{},arr:x=>Array.isArray(x)?x:[],clock:String,val:x=>x??'未知',finite:Number.isFinite,
  n:node,box:(...x)=>{boxes.push(x);events.push({kind:'box',label:x[0]});return node(...x);},facts:node,metrics:x=>{metrics.push(x);events.push({kind:'metrics'});return node(x);},toolbar:node,
  btn:(label,click)=>{buttons.push({label,click});return node(label);},download:(...x)=>downloads.push(x),
  readingLayer:x=>x,detail:node,professionalDetail:node,evidenceTree:x=>{evidence.push(x);return node(x);},empty:node,
  marketExpansionView:()=>null,turnoverCrowdingView:()=>null});
 vm.runInContext(original,c);c.renderReport(result,{});return {boxes,evidence,metrics,buttons,downloads,events,tables};
}
test('native report preserves captured stock, original evidence and its nested 36-rule observation together',async()=>{
 const observation={stock:{symbol:'600000',name:'captured',bars:[{date:'2026-12-01'}]},research36:{status:'insufficient-evidence',matched:0},history:{rawHash:'original-history'},evidenceBundle:{hash:'original-bundle'},canTrade:false};
 const before=JSON.stringify(observation),r=await render({result:observation});
 assert.ok(r.boxes.some(x=>x[0]==='captured 600000'));assert.ok(r.boxes.some(x=>x[0]==='36项规则观察'));
 assert.ok(r.evidence.some(x=>x.history?.rawHash==='original-history'&&x.evidenceBundle?.hash==='original-bundle'&&x.canTrade===false));
 assert.equal(r.buttons.filter(x=>x.label==='导出本次证据').length,1);
 r.buttons.find(x=>x.label==='导出本次证据').click();assert.equal(r.downloads[0][1],observation);
 assert.equal(JSON.stringify(observation),before);
});
test('native report retains rules-only compatibility and bounds nested rule presentation',async()=>{
 assert.ok((await render({result:{research36:{status:'unknown',matched:0}}})).evidence.some(x=>x.matched===0));
 const r=await render({result:{stock:{symbol:'600000'},research36:{research36:{research36:{status:'unknown'}}}}});
 assert.equal(r.boxes.filter(x=>x[0]==='36项规则观察').length,1);
});
test('native report distinguishes per-stock factor records from scalar observations without inventing missing values',async()=>{
 const values={roc5:null,volumeRatio20:null};const r=await render({result:{observations:[{symbol:'600000',status:'unavailable',values}]}});
 assert.equal(r.metrics.length,0);assert.ok(r.boxes.some(x=>x[0]==='逐股因子观察'));
 assert.ok(r.evidence.some(x=>Array.isArray(x)&&x[0].symbol==='600000'&&x[0].values===values));
 const scalar=await render({result:{observations:[{name:'真实零值',value:0,unit:'%'},{name:'未知值',value:null}]}});
 assert.equal(scalar.metrics[0][0][1],'0 %');assert.equal(scalar.metrics[0][1][1],'未知');
});
test('executed native report presents the original blocked release gate before scalar and research metrics',async()=>{
 const gate={allowed:false,blockers:['既有风险拦截']};
 const r=await render({result:{releaseGate:gate,observations:[{name:'观察数',value:0,unit:'条'}]}});
 const before=r.events.findIndex(x=>x.kind==='box'&&x.label==='研究门禁'),after=r.events.findIndex(x=>x.kind==='metrics');
 assert.ok(before>=0&&after>=0&&before<after);assert.ok(r.evidence.includes(gate));
});

function patternFixture(){
 const {evaluateOne}=require('../myrules');
 const {projectNativeTechnicalPatterns}=require('../src/core/native-technical-pattern-evidence');
 const day='2026-11-20',symbol='600001';
 const rows=Array.from({length:90},(_,i)=>({date:new Date(Date.parse(day+'T00:00:00Z')-(89-i)*86400000).toISOString().slice(0,10),open:10,close:10,high:10.2,low:9.9,volume:100,pct:0,amount:1000}));
 Object.assign(rows.at(-1),{close:11,high:11,volume:180,pct:10});
 const input={stock:{code:symbol,name:'研究测试样本',price:11,floatCap:100e8},rows};
 const {patternEvidence}=evaluateOne(input,undefined,{includePatternEvidence:true});
 const technicalPatternEvidence=projectNativeTechnicalPatterns(input);
 return {mode:'independent-research',rankingModified:false,systems:{fourteen:{available:true,patternEvidence,technicalPatternEvidence}}};
}
test('native report renders all six original pattern rows, real threshold text and unchanged export',async()=>{
 const report=patternFixture(),before=JSON.stringify(report),r=await render({result:report});
 assert.equal(r.boxes.filter(x=>x[0]==='六类形态 · 原因子实值与条件阈值').length,1);
 assert.equal(r.tables.length,1);
 assert.deepEqual(r.tables[0].headers,['形态 / 原口径','原条件状态','输入窗口','原观测值','原条件阈值']);
 const rows=r.tables[0].cells;
 assert.equal(rows.length,6);
 assert.equal(rows[1][1],'原条件命中');
 assert.match(rows[1][3],/量比（倍） 1\.8/);
 assert.match(rows[1][4],/量比至少（倍） 1\.8/);
 assert.ok(rows.every(row=>row.length===5&&row.every(value=>value!==null&&value!==undefined)));
 r.buttons.find(x=>x.label==='导出本次证据').click();
 assert.equal(r.downloads[0][1],report);assert.equal(JSON.stringify(report),before);
});
test('invalid six-pattern receipt renders uncertainty without a stale pattern table',async()=>{
 const report=patternFixture();
 report.systems.fourteen.technicalPatternEvidence.verifiedLive=true;
 const r=await render({result:report});
 assert.equal(r.tables.length,0);
 assert.ok(r.boxes.some(x=>x[0]==='六类形态 · 待核验'));
 assert.ok(!r.boxes.some(x=>x[0]==='六类形态 · 原因子实值与条件阈值'));
 const old=await render({result:{stock:{symbol:'600001'},systems:[{label:'原策略',known:0,total:14,status:'unknown'}]}});
 assert.equal(old.tables.length,0);
 assert.ok(!old.boxes.some(x=>String(x[0]).startsWith('六类形态')));
 const coverageBox=old.boxes.find(x=>x[0]==='原策略');
 assert.ok(coverageBox,'original strategy report must remain visible');
 assert.match(JSON.stringify(coverageBox),/0 \/ 14 项有记录/);
 assert.match(JSON.stringify(coverageBox),/width:0\.000%/);
});

test('dated close in the isolated research workbench binds the stock, session, 36 distinct rules and evidence',async()=>{
 const begin=source.indexOf('function validateRuleClose('),end=source.indexOf('function strategies(ctx)',begin);
 assert.ok(begin>0&&end>begin);
 const validate=vm.runInNewContext('('+source.slice(begin,end).trim()+')');
 const code='600000',date='2026-12-18',quoteAt=Date.parse(date+'T15:12:00+08:00'),receivedAt=quoteAt+1000,asOf=quoteAt+5000;
 const row={code,tradeDate:date,quoteAt,receivedAt,quoteSource:'tencent',priceBasis:'unadjusted',price:10,low:9,high:11,
  preClose:10,turnover:0,quoteMode:'public-live-unverified',quoteFreshness:'recent-unverified',canTrade:true};
 const receipt={...row,quoteRecordId:require('../src/core/quote-observation-view').quoteRecordId(row),
  source:'tencent',publishedAt:asOf-1,historyReceivedAt:asOf-2,availableAt:asOf-1,checkedAt:asOf,
  turnoverStatus:'consistent',turnoverUnit:'percent',snapshotVersion:'b'.repeat(64),scope:'market-close',
  retrospective:true,canNotify:false,canTrade:false,canTrain:false};
 const result=require('../src/strategy/research36-observation').compileMarketClose(row,receipt,asOf);
 const data={ok:true,result};assert.equal(validate(data,code,date),data);
 const v=await render(data),close=v.boxes.find(x=>x[0]===code+' · '+date+' 收盘复核');
 assert.ok(close);assert.match(JSON.stringify(close),/0%/);assert.match(JSON.stringify(close),/未复权/);
 const mutate=edit=>{const x=structuredClone(data);edit(x.result);assert.throws(()=>validate(x,code,date),/不一致/);};
 for(const edit of [r=>r.code='000586',r=>r.tradeDate='2026-12-17',r=>r.canTrain=true,
   r=>r.evidence.receivedAt=asOf+3000,r=>r.evidence.observedThrough='2026-12-17',r=>r.evaluations.pop(),
   r=>r.evaluations[1].id=r.evaluations[0].id,r=>r.evaluations[0].status='not_matched',
   r=>r.evaluations.find(x=>x.id==='turnover').checks[0].evidence.evidenceId='other'])mutate(edit);
});
