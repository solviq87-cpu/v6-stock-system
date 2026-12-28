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

test('dated volume uses only six continuous share counts, and binds all affected rule views to one receipt',async()=>{
 const begin=source.indexOf('function validateRuleClose('),end=source.indexOf('function strategies(ctx)',begin);
 const validate=vm.runInNewContext('('+source.slice(begin,end).trim()+')');
 const code='600000',date='2026-12-18',quoteAt=Date.parse(date+'T15:14:00+08:00'),asOf=quoteAt+60000;
 const row={code,tradeDate:date,quoteAt,receivedAt:quoteAt+1000,quoteSource:'tencent',priceBasis:'unadjusted',
  price:11,preClose:10,open:10,low:9,high:11,volume:500,volumeUnit:'lots',turnover:2,quoteMode:'public-live-unverified',
  quoteFreshness:'recent-unverified',canTrade:true};
 const days=['2026-12-11','2026-12-14','2026-12-15','2026-12-16','2026-12-17',date];
 const history={code,src:'tx',frequency:'1d',adjust:'qfq',receivedAt:asOf-20,volumeUnit:'lots',sharesPerLot:100,
  amountUnit:'CNY',amountMethod:'close-times-volume-estimate',
  rows:days.map((d,i)=>({date:d,open:10,high:11,low:9,close:i===5?11:10,volume:[100,200,300,400,500,500][i]}))};
 const session=d=>days.includes(d),compile=require('../src/strategy/research36-observation').compileMarketClose;
 const bar=require('../src/core/stock-measurements').chartSeries(history,{code,session,now:asOf}).rows.at(-1);
 const receipt=require('../src/core/live-fourteen-evidence').marketCloseMeasures(code,history,bar,
  {at:quoteAt+2000,snapshotVersion:'a'.repeat(64),rows:[row]},asOf,session);
 assert.ok(receipt);
 const run=h=>compile(row,receipt,asOf,{history:h,session});
 const result=run(history),data={ok:true,result},e=result.evidence.dailyVolume;
 assert.equal(validate(data,code,date),data);assert.equal(e.value,1.6667);
 const expired=compile(row,receipt,asOf+4*86400000,{history,session});
 assert.ok(expired.evaluations.every(r=>r.status==='insufficient_data'));
 assert.match(expired.evaluations.find(x=>x.id==='price_volume').checks.find(c=>c.field==='volumeRatio').missing,/时效/);
 assert.equal(validate({ok:true,result:expired},code,date).result,expired);
 assert.deepEqual(e.observations.map(v=>v.volumeShares),[10000,20000,30000,40000,50000,50000]);
 const related=result.evaluations.flatMap(x=>x.checks).filter(c=>c.field==='volumeRatio');
 assert.equal(related.length,8);assert.ok(related.every(c=>c.value===e.value&&c.evidence.evidenceId===e.evidenceId));
 assert.ok(!result.derivedFields.includes('ma5Over10'));assert.ok(!result.canNotify&&!result.canTrade&&!result.canTrain);
 assert.match(JSON.stringify((await render(data)).boxes),/1.6667 倍/);
 for(const change of [h=>h.rows.splice(1,1),h=>h.rows[1].date=h.rows[0].date,h=>h.rows[2].suspended=true,
   h=>h.rows[1].source='sina',h=>h.rows[0].code='000586',h=>h.rows[1].volumeUnit='shares',
   h=>h.rows[2].retracted=true,h=>h.rows[0].volume=0,h=>h.rows[0].knownAt=asOf+1,
   h=>h.rows[5].volume++,h=>h.receivedAt++,h=>h.rows[3].corporateAction=true]){
   const h=structuredClone(history);change(h);const r=run(h);
   assert.equal(r.evidence.dailyVolume,null,String(change));assert.ok(r.derivedFields.includes('dailyReturnPct'));
   assert.equal(r.evaluations.find(x=>x.id==='price_volume').status,'insufficient_data');
 }
 for(const change of [v=>v.code='000586',v=>v.historyReceivedAt++,v=>v.quoteRecordId='other',v=>v.evidenceId='other',
   v=>v.unit='lots',v=>v.observations.pop(),v=>v.observations[0].volumeShares+=100,v=>v.observations[0].date='2026-12-15',v=>v.value=0]){
   const d=structuredClone(data);change(d.result.evidence.dailyVolume);assert.throws(()=>validate(d,code,date),/不一致/);
 }
 const historical={...row,canTrade:false,canNotify:false,baseAnalysisAllowed:true,quoteFreshness:'stale',quoteMissingReason:'stale'};
 const batch={rows:[historical],at:quoteAt+20742};
 const {snapshotVersionOf}=require('../src/server/market-snapshot-runtime');
 batch.snapshotVersion=snapshotVersionOf(batch);
 const measures=require('../src/core/live-fourteen-evidence').marketCloseMeasures;
 const archived=measures(code,history,bar,batch,asOf,session);
 const inspect=(b=batch,a=archived,h=history)=>compile(historical,a,asOf,{history:h,session,batch:b});
 assert.equal(compile(historical,archived,asOf,{history,session}),null);
 const closed=inspect();
 assert.equal(closed.evidence.publication.ageMs,20742);
 assert.equal(closed.evidence.publication.instantAtPublication,'stale');
 assert.equal(closed.evidence.dailyVolume.value,1.6667);
 assert.equal(closed.canNotify||closed.canTrade||closed.canTrain,false);
 assert.equal(historical.quoteFreshness,'stale');
 assert.equal(require('../src/core/quote-observation-view').quoteSourceAllowsUse(historical),false);
 const report={ok:true,result:closed};
 assert.equal(validate(report,code,date),report);
 assert.match(JSON.stringify((await render(report)).boxes),/20.742 秒/);
 for(const b of [{...batch,at:batch.at+1},{...batch,rows:[]},{...batch,rows:[historical,historical]},
   {...batch,snapshotVersion:'a'.repeat(64)},{...batch,conflict:true}])assert.equal(inspect(b),null);
 for(const edit of [{turnoverStatus:'consistent',turnover:55},{volumeShares:0},{receivedAt:quoteAt},
    {publishedAt:quoteAt+5000},{snapshotVersion:'f'.repeat(64)}])assert.equal(inspect(batch,{...archived,...edit}),null);
 const changed=structuredClone(history);
 changed.rows.at(-1).close=9;
 assert.equal(inspect(batch,archived,changed),null);
 for(const edit of [r=>r.evidence.publication.ageMs--,r=>r.evidence.publication.canTrade=true,
   r=>r.evidence.publication.instantAtPublication='recent-unverified',r=>delete r.evidence.publication,
   r=>r.evidence.publishedAt++,r=>r.evidence.historyReceivedAt++,r=>r.matched++,
   r=>r.evaluations.flatMap(x=>x.checks).find(c=>c.field==='dailyReturnPct').value++,
   r=>r.evaluations.flatMap(x=>x.checks).find(c=>c.field==='dailyReturnPct').pass=false]){
    const bad=structuredClone(report);edit(bad.result);assert.throws(()=>validate(bad,code,date),/不一致/);
 }
 // Same receipt ID, altered OHLC, same batch clock. The original digest must fail.
 const saved=historical.high;historical.high++;
 assert.equal(inspect(),null);historical.high=saved;
 for(const age of [600000,600001]){
  const late={rows:[historical],at:quoteAt+age};late.snapshotVersion=snapshotVersionOf(late);
  const m=measures(code,history,bar,late,late.at,session);
  assert.equal(!!compile(historical,m,late.at,{history,session,batch:late}),age===600000);
 }
 const mismatch=structuredClone(data);
 mismatch.result.evaluations.flatMap(x=>x.checks).find(c=>c.field==='volumeRatio').evidence.evidenceId=result.quoteRecordId;
 assert.throws(()=>validate(mismatch,code,date),/不一致/);
});

