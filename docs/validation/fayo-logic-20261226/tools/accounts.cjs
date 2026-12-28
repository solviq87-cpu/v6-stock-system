'use strict';
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
const req=require('node:module').createRequire(path.resolve('server.js'));
const table=req('./src/core/corporate-settlements');
const {candidate,baseline,counterEvidence}=req('./src/core/total-taskbook-closure-runtime.cjs').businessLoop(path.resolve('..'));
const c=v=>Math.round(v*100),evidence={};
for(const [name,p] of Object.entries({candidate,baseline})){
 let net=0,wins=0,errors=0,missed=0,total=0,grossNonPositive=0;const used=new Set();
 const rows=p.closedTradeDetails.map(r=>{
  const at=(side,day)=>{
   const hits=p.fillsDetail.filter(f=>f.side===side&&f.code===r.code&&day===f.tradingDay&&f.quantity===r.shares);
   assert.equal(hits.length,1);const f=hits[0];assert.ok(!used.has(f.tradeId));used.add(f.tradeId);return f;
  };
  const b=at('BUY',r.buyDay),s=at('SELL',r.sellDay);
  const gross=c(s.amount)-c(b.amount),real=gross-c(b.fee)-c(s.fee);
  net+=real;wins+=real>0;grossNonPositive+=gross<=0;errors+=real!==c(r.netPnl);missed+=c(r.netPnl)-real;total+=c(r.netPnl);
  return {code:r.code,buy:b.tradeId,sell:s.tradeId,quantity:r.shares,gross:gross/100,fees:[b.fee,s.fee],expected:real/100,reported:r.netPnl};
 });
 assert.equal(net,c(p.realizedPnl));assert.equal(rows.length,p.closedTrades);
 evidence[name]={rows,summary:{closed:p.closedTrades,grossNonPositive,netNonPositive:rows.length-wins,netWins:wins,errors,reported:total/100,expected:net/100,difference:missed/100,expectedRate:+(wins/rows.length).toFixed(4),displayRate:p.winRate,reportedGrossNonPositive:name==='candidate'?counterEvidence.candidateLosingTrades:null}};
}
const src=fs.readFileSync('tests/corporate-settlements.test.js','utf8');
const {event,setup}=new Function('require',src.slice(0,src.indexOf("test('separate"))+'\nreturn {event,setup};')(require('node:module').createRequire(path.resolve('tests/corporate-settlements.test.js')));
const clean=[];const t={after(fn){clean.push(fn)}};
try{
 const runs=[];
 for(const [name,change] of Object.entries({repeat:{},renamed:{eventId:'local2'},changedAmount:{eventId:'local3',cashDelta:20},otherSourceRecord:{eventId:'component2',sourceRecordId:'statement2'},shares:{eventId:'shares',kind:'share-distribution',shareDelta:5,cashDelta:0},fraction:{kind:'fractional-cash',eventId:'odd',cashDelta:0.2},trimProvider:{eventId:'local4',provider:' '+event().provider+' '}})){
  const x=setup(t),first=x.app.settle(event(),x.app.read().revision),a=x.make(),before=fs.readFileSync(x.file);
  let error=null;try{a.settle(event(change),first.revision)}catch(e){error=e.message}
  const s=x.make().read();runs.push({name,before:first.account.cash,cash:s.account.cash,shares:s.account.positions['600000'].quantity,entries:s.corporateEvents.length,identical:before.equals(fs.readFileSync(x.file)),error});
 }
 let duplicateTable=false;try{table.validateSettlementTable([event(),event({eventId:'new'})],{now:Date.parse('2026-11-06')})}catch{duplicateTable=true}
 const history=table.inspectSettlementAmounts([event(),event({eventId:'new'})]);
 evidence.actions={runs,duplicateTable,history};
 const ok=Object.values({candidate:evidence.candidate,baseline:evidence.baseline}).every(({summary:s})=>!s.errors&&s.expectedRate===s.displayRate)&&
 counterEvidence.candidateLosingTrades===evidence.candidate.summary.grossNonPositive&&duplicateTable&&history.requiresProtection&&
 runs.every(x=>['otherSourceRecord','shares','fraction'].includes(x.name)?!x.error&&x.entries===2:x.name==='repeat'?x.identical&&!x.error:x.identical&&!!x.error);
 console.log(JSON.stringify({...evidence,ok},null,2));if(!ok)process.exitCode=1;
}finally{for(const fn of clean)fn()}
