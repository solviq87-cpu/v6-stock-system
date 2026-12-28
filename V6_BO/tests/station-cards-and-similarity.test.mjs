import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {CARD_KINDS} from '../public/nova/card-system.mjs';
import {routeCardKind,STATION_CARD_RULES} from '../public/nova/station-cards.mjs';
import {readMainline} from '../public/nova/mainline-readout.mjs';
import {readSimilarCases} from '../public/nova/similar-case-readout.mjs';
import {researchNavigationIntent,researchCutoffInput} from '../public/nova/product-workspaces.mjs';
import {signals,parseKCsv,similarCases} from '../public/nova/shortline/backtest.mjs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const inventory=JSON.parse(readFileSync(new URL('../../docs/validation/fayo-ux-depth-20261202/ROUTE_INVENTORY.json',import.meta.url)));
test('every original named route has a typed presentation contract without reclassifying business data',()=>{
 const routes=new Set([...inventory.canonicalWorkspaces.map(r=>r[2]+'/'+r[3]),...Object.values(inventory.secondaryWorkspaces).flat().map(r=>r[1]+'/'+r[2])]);
 assert.equal(routes.size,83);for(const r of routes)assert.ok(Object.hasOwn(CARD_KINDS,routeCardKind(r)),r);
 for(const [kind]of STATION_CARD_RULES)assert.ok(Object.hasOwn(CARD_KINDS,kind));
 for(const k of ['stock','strategy','opportunity','resonance','funds','sector','pattern','risk','delivery','performance','health'])assert.ok(Object.hasOwn(CARD_KINDS,k));
 assert.equal(routeCardKind('settings/diagnostics'),'health');assert.equal(routeCardKind('assets/risk'),'risk');assert.equal(routeCardKind('inbox/push'),'delivery');
});
test('the original five-dimensional engine result remains unmodified and separate from a probability or net return',()=>{
 const bars=parseKCsv(readFileSync(new URL('../public/nova/shortline/sample-kline.csv',import.meta.url),'utf8'));
 const state={bars,market:[],catalog:require('../public/nova/shortline/catalog.json'),corrections:[]};
 // Same original arithmetic fixture used by the engine's existing tests.
 state.market=[...new Set(bars.map(b=>b.date))].sort().map(date=>({date,trend:'多头',indexChange:1,availableAt:date+' 15:00'}));
 const target=signals(state).find(t=>similarCases(state,t).neighbours.length);
 assert.ok(target);const value=similarCases(state,target),before=structuredClone(value),scope={symbol:target.code,asOf:Date.now()};
 const out=readSimilarCases(value,scope);assert.ok(out);assert.equal(out.rows.length,value.neighbours.length);assert.deepEqual(value,before);
 assert.equal(out.coverage.mature+out.coverage.unavailable,out.coverage.matched);
 assert.equal(readSimilarCases({...value,version:'unknown'},scope),null);assert.equal(readSimilarCases(value,{...scope,asOf:Date.now()+100000}),null);
 assert.equal(readSimilarCases({...value,coverage:{...value.coverage,matched:value.coverage.comparable+1}},scope),null);
});
test('evolution navigation carries only the original security/day/read cutoff and preserves exact milliseconds',()=>{
 const now=Date.parse('2026-12-11T07:12:34.567Z'),input={code:'600000',day:'2026-12-11',price:999,canTrade:true};
 const intent=researchNavigationIntent('lab/evolution',input,{role:'edit',now});assert.ok(intent);assert.equal(intent.cutoff,now);
 assert.deepEqual(Object.keys(intent).sort(),['target','code','day','cutoff','role'].sort());
 assert.equal(Date.parse(researchCutoffInput(intent)+'+08:00'),now);
 assert.equal(researchNavigationIntent('lab/evolution',input,{role:'view',now}),null);
});

test('mainline retains original ordering, zero counts and unqualified clocks without inventing rotation or quote provenance',()=>{
 const items=[{sector:'原行业乙',count:0,maxLb:0,lbSum:0,stocks:[]},{sector:'原行业甲',count:3},{}];
 const value={time:'09:31:05',items},before=structuredClone(value),r=readMainline(value);
 assert.equal(r.clock,value.time);assert.equal(r.day,null);assert.equal(r.source,null);
 assert.deepEqual(r.rows,items.slice(0,2));assert.equal(r.rows[0].count,0);assert.equal(r.total,3);assert.deepEqual(value,before);
 assert.equal(readMainline(null),null);assert.equal(readMainline({items:null}),null);assert.deepEqual(readMainline({items:[]}).rows,[]);
 assert.equal(readMainline({items:[],sourceDay:'2026-02-30'}).day,null);
 assert.equal(readMainline({items:[],sourceDay:'2026-12-10',source:'原聚合源'}).day,'2026-12-10');
});

test('mainline group evidence survives missing height without a rank or inferred date',()=>{
 const incompleteGroups=[{sector:'电力',lbSum:null,maxLb:null}];
 const r=readMainline({items:[],sourceDay:'20261217',incompleteGroups});
 assert.equal(r.day,'2026-12-17');assert.equal(r.incomplete,true);
 assert.deepEqual(r.rows,incompleteGroups);assert.equal(r.total,1);
 assert.equal(readMainline({items:[],sourceDay:'20260230'}).day,null);
});
