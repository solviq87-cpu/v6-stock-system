'use strict';
// Isolated declared disclosures; not real macro releases or approved strategy inputs.
const test=require('node:test'),assert=require('node:assert/strict');
const M=require('../src/core/fayo-policy-macro-study');
const D=require('../src/core/deep-research-evidence');
const ts=s=>Date.parse(s+'+08:00');
let sequence=0;
function sample(metric,start,end,value,published){
 const i=++sequence,newsRef=i.toString(16).padStart(64,'0');
 return {record:{id:'macro-'+i,revision:1,source:'declared-publisher',kind:'actual',newsRef,metric,series:metric,scope:'CN',periodStart:start,periodEnd:end,methodVersion:'v1',unit:'pct',value,
  inputOrigin:'explicit-private-import',archiveHash:(1000+i).toString(16).padStart(64,'0'),recordedAt:published+1000},
 news:{eventHash:newsRef,sequence:i,recordedAt:published+500,evidence:{source:'declared-publisher',eventId:'event-'+i,kind:'original',url:'https://example.org/macro/'+i,body:'隔离披露声明',bodyScope:'declared-body',publishedAt:published,receivedAt:published+200}}};
}
function monthly(){return ['economic-growth','credit-growth'].flatMap((metric,i)=>[
 sample(metric,'2026-01-01','2026-01-31',i?9:4,ts('2026-02-04T12:00:00')),
 sample(metric,'2026-02-01','2026-02-28',i?8:5,ts('2026-03-04T12:00:00'))]);}
