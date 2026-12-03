'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createAnnouncementChain,createConflictRegistry}=require('../src/core/research-announcement-chain');
const T=h=>Date.parse('2026-11-02T09:00:00+08:00')+h*3600000;
test('H05 修订链点位语义：更正只对之后生效，历史时点仍见当时版本',()=>{
 const c=createAnnouncementChain();
 assert.equal(c.add({id:'d1',subject:'600000-2026Q3',type:'original',publishedAt:T(0),knownAt:T(0)}).status,'ok');
 assert.equal(c.add({id:'d2',subject:'600000-2026Q3',type:'correction',supersedes:'d1',publishedAt:T(5),knownAt:T(5)}).status,'ok');
 assert.equal(c.add({id:'d3',subject:'600000-2026Q3',type:'revocation',supersedes:'d2',publishedAt:T(9),knownAt:T(9)}).status,'ok');
 const early=c.resolveEffective('600000-2026Q3',T(2));
 assert.equal(early.chains[0].effectiveId,'d1','asOf before correction still sees the original');
 const mid=c.resolveEffective('600000-2026Q3',T(6));
 assert.equal(mid.chains[0].effectiveId,'d2');
 const late=c.resolveEffective('600000-2026Q3',T(10));
 assert.equal(late.chains[0].revoked,true,'revocation wins at the end of the chain');
 assert.equal(late.chains[0].effectiveType,'revocation');
 // 更正不得改写历史 history
 assert.deepEqual(late.chains[0].history.map(h=>h.id),['d1','d2','d3']);
});
test('H05 关联完整性：跨主体、乱序、无名修正均拒绝',()=>{
 const c=createAnnouncementChain();
 c.add({id:'a1',subject:'A',type:'original',publishedAt:T(0),knownAt:T(0)});
 assert.equal(c.add({id:'a1',subject:'A',type:'original',publishedAt:T(1),knownAt:T(1)}).reason,'duplicate-doc-id');
 assert.equal(c.add({id:'b1',subject:'B',type:'correction',supersedes:'a1',publishedAt:T(1),knownAt:T(1)}).reason,'cross-subject-supersede');
 assert.equal(c.add({id:'c1',subject:'A',type:'correction',supersedes:'a1',publishedAt:-1}).reason,'invalid-doc');
 const c2=createAnnouncementChain();
 assert.equal(c2.add({id:'x1',subject:'X',type:'supplement',publishedAt:T(1),knownAt:T(1)}).reason,'revision-must-name-original');
 const c3=createAnnouncementChain();
 c3.add({id:'y1',subject:'Y',type:'original',publishedAt:T(5),knownAt:T(5)});
 assert.equal(c3.add({id:'y2',subject:'Y',type:'correction',supersedes:'y1',publishedAt:T(1),knownAt:T(1)}).reason,'supersede-time-order','修正不得早于原文');
});
test('H08 冲突隔离：依赖字段被叫停，重验后生成新版本，其他字段不受影响',()=>{
 const r=createConflictRegistry();
 const reg=r.register('600000.revenue.2026Q3',[1.2e9,'12亿'],['ev-1','ev-2'],{at:T(1)});
 assert.equal(reg.status,'ok');
 assert.equal(r.isQuarantined('600000.revenue.2026Q3'),true);
 const gate=r.conclusionGate(['600000.revenue.2026Q3','600000.name']);
 assert.equal(gate.allowed,false);assert.deepEqual(gate.blockedFields,['600000.revenue.2026Q3']);
 assert.equal(r.conclusionGate(['600000.name']).allowed,true,'unrelated fields unaffected');
 assert.equal(r.resolve('600000.revenue.2026Q3',{resolution:{value:1.2e9},validator:v=>v.value>0,at:T(0)}).reason,'invalid-resolution','重验不得早于冲突登记');
 const ok=r.resolve('600000.revenue.2026Q3',{resolution:{value:1.2e9},validator:v=>v.value>0,at:T(2)});
 assert.equal(ok.status,'ok');assert.match(ok.version,/→v2/);
 assert.equal(r.isQuarantined('600000.revenue.2026Q3'),false);
 assert.equal(r.history().length,1,'original conflict retained in history');
 const bad=createConflictRegistry();
 assert.equal(bad.register('f',[1],['e1'],{at:T(1)}).reason,'invalid-conflict','单值不构成冲突');
 const rej=createConflictRegistry();
 rej.register('f',[1,2],['e1'],{at:T(1)});
 assert.equal(rej.resolve('f',{resolution:null,validator:()=>false,at:T(2)}).reason,'resolution-rejected-by-validator');
 assert.equal(rej.isQuarantined('f'),true,'validator rejection keeps quarantine');
});
test('H05 late receipt cannot backdate a correction; parallel revisions are conflict, not last-write-wins',()=>{
 const c=createAnnouncementChain();c.add({id:'a',subject:'X',type:'original',publishedAt:T(0),knownAt:T(0)});
 c.add({id:'b',subject:'X',type:'correction',supersedes:'a',publishedAt:T(1),knownAt:T(5)});
 assert.equal(c.resolveEffective('X',T(2)).chains[0].effectiveId,'a');
 c.add({id:'c',subject:'X',type:'correction',supersedes:'a',publishedAt:T(2),knownAt:T(6)});
 const conflict=c.resolveEffective('X',T(7));assert.equal(conflict.status,'conflict');assert.equal(conflict.chains[0].effectiveId,null);
});
test('H05 history is rooted at its own original, supplements are not replacement editions',()=>{
 const c=createAnnouncementChain();
 for(const doc of [{id:'a',type:'original'},{id:'b',type:'original'},{id:'s',type:'supplement',supersedes:'a'}])c.add({...doc,subject:'X',publishedAt:T(0),knownAt:T(0)});
 const r=c.resolveEffective('X',T(1));assert.deepEqual(r.chains[0].history.map(x=>x.id).sort(),['a','s']);assert.equal(r.chains[0].effectiveId,'a');
 assert.deepEqual(r.chains[0].supplements,['s']);
});
test('H08 missing or throwing revalidator cannot release conflict and caller mutation cannot alter history',()=>{
 const c=createConflictRegistry();c.register('f',[1,2],['e1'],{at:T(0)});
 assert.equal(c.resolve('f',{resolution:1,at:T(1)}).status,'unknown');assert.equal(c.isQuarantined('f'),true);
 assert.equal(c.resolve('f',{resolution:1,validator:()=>{throw Error('test');},at:T(1)}).status,'unknown');
 const resolution={value:1};assert.equal(c.resolve('f',{resolution,validator:()=>true,at:T(2)}).status,'ok');resolution.value=99;
 assert.equal(c.history()[0].resolution.value,1);
});
test('H05 a revoked supplement does not remain current and immutable input cannot alter saved chain',()=>{
 const c=createAnnouncementChain(),a={id:'a',subject:'X',type:'original',publishedAt:T(0),knownAt:T(0),payload:{value:1}};
 assert.equal(c.add(a).status,'ok');a.payload.value=99;
 c.add({id:'s',subject:'X',type:'supplement',supersedes:'a',publishedAt:T(1),knownAt:T(1)});
 c.add({id:'w',subject:'X',type:'revocation',supersedes:'s',publishedAt:T(2),knownAt:T(2)});
 assert.deepEqual(c.resolveEffective('X',T(1)).chains[0].supplements,['s']);
 assert.deepEqual(c.resolveEffective('X',T(3)).chains[0].supplements,[]);assert.equal(c.resolveEffective('X',T(3)).chains[0].effectiveId,'a');
 assert.equal(c.add({id:'reopen',subject:'X',type:'correction',supersedes:'w',publishedAt:T(3),knownAt:T(3)}).status,'unknown');
});
