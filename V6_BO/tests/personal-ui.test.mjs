import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {readableSection,receiptOk} from '../public/nova/access-state.mjs';
import * as legacy from '../public/nova/muse-wiring-state.mjs';
import {checkedDay,checkedReview} from '../public/nova/market.js';
import {createPersonalDaily} from '../src/server/personal-daily.js';

test('旧壳和个人工作台共享同一个身份回执判断，拒绝继承属性及访问器',()=>{
 assert.equal(legacy.readableSection,readableSection);
 assert.equal(legacy.receiptOk,receiptOk);
 assert.equal(readableSection({ok:true,locked:false}),true);
 for(const value of [{ok:1},{ok:false},{ok:true,denied:true},Object.create({ok:true}),
  {get ok(){throw Error('no getters');}}])assert.equal(readableSection(value),false);
});

test('真实档案的日期、证券、权限和复盘信号在同一批内严格对应',t=>{
 const dir=mkdtempSync(join(tmpdir(),'personal-ui-'));
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const reader=createPersonalDaily(join(dir,'daily.json'));
 const requested={kind:'archive',day:'2026-12-24'};
 const original=reader.read(requested),scan=checkedDay(original,requested);
 assert(scan.signals.some(row=>row.code==='688981'&&row.signal.score===16.45));
 const review=reader.read({...requested,version:scan.version,view:'review'});
 const comparison=checkedReview(review,scan).outcomes.get('600007');
 assert.equal(comparison.changePct,1.1429);
 assert.equal(comparison.signalId,scan.rows.get('600007').signal.signalId);
 const rejected=(value,check,mutate)=>{
  const copy=structuredClone(value);
  mutate(copy);assert.throws(()=>check(copy));
 };
 for(const mutation of [
  d=>d.count=0,d=>d.day='2026-12-25',d=>d.signalCodes.pop(),d=>d.canNotify=true,
  d=>d.market[0].signal.canRecommend=true,d=>d.market[0].changePct=42,
  d=>d.market[0].signal.signalId=d.market[1].signal.signalId
 ])rejected(original,d=>checkedDay(d,requested),mutation);
 for(const mutation of [
  d=>d.selected.comparisons.pop(),d=>d.selected.comparisons[0].signalId='0'.repeat(64),
  d=>d.previous.comparisons[0].nextSignalId='0'.repeat(64),
  d=>d.previous.comparisons[0].newRisks=['不匹配'],
  d=>d.selected.comparisons[0].learningEligible=true,d=>d.selected.comparisons[0].changePct=42,
  d=>d.selected.comparisons[0].stage='none',d=>d.selected.comparisons[0].name='冲突名称'
 ])rejected(review,d=>checkedReview(d,scan),mutation);
 const missing=reader.read({...requested,day:'2026-12-28'});
 assert.equal(checkedDay(missing).count,null);
 assert.throws(()=>checkedDay({...missing,count:0}));
});
