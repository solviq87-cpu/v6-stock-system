'use strict';
// Only the temporary watch policy is authored here. All prices, clocks and
// public records come from one captured market session. No external send.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {watchConditionAlert}=require('../src/core/watch-condition-alert');
const {createFastStockWatch}=require('../src/core/fast-stock-watch');
const {createOpportunityRadar}=require('../src/server/opportunity-radar');
const {createProductionSignalEvidence}=require('../src/core/signal-evidence-chain');
const {appendEvidence}=require('../src/core/production-signal-journal');
const {quoteUseEligibility}=require('../src/core/quote-observation-view');
const {snapshotVersionOf}=require('../src/server/market-snapshot-runtime');
const source=process.argv[2],dest=process.argv[3],day='2026-12-21';
const batch=JSON.parse(fs.readFileSync(path.join(source,'stocks_snapshot.json')));
assert.equal(batch.snapshotVersion,snapshotVersionOf(batch));
const focus=createFastStockWatch(path.join(dest,'watch.json'));
const root=path.join(dest,'signal-evidence');
assert(!fs.existsSync(root));
const available=batch.rows.filter(q=>q.tradeDate===day&&q.preClose>0&&q.price>q.preClose&&quoteUseEligibility(q,q.receivedAt).canNotify);
const mixed=q=>fs.existsSync(path.join(source,'data/signal-evidence',day,q.code));
const result=[],signals=[],quotes=[];
for(const q of [available.find(mixed),available.find(q=>!mixed(q))]){
 const {code,receivedAt:ts}=q,clock=()=>ts;
 focus.set(code,true,q.name,{direction:'above',price:q.preClose,approachDistance:0,expiresAt:ts+60000});
 const event=watchConditionAlert(focus.read().find(x=>x.code===code),q,{now:ts});
 assert.equal(event.watchCondition.state,'confirmed');
 const evidence=createProductionSignalEvidence({code,type:event.type,triggerAt:ts,capturedAt:ts,quote:q,
  conditions:event.conditionEvidence,recordKind:'trigger',strategyVersion:'isolated-watch-replay',
  inputs:{metrics:{watchCondition:event.watchCondition,publicMarketDiscovery:false}},
  risk:{invalidWhen:event.invalidWhen}});
 const rec=appendEvidence(root,evidence,{clock});
 signals.push({...event,ts,signalId:rec.signalId,evidenceArchiveStatus:rec.status,strategyVersion:evidence.strategyVersion});
 quotes.push(q);
 result.push({code,ts,quoteAt:q.quoteAt,price:q.price,previous:q.preClose,mixed:mixed(q),root:rec.signalId});
}
const clock=()=>quotes[0].receivedAt;
assert(quotes.every(q=>q.receivedAt===clock()));
const radar=createOpportunityRadar({root,clock,canWrite:()=>true});
radar.observe({quotes,signals});
const view=radar.view({day,quotes,actor:'edit',publicOnly:false});
for(const r of result){
 const row=view.items.find(x=>x.code===r.code);
 assert.equal(row.watchCondition.key,signals.find(s=>s.code===r.code).watchCondition.key);
 assert.equal(row.rootSignalId,r.root);
 r.state=row.stateEvidenceId;
}
assert.equal(radar.view({day}).items.length,0);
console.log(JSON.stringify({rows:result,snapshot:batch.snapshotVersion}));
