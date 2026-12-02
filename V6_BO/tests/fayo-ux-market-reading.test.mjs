import test from 'node:test';
import assert from 'node:assert/strict';
import {partitionResearchPicks,opportunityPoolGroups} from '../public/nova/system-picks.mjs';
import {decisionReadingGuide,decisionSelectionSummary} from '../public/nova/decision-brief.mjs';
import {plainResearchMeaning} from '../public/nova/ui.js';
import {POOLS} from '../public/nova/market.js';
const board={calculatedAt:1,cards:[],sessionOpen:true,weather:{canConsider:true,status:'green',missing:[]},scan:{status:'finished',outcome:'screened-empty'}};
test('only a completed authoritative scan establishes zero; empty or fallback research stays unknown',()=>{
 assert.equal(decisionSelectionSummary(board).count,0);
 assert.equal(decisionSelectionSummary({...board,scan:{status:'partial'}}).count,null);
 assert.equal(partitionResearchPicks({items:[]}).count,null);
 assert.equal(partitionResearchPicks({items:[{pickSource:'收盘观察精选'}]}).count,null);
 const input={items:[{code:'600001',pickSource:'V6 策略命中'},{code:'600002',pickSource:'收盘观察精选'}]};
 const original=JSON.stringify(input),p=partitionResearchPicks(input);
 assert.equal(p.count,1);assert.equal(p.selected[0],input.items[0]);assert.equal(p.observed[0],input.items[1]);assert.equal(JSON.stringify(input),original);
});
test('grouping preserves all existing 22 pool routes once, without granting observer private access',()=>{
 const all=opportunityPoolGroups(POOLS,'edit').flatMap(([,r])=>r);
 assert.equal(all.length,22);assert.equal(new Set(all.map(x=>x[0])).size,22);
 const view=opportunityPoolGroups(POOLS,'view').flatMap(([,r])=>r);
 assert.deepEqual(view.map(r=>r[0]).sort(),POOLS.filter(r=>!r[4]).map(r=>r[0]).sort());
});
test('reading guide is conservative and derives no order permission',()=>{
 assert.match(decisionReadingGuide(null).avoid,/待核验/);
 assert.match(decisionReadingGuide(board,'读取失败').avoid,/待核验/);
 assert.match(decisionReadingGuide({...board,sessionOpen:false}).avoid,/休市/);
 assert.match(decisionReadingGuide({...board,weather:{status:'red',canConsider:false}}).avoid,/门禁/);
 assert.match(decisionReadingGuide(board).avoid,/零入选/);
 assert.match(decisionReadingGuide({...board,cards:[{}]}).avoid,/成交保证/);
 assert.match(decisionReadingGuide({...board,scan:{status:'partial'}}).watch,/等待/);
});
test('plain meanings do not invent an explanation for unknown terms',()=>{
 assert.match(plainResearchMeaning('有效零入选'),/后台确认/);
 assert.match(plainResearchMeaning('证据不足'),/不代表风险为零/);
 assert.equal(plainResearchMeaning('constructor'),null);assert.equal(plainResearchMeaning('unknown'),null);
});