const input=rows=>[rows.map(x=>x.record),rows.map(x=>x.news)];
const run=(rows,asOf)=>M.macroStudy(...input(rows),{asOf});
test('F39.4 actual module68 consumes bounded fresh slow-frequency background without granting production use',()=>{
 const rows=monthly(),now=ts('2026-03-05T12:00:00'),[macroEvidence,newsJournalRows]=input(rows);
 const r=D.buildDeepResearchEvidence({macroEvidence,newsJournalRows},{asOf:now}).modules[68].macroStudy;
 assert.equal(r.currentResearchContext.status,'eligible-background-observation');
 assert.equal(r.currentResearchContext.pairs[0].classification,'conflicting-directions');
 assert.equal(r.currentResearchContext.purpose,'slow-frequency-research-background');
 assert.equal(r.currentResearchContext.policyVersion,'macro-background-one-observed-period-v1');
 assert.equal(r.currentResearchContext.rows[0].observedPeriodMonths,1);
 assert.equal(r.currentResearchContext.rows[0].validUntil,ts('2026-04-04T12:00:00'));
 assert.equal(r.currentResearchContext.rows[0].officialNextReleaseAt,null);
 assert.equal(r.currentResearchContext.realtimeFlow,false);
 assert.equal(r.currentResearchContext.productionUseApproved,false);
 assert.equal(r.canTrade,false);assert.equal(r.productionWeightsChanged,false);
});
test('F39.4 expiry removes current purpose but preserves original historical values and direction pairs',()=>{
 const rows=monthly(),fresh=run(rows,ts('2026-03-05T12:00:00')),expired=run(rows,ts('2026-08-30T12:00:00'));
 assert.deepEqual(expired.changes,fresh.changes);
 assert.deepEqual(expired.creditEconomicState,fresh.creditEconomicState);
 assert.equal(expired.currentResearchContext.status,'unknown');
 assert.equal(expired.currentResearchContext.pairs.length,0);
 assert.equal(expired.currentResearchContext.rows.every(r=>r.status==='expired-for-current-background'),true);
});
test('F39.4 the exact research deadline expires and refreshing the report cannot renew it',()=>{
 const rows=monthly(),deadline=ts('2026-04-04T12:00:00');
 assert.equal(run(rows,deadline-1).currentResearchContext.status,'eligible-background-observation');
 assert.equal(run(rows,deadline).currentResearchContext.status,'unknown');
 assert.equal(run(rows,deadline+86400000).currentResearchContext.rows[0].validUntil,deadline);
});
test('F39.4 later source revision and late private import do not restart the original publication budget',()=>{
 const rows=monthly(),original=rows[1],published=ts('2026-03-20T12:00:00'),revision=sample('economic-growth','2026-02-01','2026-02-28',6,published);
 Object.assign(revision.record,{id:original.record.id,revision:2});
 Object.assign(revision.news.evidence,{eventId:original.news.evidence.eventId,kind:'revised',publishedAt:original.news.evidence.publishedAt,revisedAt:published});
 const r=run([...rows,revision],ts('2026-04-05T12:00:00'));
 assert.equal(r.changes.find(x=>x.metric==='economic-growth').currentValue,6);
 assert.equal(r.currentResearchContext.rows.find(x=>x.metric==='economic-growth').validUntil,ts('2026-04-04T12:00:00'));
 assert.equal(r.currentResearchContext.status,'unknown');
 const late=monthly();late.forEach(x=>x.record.recordedAt=ts('2026-05-01T12:00:00'));
 assert.equal(run(late,ts('2026-05-02T12:00:00')).currentResearchContext.status,'unknown');
});
test('F39.4 unavailable original publication, unsupported observed cadence and non-macro balances stay unknown',()=>{
 const rows=monthly();delete rows[1].news.evidence.publishedAt;
 assert.equal(run(rows,ts('2026-03-05T12:00:00')).currentResearchContext.status,'unknown');
 const odd=['economic-growth','credit-growth'].flatMap((metric,i)=>[
 sample(metric,'2026-01-01','2026-01-15',i?9:4,ts('2026-01-16T12:00:00')),
 sample(metric,'2026-01-16','2026-01-30',i?8:5,ts('2026-01-31T12:00:00'))]);
 const r=run(odd,ts('2026-02-01T12:00:00'));
 assert.equal(r.currentResearchContext.status,'unknown');
 assert.equal(r.currentResearchContext.rows.every(x=>x.status==='unknown-observed-frequency'),true);
 const balance=sample('margin-balance','2026-02-27','2026-02-27',100,ts('2026-03-03T12:00:00'));balance.record.unit='CNY';
 assert.equal(run([balance],ts('2026-03-04T12:00:00')).currentResearchContext.rows.length,0);
});
test('F39.4 quarterly observation sets a research budget without inventing its next official release',()=>{
 const rows=['economic-growth','credit-growth'].flatMap((metric,i)=>[
 sample(metric,'2025-07-01','2025-09-30',i?9:4,ts('2025-10-20T12:00:00')),
 sample(metric,'2025-10-01','2025-12-31',i?8:5,ts('2026-01-31T12:00:00'))]);
 const r=run(rows,ts('2026-02-01T12:00:00'));
 assert.equal(r.currentResearchContext.status,'eligible-background-observation');
 assert.equal(r.currentResearchContext.rows[0].observedPeriodMonths,3);
 assert.equal(r.currentResearchContext.rows[0].validUntil,ts('2026-04-30T12:00:00'));
 assert.equal(r.currentResearchContext.rows[0].officialNextReleaseAt,null);
});
test('F39.4 source withdrawal and future new periods cannot silently preserve current context',()=>{
 const rows=monthly(),withdrawn=JSON.parse(JSON.stringify(rows[1].news));withdrawn.eventHash='f'.repeat(64);withdrawn.sequence=++sequence;withdrawn.recordedAt=ts('2026-03-06T12:00:00');Object.assign(withdrawn.evidence,{kind:'retracted',revisedAt:withdrawn.recordedAt-500,receivedAt:withdrawn.recordedAt-100});
 const [records,news]=input(rows),r=M.macroStudy(records,[...news,withdrawn],{asOf:ts('2026-03-07T12:00:00')});
 assert.equal(r.currentResearchContext.status,'unknown');assert.equal(r.currentResearchContext.pairs.length,0);
 const future=sample('economic-growth','2026-03-01','2026-03-31',7,ts('2026-04-04T12:00:00'));
 assert.deepEqual(run([...rows,future],ts('2026-03-05T12:00:00')),run(rows,ts('2026-03-05T12:00:00')));
});
test('F39.4 empty and over-budget inputs produce bounded unknown current use without scheduling or writing',()=>{
 const rows=monthly(),before=JSON.stringify(rows),r=run(rows,ts('2026-03-05T12:00:00'));
 assert.equal(r.currentResearchContext.updateTrigger,'new-compatible-archived-release-or-revision');
 assert.equal(r.currentResearchContext.fetchOrScheduleStarted,false);assert.equal(JSON.stringify(rows),before);
 assert.equal(run([],ts('2026-03-05T12:00:00')).currentResearchContext.status,'unknown');
 const huge=M.macroStudy(Array(501).fill(rows[0].record),rows.map(x=>x.news),{asOf:ts('2026-03-05T12:00:00')});
 assert.equal(huge.status,'research-budget-exceeded');assert.equal(huge.currentResearchContext.status,'unknown');assert.equal(huge.currentResearchContext.rows.length,0);
});
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const displaySource=fs.readFileSync(process.env.FAYO_MACRO_DISPLAY_SOURCE||path.resolve(__dirname,'../public/nova/deep-research.js'),'utf8');
function show(study){
 assert.match(displaySource,/function renderMacroCurrentContext\(/,'original current-purpose presentation was not connected');
 const prefix=displaySource.split('export function renderDeepResearch')[0].replace(/^import .*$/gm,'').replace(/export function /g,'function ');
 const flat=x=>x.flat(Infinity).filter(v=>v!==null&&v!==undefined);
 const h=(tag,attrs,...children)=>({tag,textContent:flat(children).map(x=>typeof x==='object'?x.textContent:String(x)).join('')});
 const scope={study,h,section:(title,subtitle,...children)=>h('section',{},title,subtitle,...children),note:x=>h('p',{},x),empty:x=>h('p',{},x),
  table:(columns,rows)=>h('table',{},...rows.map(r=>h('tr',{},...columns.map(c=>h('td',{},c.value(r)))))),
  format:x=>String(x),dateTime:x=>Number.isSafeInteger(x)?new Date(x).toISOString():'未知'};
 vm.runInNewContext(prefix+'\nglobalThis.rendered=renderMacroCurrentContext(study);',scope);
 return scope.rendered.textContent;
}
test('F39.4 original module68 display consumes the filtered current context and identifies historical evidence separately',()=>{
 const r=run(monthly(),ts('2026-03-05T12:00:00')),before=JSON.stringify(r),text=show(r);
 assert.match(text,/预算内背景观察，外部真实性待核/);assert.match(text,/经济观察|增加/);assert.match(text,/减少/);
 assert.match(text,/2026-04-04T04:00:00.000Z/);assert.equal(JSON.stringify(r),before);
 assert.match(displaySource,/renderMacroCurrentContext\(data\?\.macroStudy\)/);
 assert.match(displaySource,/历史宏观、事前预期与原始研究证据/);
});
test('F39.4 expired display reads zero current pairs even though historical directions and values remain',()=>{
 const r=run(monthly(),ts('2026-08-30T12:00:00'));
 assert.equal(r.creditEconomicState.pairs.length,1);assert.equal(r.creditEconomicState.currentAssessment,false);
 const text=show(r);assert.match(text,/未知：缺少完整依据或研究预算已到期/);assert.match(text,/当前可用方向对照0/);assert.doesNotMatch(text,/CN · 2026-02-28/);
});
test('F39.4 legacy reports without temporal policy cannot refill current background from historical conclusions',()=>{
 const r=run(monthly(),ts('2026-03-05T12:00:00'));delete r.currentResearchContext;
 const text=show(r);assert.match(text,/当前背景保持未知/);assert.doesNotMatch(text,/CN · 2026-02-28/);
});
test('F39.4 a revision claiming publication before its actual period ended cannot become current context',()=>{
 const rows=monthly(),old=rows[1],revised=sample('economic-growth','2026-02-01','2026-02-28',6,ts('2026-03-05T12:00:00'));
 Object.assign(revised.record,{id:old.record.id,revision:2});Object.assign(revised.news.evidence,{eventId:old.news.evidence.eventId,kind:'revised',publishedAt:ts('2026-02-20T12:00:00'),revisedAt:ts('2026-03-05T12:00:00')});
 const r=run([...rows,revised],ts('2026-03-06T12:00:00'));
 assert.equal(r.currentResearchContext.rows.find(x=>x.metric==='economic-growth').status,'unknown-source-time');assert.equal(r.currentResearchContext.status,'unknown');
});
