#!/usr/bin/env node
'use strict';
// #168 C20 FN011 STR08. Exercise the original four-system scorecards,
// competition and frozen signal cohorts, with synthetic isolated inputs.
const assert=require('node:assert/strict'),path=require('node:path');
const req=require('node:module').createRequire(path.resolve('server.js'));
const {scorecards}=req('./src/core/research-workspace-analytics');
const {observation}=req('./tests/helpers/competition-receipts.cjs');
const {event,at,dates}=req('./tests/helpers/research-workspace-fixtures');
const {workspaceStatisticalRows,strategyCompetition}=req('./src/core/evolution-research-statistics');
const scope={asOf:at(140),horizon:5};
function probe(change){
 const signal=observation(70),latest=observation(140);
 change(signal,latest);
 const events=[event(signal),event(latest,2)];
 const scores=scorecards(events,scope),rows=workspaceStatisticalRows(events,scope);
 const c=strategyCompetition(rows,scope);
 assert.equal(c.denominator.reconciled,true);
 const first=scores.attempts.filter(a=>a.runId===events[0].hash&&a.horizon===5&&a.system==='fourteen');
 return [c.commonSamples,first.filter(a=>a.status==='paper-estimate').length];
}
const controls={
 original:()=>{},reverse:s=>s.systems.reverse(),
 sameDay:s=>Object.assign(s.systems[0],{date:s.tradeDate,tradeDate:s.tradeDate,decisionAt:s.asOf,asOf:s.asOf}),
 sameReceipt:s=>s.systems[0].sourceReceipt={tradeDate:s.tradeDate,asOf:s.asOf}
};
const negative={
 conflictAfter:s=>s.systems.push({...s.systems[0],verdict:'fail'}),
 conflictBefore:s=>s.systems.unshift({...s.systems[0],verdict:'fail'}),
 revokedAfter:s=>s.systems.push({...s.systems[0],revoked:true}),
 revokedBefore:s=>s.systems.unshift({...s.systems[0],revoked:true}),
 symbol:s=>s.systems[0].symbol='600001',
 late:s=>s.systems[0].availableAt=at(70)+1,
 feed:s=>s.systems[0].feed={status:'expired'},
 invalid:s=>s.systems[0].valid=false,
 staleSource:(_,l)=>l.bars[74].sourceReceipt={quality:{stale:true}},
 futureEntry:(_,l)=>l.bars[71].firstKnownAt=at(71)+1,
 providerConflict:(_,l)=>l.bars[71].source='eastmoney'
};
for(const layer of ['system','sourceReceipt'])for(const [k,v] of Object.entries({date:dates[71],tradeDate:dates[71],decisionAt:at(70)+1,asOf:at(70)+1})){
 negative[layer+'-'+k]=s=>{if(layer==='system')s.systems[0][k]=v;else s.systems[0][layer]={[k]:v};};
}
for(const [k,f]of Object.entries(controls))assert.deepEqual(probe(f),[1,1],k);
const hits={competition:[],scorecards:[]};
for(const [k,f]of Object.entries(negative)){
 const [competition,scorecards]=probe(f);
 if(competition)hits.competition.push(k);
 if(scorecards)hits.scorecards.push(k);
}
console.log(JSON.stringify({isolated:true,controls:Object.keys(controls).length,negative:Object.keys(negative).length,hits}));
assert.deepEqual(hits,{competition:[],scorecards:[]});