test('C29 keeps the preview read only and hands off to an empty editor without a selection or credential',()=>{
 const start=source.indexOf('function strategies(ctx)'),end=source.indexOf("  const factors=importEvidence(",start);
 assert.ok(start>0&&end>start);
 function mount(readOnlyPreview,canEdit){
  const links=[],actions=[],files=[];
  const node=()=>({append(){},insertBefore(){}});
  const ctx={readOnlyPreview,canEdit,state:{snapshotDay:'20261218'},stock:{code:'300470'}};
  const context={ctx,location:{hash:'#/lab/strategies?focus=strategy36',search:'?token=private'},
   symbolInput:node,input:node,field:node,n(tag){const el=node();if(tag==='a')links.push(el);return el;},
   importEvidence(){const element=node();files.push(element);return {element};},
   workbench(){return {body:node(),actions:node(),action:name=>actions.push(name)};},
   requestAnimationFrame:cb=>cb()};
  vm.runInNewContext(source.slice(start,end)+'}\nstrategies(ctx)',context);
  return {links,actions,opened:!!files[1].open};
 }
 for(const editor of [true,false]){
  const x=mount(true,editor);
  assert.equal(x.links.length,editor?1:0);
  if(editor){
   assert.equal(x.links[0].href,'/nova/index.html#/lab/strategies?focus=strategy36');
   assert.equal(x.links[0].referrerPolicy,'no-referrer');
   assert.ok(x.actions.includes('核对深市换手证据'));
  }
  assert.ok(!x.actions.includes('检验导入证据')&&!x.actions.includes('采集并检验所选股票'));
  assert.ok(!x.opened);
 }
 const actual=mount(false,true);
 assert.ok(actual.opened&&actual.actions.includes('检验导入证据')&&actual.actions.includes('采集并检验所选股票'));
 assert.equal(actual.links.length,0);
 assert.ok(!mount(false,false).opened);
});
