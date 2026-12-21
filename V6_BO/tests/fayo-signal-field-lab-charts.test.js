'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const comparison=import('../public/nova/strategy-comparison-view.mjs'),holding=import('../public/nova/holding-period-view.mjs');
const systems=['fourteen','bazi','gpt','python'].map((id,i)=>({id,status:i===3?'no-buy-fills':'paper-estimate',paperReturnPct:[-2,4,0,99][i],paperDrawdownPct:[3,6,0,99][i]}));
function period(){return {status:'unsettled-paper-estimate',holdDays:5,buyFills:1,evidenceFingerprint:'a'.repeat(64),markedAccountReturnPct:5,drawdownPct:20,report:{orders:[{side:'buy',status:'filled'}],cashFlows:[{kind:'initial'},{kind:'buy'}],metrics:{initialCash:100,finalEquity:105,returnPct:5,maxDrawdownPct:20},equity:[{day:27,cash:50,marketValue:50,value:100,unpriced:[]},{day:28,cash:50,marketValue:30,value:80,unpriced:[]},{day:29,cash:50,marketValue:55,value:105,unpriced:[]}]}};}
test('signed bars use one same-report scale and preserve original order and known zero',async()=>{const {projectPaperComparisonBars:f}=await comparison;const before=JSON.stringify(systems),r=f(systems,true);assert.deepEqual(r.rows.map(x=>x.id),systems.map(x=>x.id));assert.deepEqual(r.rows.map(x=>x.returnWidth),[50,100,0,null]);assert.deepEqual(r.rows.map(x=>x.drawdownWidth),[50,100,0,null]);assert.equal(JSON.stringify(systems),before);});
test('comparison missing identity or duplicate systems does not fabricate bars',async()=>{const {projectPaperComparisonBars:f}=await comparison;assert.equal(f(systems,false),null);assert.equal(f([systems[0],...systems.slice(0,3)],true),null);const r=f(systems.map(s=>({...s,paperDrawdownPct:-1})),true);assert.ok(r.rows.every(x=>x.dd===null));});
test('original ledger path preserves all observed day indices and computes original drawdown',async()=>{const {projectHoldingEquityPath:f}=await holding;const p=period(),before=JSON.stringify(p),r=f(p,100);assert.deepEqual(r.points.map(x=>[x.day,x.value]),[[27,100],[28,80],[29,105]]);assert.ok(Math.abs(r.points[1].drawdownPct-20)<1e-9);assert.equal(r.maxDrawdownPct,20);assert.equal(JSON.stringify(p),before);});
test('missing, discontinuous, unpriced or inconsistent ledger is not drawn',async()=>{const {projectHoldingEquityPath:f}=await holding;for(const mutate of [p=>p.report.equity[1].day++,p=>p.report.equity[1].unpriced=['600001'],p=>p.report.equity[1].value=81,p=>p.report.equity.pop(),p=>p.report.metrics.maxDrawdownPct=0,p=>p.report.cashFlows.push({kind:'deposit'}),p=>p.report.equity=null]){const p=period();mutate(p);assert.equal(f(p,100),null);}});
test('no buy fills, wrong cash basis, missing fingerprint or contradictory summary do not produce curves',async()=>{const {projectHoldingEquityPath:f}=await holding;for(const mutate of [p=>p.status='no-buy-fills',p=>p.buyFills=0,p=>p.evidenceFingerprint=null,p=>p.markedAccountReturnPct=99,p=>p.report.orders=[]]){const p=period();mutate(p);assert.equal(f(p,100),null);}assert.equal(f(period(),200),null);});
 test('all missing metrics have unknown scales, not zero scales',async()=>{const {projectPaperComparisonBars:f}=await comparison;const r=f(systems.map(s=>({...s,status:'not-evaluated'})),true);assert.equal(r.maxReturn,null);assert.equal(r.maxDrawdown,null);assert.ok(r.rows.every(x=>x.returnWidth===null&&x.drawdownWidth===null));const z=f(systems.map(s=>({...s,status:'paper-estimate',paperReturnPct:0,paperDrawdownPct:0})),true);assert.equal(z.maxReturn,0);assert.equal(z.maxDrawdown,0);});
test('largest decline tracks original peak, trough and recovery only within the aligned calendar',async()=>{
 const {projectHoldingEquityPath:f,describeEpisode}=await holding;
 const p=period(),path=f(p,100);
 const sessionDates=Array.from({length:30},(_,i)=>new Date(Date.UTC(2025,0,i+1)).toISOString().slice(0,10));
 const data={sessionDates,dataset:{barsPerStock:30,firstDate:sessionDates[0],lastDate:sessionDates.at(-1)}};
 assert.equal(describeEpisode(path,data),'峰值 2025-01-28 · 谷底 2025-01-29 · 收复 2025-01-30');
 sessionDates.pop();
 assert.equal(describeEpisode(path,data),'峰值 日序 27 · 谷底 日序 28 · 收复 日序 29');
 p.report.equity.pop();p.report.metrics.finalEquity=80;
 p.markedAccountReturnPct=p.report.metrics.returnPct=-20;
 assert.match(describeEpisode(f(p,100),{}),/期末尚未收复/);
});
