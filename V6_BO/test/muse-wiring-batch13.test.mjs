import test from 'node:test';
import assert from 'node:assert/strict';
import {safeText,getPath,fieldView,MODULE05_FIELDS,MODULE03_FIELDS,MODULE01_FIELDS,MODULE02_FIELDS,poolStateView,matchesView,diagView,stateView,fastMovesView,researchActionGuard,RT_ROUTES,routeGuard} from '../public/nova/muse-wiring-batch13.mjs';

test('field specs cover FD ids 13/100/27/8 unique',()=>{
  assert.equal(MODULE05_FIELDS.length,13);assert.equal(MODULE03_FIELDS.length,100);
  assert.equal(MODULE01_FIELDS.length,27);assert.equal(MODULE02_FIELDS.length,8);
  const ids=[...MODULE05_FIELDS,...MODULE03_FIELDS,...MODULE01_FIELDS,...MODULE02_FIELDS].map(f=>f.id);
  assert.equal(new Set(ids).size,148);
});
test('safeText missing/zero/empty/object no undefined',()=>{
  assert.equal(safeText(undefined),'—');assert.equal(safeText(0),'0');assert.equal(safeText(false),'false');
  assert.equal(safeText(''),'（空字符串）');assert.equal(safeText([]),'0 行（真实空）');
  const s=safeText({a:1,b:{c:2},d:undefined});assert.ok(!s.includes('undefined')&&!s.includes('[object'));
});
test('getPath nested arrays and fieldView present zero',()=>{
  const p={items:[{hit:[{id:'a',text:'x'}]},{hit:[{id:'b'}]}],total:0};
  assert.deepEqual(getPath(p,'items[].hit[].id'),['a','b']);
  const rows=fieldView(p,[{id:'T',path:'total',label:'t'},{id:'M',path:'nope',label:'m'}]);
  assert.equal(rows[0].present,true);assert.equal(rows[0].text,'0');assert.equal(rows[1].present,false);assert.equal(rows[1].text,'—');
});
test('pool states distinguish and no residual codes',()=>{
  assert.equal(poolStateView({ran:false,items:[{code:'600000'}]}).state,'notRun');
  assert.deepEqual(poolStateView({ran:false,items:[{code:'600000'}]}).codes,[]);
  assert.equal(poolStateView({items:[{code:'600000'}]}).state,'unknown');
  assert.equal(poolStateView({ran:true,judged:true,items:[]}).count,0);
  assert.equal(poolStateView({ran:true,judged:false,items:[]}).state,'unjudged');
  assert.equal(poolStateView({locked:true,ran:true,judged:true,items:[{code:'1'}]}).count,null);
  assert.equal(poolStateView({freezeUnavailable:true,ran:true,judged:true,items:[]}).state,'freezeUnavailable');
  const hit=poolStateView({ran:true,judged:true,items:[{code:'600000'},{code:'600000'},{code:'000001'}]});
  assert.equal(hit.count,2);assert.equal(hit.dupCount,1);
  assert.equal(poolStateView({ran:true,judged:true,snapshotDay:'2026-12-17',day:'2026-12-18',items:[{code:'1'}]}).state,'dayMismatch');
});
test('matches dedupe hit id/text',()=>{
  const v=matchesView({totalScanned:10,items:[{code:'600000',hit:[{id:'r1',text:'t'}]},{code:'600000',hit:[{id:'r2'}]}]});
  assert.equal(v.items.length,1);assert.deepEqual(v.hitIds,['r1']);assert.deepEqual(v.items[0].hitTexts,['t']);assert.equal(v.dupCount,1);
});
test('diag partial vs overall, receiver path',()=>{
  const p=diagView({ok:false,financial:{error:'x'},notificationArchive:{receiverDeliveryCertified:true}});
  assert.equal(p.partial,true);assert.match(p.rows.find(r=>r.id==='receiverDeliveryCertified').text,/异常/); // batch69 FD007恒false契约生效
  const o=diagView({ok:false,error:'boom'});assert.equal(o.partial,false);assert.equal(o.overallError,'boom');
});
test('state paths dashboard/external and stale',()=>{
  const v=stateView({snapshotDay:'2026-12-18',dashboard:{observedAt:'2026-12-17T15:00:00',indices:[{code:'000001'}],mood:{upRatio:0},rows:[]},external:{items:{margin:{rzBalance:0}}}});
  assert.equal(v.clockSeparation.stale,true);
  assert.equal(v.rows.find(r=>r.id==='moodUpRatio').text,'0');
  assert.equal(v.rows.find(r=>r.id==='marginRzBalance').present,true);
  assert.equal(v.rows.find(r=>r.id==='indices').present,true);
});
test('fastMoves limit dedupe timeliness future unknown',()=>{
  const now='2026-12-18T10:00:00Z';
  const v=fastMovesView({generatedAt:'2026-12-18T09:59:00Z',items:[{code:'600000',name:'a',condition:'c'},{code:'600000',name:'a',condition:'c'}]},{limit:10,maxAgeSec:120,now});
  assert.equal(v.totalUnique,1);assert.equal(v.timeliness.status,'fresh');
  assert.equal(fastMovesView({items:[]},{limit:0}).invalidLimit,true);
  assert.equal(fastMovesView({generatedAt:'2026-12-18T11:00:00Z',items:[]},{maxAgeSec:60,now}).timeliness.status,'future');
  assert.equal(fastMovesView({items:[]},{maxAgeSec:60,now}).timeliness.status,'unknown');
});
test('research and route guards',()=>{
  assert.equal(researchActionGuard('capture','view').allowed,false);
  assert.equal(researchActionGuard('capture','edit').allowed,true);
  assert.equal(researchActionGuard('capture','edit').auto,false);
  assert.equal(RT_ROUTES.length,10);
  const rt=RT_ROUTES.find(r=>r.id==='RT022');
  assert.equal(routeGuard(rt,'view','GET').allowed,false);
  assert.equal(routeGuard(rt,'edit','GET').allowed,true);
  assert.equal(routeGuard(rt,'view','POST').allowed,false);
  const e=RT_ROUTES.find(r=>r.requiredRole==='E');
  assert.equal(routeGuard(e,'view','GET').allowed,false);
});
