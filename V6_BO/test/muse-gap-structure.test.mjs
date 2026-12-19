import test from 'node:test';
import assert from 'node:assert/strict';
import {computeGapStructure} from '../public/nova/muse-gap-structure.mjs';
import {runPipeline} from '../public/nova/muse-pipeline.mjs';

const bars=(n,code='600000')=>Array.from({length:n},(_,i)=>{
  const c=10+Math.sin(i/5)*0.5+i*0.01;
  const d=new Date(Date.UTC(2026,7,1+i)).toISOString().slice(0,10);
  return {code,date:d,open:c,high:c+0.1,low:c-0.1,close:c,volume:1000+i};
});
test('gap-structure: 120根计数/最大/最近自洽',()=>{
  const b=bars(120),r=computeGapStructure(b,'600000',b[119].date);
  assert.equal(r.status,'ok');assert.equal(r.kind,'calculated');
  assert.ok(Number.isInteger(r.gapUpCount20));
  assert.ok(r.gapUpCount20+r.gapDownCount20<=20);
  if(r.maxGapUp20Pct!==null)assert.ok(r.maxGapUp20Pct>0);
  if(r.maxGapDown20Pct!==null)assert.ok(r.maxGapDown20Pct<0);
  assert.ok(Math.abs(r.lastGapPct-(b[119].open/b[118].close-1)*100)<1e-9);
});
test('gap-structure: 样本不足null,平开零跳空,异股/stale如实',()=>{
  const b=bars(20),r=computeGapStructure(b,'600000',b[19].date);
  assert.equal(r.gapUpCount20,null);assert.equal(r.lastGapPct,null);
  const flat=bars(30).map(x=>({...x,open:10,high:10,low:10,close:10}));
  const f=computeGapStructure(flat,'600000',flat[29].date);
  assert.equal(f.gapUpCount20,0);assert.equal(f.gapDownCount20,0);
  assert.equal(f.maxGapUp20Pct,null);assert.equal(f.lastGapPct,0);
  assert.equal(computeGapStructure(bars(30,'000001'),'600000').status,'invalid');
  assert.equal(computeGapStructure(b,'600000','2027-01-01').status,'stale');
  assert.equal(computeGapStructure([],'600000').status,'missing');
});
test('gap-structure: pipeline伪造隔离,一致进证据',()=>{
  const b=bars(120),good=computeGapStructure(b,'600000',b[119].date);
  const base={provenance:'real',now:Date.parse(b[119].date+'T10:00:00+08:00'),
    code:'600000',role:'view',targetDay:b[119].date,dataDay:b[119].date,
    isTradingDay:true,minutes:600,
    quotes:[{code:'600000',price:10.1,at:Date.parse(b[119].date+'T09:59:55+08:00'),source:'sina',kind:'native'}]};
  const ok=runPipeline({...base,gapStructureNative:good});
  assert.ok(ok.stages.market.detail.gapStructureNative);
  const fakeBars=runPipeline({...base,gapStructureNative:{...good,bars:20}});
  assert.equal(fakeBars.stages.market.detail.gapStructureNative,null);
  const countOut=runPipeline({...base,gapStructureNative:{...good,gapUpCount20:20,gapDownCount20:20}});
  assert.equal(countOut.stages.market.detail.gapStructureNative,null);
  const signOut=runPipeline({...base,gapStructureNative:{...good,maxGapUp20Pct:-1}});
  assert.equal(signOut.stages.market.detail.gapStructureNative,null);
  const allNull=runPipeline({...base,gapStructureNative:{...good,gapUpCount20:null,gapDownCount20:null,lastGapPct:null,maxGapUp20Pct:null,maxGapDown20Pct:null}});
  assert.equal(allNull.stages.market.detail.gapStructureNative,null);
  const cross=runPipeline({...base,gapStructureNative:{...good,code:'000001'}});
  assert.equal(cross.stages.market.detail.gapStructureNative,null);
});
