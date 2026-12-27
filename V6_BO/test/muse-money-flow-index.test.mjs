import test from 'node:test';
import assert from 'node:assert/strict';
import {computeMoneyFlowIndex} from '../public/nova/muse-money-flow-index.mjs';
import {runPipeline} from '../public/nova/muse-pipeline.mjs';
import {classifyDataTiers} from '../public/nova/muse-data-tiers.mjs';

const bars=(n,code='600000',step=0.05)=>Array.from({length:n},(_,i)=>{
  const c=10+Math.sin(i/5)*0.5+i*step;
  const d=new Date(Date.UTC(2026,7,1+i)).toISOString().slice(0,10);
  return {code,date:d,open:c-0.05,high:c+0.12,low:c-0.08,close:c,volume:1000+i*10};
});
test('mfi: 120根MFI/资金流比/天数自洽',()=>{
  const b=bars(120),r=computeMoneyFlowIndex(b,'600000',b[119].date);
  assert.equal(r.status,'ok');assert.equal(r.kind,'calculated');
  assert.ok(r.mfi14>=0&&r.mfi14<=100);
  assert.equal(r.posFlowDays14+r.negFlowDays14+r.flatFlowDays14,14);
  if(r.moneyFlowRatio14!==null)
    assert.ok(Math.abs(r.mfi14-100*r.moneyFlowRatio14/(1+r.moneyFlowRatio14))<1e-9);
  assert.ok(r.mfiChange5>=-100&&r.mfiChange5<=100);
});
test('mfi: 样本不足/全零量null不造50,单边100/0,异股/stale/非法日期',()=>{
  const b14=bars(14),r14=computeMoneyFlowIndex(b14,'600000',b14[13].date);
  assert.equal(r14.mfi14,null);assert.equal(r14.posFlowDays14,null);
  const b19=bars(19),r19=computeMoneyFlowIndex(b19,'600000',b19[18].date);
  assert.ok(r19.mfi14!==null);assert.equal(r19.mfiChange5,null);
  const zero=bars(60).map(x=>({...x,volume:0}));
  const z=computeMoneyFlowIndex(zero,'600000',zero[59].date);
  assert.equal(z.mfi14,null);assert.equal(z.moneyFlowRatio14,null);
  assert.equal(z.flatFlowDays14,14);assert.equal(z.mfiChange5,null);
  const up=bars(60,'600000',0.2).map((x,i)=>({...x,open:10+i*0.2,high:10.1+i*0.2,low:9.95+i*0.2,close:10.05+i*0.2}));
  const u=computeMoneyFlowIndex(up,'600000',up[59].date);
  assert.equal(u.mfi14,100);assert.equal(u.moneyFlowRatio14,null);
  assert.equal(u.negFlowDays14,0);
  const down=bars(60,'600000',-0.05).map((x,i)=>({...x,open:13-i*0.05,high:13.05-i*0.05,low:12.9-i*0.05,close:12.95-i*0.05}));
  const dn=computeMoneyFlowIndex(down,'600000',down[59].date);
  assert.equal(dn.mfi14,0);assert.equal(dn.moneyFlowRatio14,0);
  assert.equal(dn.posFlowDays14,0);
  assert.equal(computeMoneyFlowIndex(bars(40,'000001'),'600000').status,'invalid');
  assert.equal(computeMoneyFlowIndex(b14,'600000','2027-01-01').status,'stale');
  assert.equal(computeMoneyFlowIndex([],'600000').status,'missing');
  const bad=[{code:'600000',date:'2026-13-45',open:10,high:10,low:10,close:10,volume:1}];
  assert.equal(computeMoneyFlowIndex(bad,'600000').status,'invalid');
});
test('mfi: pipeline伪造隔离,一致进证据,分层强制日级',()=>{
  const b=bars(120),good=computeMoneyFlowIndex(b,'600000',b[119].date);
  const base={provenance:'real',now:Date.parse(b[119].date+'T10:00:00+08:00'),
    code:'600000',role:'edit',targetDay:b[119].date,dataDay:b[119].date,
    isTradingDay:true,minutes:600,
    quotes:[{code:'600000',price:10.1,at:Date.parse(b[119].date+'T09:59:55+08:00'),source:'sina',kind:'native'}]};
  const denied=runPipeline({...base,moneyFlowIndexNative:good,role:'view'});
  assert.equal(denied.stages.guard.detail.permission.allowed,false);
  assert.equal(denied.stages.market.status,'skipped');
  const ok=runPipeline({...base,moneyFlowIndexNative:good});
  assert.ok(ok.stages.market.detail.moneyFlowIndexNative);
  for(const fake of [
    {...good,bars:14},
    {...good,bars:19},
    {...good,mfi14:50},
    {...good,moneyFlowRatio14:1},
    {...good,posFlowDays14:14,negFlowDays14:14,flatFlowDays14:0},
    {...good,mfi14:100},
    {...good,mfi14:0,moneyFlowRatio14:0},
    {...good,mfi14:null},
    {...good,code:'000001'},
    {...good,bars:120.5},
    {...good,mfi14:100,moneyFlowRatio14:null,posFlowDays14:0,negFlowDays14:0,flatFlowDays14:14},
    {...good,mfi14:0,moneyFlowRatio14:0,posFlowDays14:0,negFlowDays14:0,flatFlowDays14:14},
    {...good,mfi14:null,moneyFlowRatio14:null,posFlowDays14:14,negFlowDays14:0,flatFlowDays14:0,mfiChange5:10},
    {...good,mfi14:50,moneyFlowRatio14:1,posFlowDays14:0.5,negFlowDays14:0.5,flatFlowDays14:13},
    {...good,mfi14:50,moneyFlowRatio14:1,posFlowDays14:20,negFlowDays14:20,flatFlowDays14:-26},
  ]){
    const r=runPipeline({...base,moneyFlowIndexNative:fake});
    assert.equal(r.stages.market.detail.moneyFlowIndexNative,null,JSON.stringify(fake));
  }
  const tiers=classifyDataTiers([{id:'moneyFlowIndex',granularity:'realtime',
    source:good.source,kind:good.kind,date:good.date}],
    Date.parse(b[119].date+'T10:00:00+08:00'),b[119].date);
  assert.equal(tiers.items[0].tier,'daily');
  assert.deepEqual(tiers.intradayReady,[]);
});
