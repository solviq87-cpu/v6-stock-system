'use strict';
// #168 SYS42 / STR13. V6_BO, Node 22. Replay the exact same isolated publication
// inputs as matches_producer through dailyReview, then the frozen health cohorts.
const fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'matches_producer.cjs'),'utf8');
const before=source.indexOf(' const hits='),after=source.indexOf('  const view=readStrategyMatches');
if(before<0||after<before||source.indexOf(" probe('native'",after)<0||source.indexOf(' console.log(JSON.stringify',after)<0)throw Error('missing original publication setup');
const run=(uiSetup,uiProbe,done)=>Function('require',`
 ${source.slice(0,before)}
 ${uiSetup}
 ${source.slice(before,after)}
 ${uiProbe}
 ${source.slice(source.indexOf(" probe('native'",after),source.indexOf(' console.log(JSON.stringify',after))}
 ${done}
 }finally{for(const f of callbacks.reverse())f()}
`)(require);
run(
 ` const now=Date.now(),{dailyReview}=req('./src/core/daily-pick-review'),{frozenProducerStrategyEvaluation:evaluate}=req('./src/core/strategy-health-monitor');
 const counted=[],invalidCurrent=[];
 `,
 `
  let view;
  try{view=dailyReview({root:dailyRoot,day,now,includeAccountReview:false});}
  catch(e){missed.push({name,type:e.name});return;}
  const p=view.producerReview,c=p.producerCounts.yier;
  const row=p.rows.find(r=>r.code==='600000'),kept=p.rows.find(r=>r.code==='600001');
  const health=evaluate([view],{asOf:now,expectedDays:[day]});
  const n=health.groups.filter(g=>g.producer==='yier').reduce((sum,g)=>sum+g.expectedSamples,0);
  assert.equal(health.rankingCertified,false);
  assert.equal(health.comparisonEffect,null);
  assert.ok(!health.groups.some(g=>g.observed));
  if(valid){
   controls++;
   if(!row?.canObserve||row.currentStatus!==(both?'withdrawn':'selected')||
     kept?.currentStatus!=='selected'||c.selected!==2||c.currentSelected!==(both?1:2)||
     c.withdrawn!==(both?1:0)||n!==10)missed.push({name,n});
  }else if(both){
   if(p.rows.some(r=>r.currentStatus==='withdrawn'))falseWithdrawals.push(name);
   if(kept?.currentStatus==='withdrawn')invalidCurrent.push(name);
  }else{
   if(row?.canObserve===true)hits.push(name);
   if(n>5)counted.push(name);
  }
 }
 `,
 `
 assert.equal(controls,3);
 assert.equal(serial,3+changes.length+withdraw.length);
 console.log(JSON.stringify({controlled:true,dispatch:false,controls,denials:changes.length,withdrawals:withdraw.length,missed,hits,counted,falseWithdrawals,invalidCurrent}));
 if(missed.length||hits.length||falseWithdrawals.length||counted.length)process.exitCode=1;
 `);
