import test from 'node:test';
import assert from 'node:assert/strict';
import {CARD_REGISTRY, FIELD_BINDINGS, registry} from '../public/nova/muse-wiring-registry.mjs';
import {permissionFor, retiredOwnerField, retiredOwnerRoute} from '../public/nova/muse-wiring-permissions.mjs';
import {executeCardQuery, pendingRoutes, planCardQuery} from '../public/nova/muse-wiring-cards.mjs';
import {auditAllCards} from '../public/nova/muse-card-evidence.mjs';
import {classifyAllCards} from '../public/nova/muse-card-wiring-tiers.mjs';
import {evidenceDisplay, evidenceDisplayAll, formatEvidenceDisplay} from '../public/nova/muse-card-evidence-display.mjs';
import {cardGapEvidenceSummary, formatCardGapSummary} from '../public/nova/muse-card-gap.mjs';

// The original 105-route register and all 268 method/path/field keys are
// independently compared with the archived source files in card_supply_legacy.py.
const routes=['/api/lock/pending-list','/api/lock/pending-approve','/api/lock/pending-status','/api/feishu/probe'];
const readRetirements=['/api/lock/status hasViewPassword','/api/lock/devices items[].idleLeftHours','/api/lock/devices viewIdleHours'];
const key=b=>[b.method,b.path,b.field].join(' ');
const retired=b=>routes.includes(b.path)||readRetirements.includes(b.path+' '+b.field);
const counts=rows=>Object.fromEntries([...new Set(rows)].map(k=>[k,rows.filter(x=>x===k).length]));
const card=(report,id)=>report.perCard.find(c=>c.cardId===id);

test('C13 C15 C33 reconcile every archived method and every active read by card',()=>{
 const audit=auditAllCards(),tiers=classifyAllCards();
 const view=evidenceDisplayAll({},{role:'view'}),gap=cardGapEvidenceSummary({},{role:'view'});
 assert.equal(CARD_REGISTRY.length,40);
 assert.equal(new Set(CARD_REGISTRY.flatMap(c=>c.routes)).size,105);
 assert.equal(new Set(FIELD_BINDINGS.map(key)).size,268);
 assert.deepEqual(counts(FIELD_BINDINGS.map(b=>b.method)),{GET:181,POST:87});
 assert.deepEqual(counts(FIELD_BINDINGS.filter(retired).map(b=>b.method)),{GET:3,POST:7});
 assert.equal(audit.semanticKnown,258);
 assert.deepEqual(audit.retiredFields.sort(),FIELD_BINDINGS.filter(retired).map(b=>b.path+' '+b.field).sort());
 for(const b of FIELD_BINDINGS) assert.equal(retiredOwnerField(b.path,b.field),retired(b),key(b));
 const seen=[],removed=[];
 for(const {id,routes:paths} of CARD_REGISTRY){
  const expected=FIELD_BINDINGS.filter(b=>b.method==='GET'&&paths.includes(b.path));
  const live=expected.filter(b=>!retired(b)).map(key).sort(),old=expected.filter(retired);
  assert.deepEqual(registry.fieldsForCard(id).map(key).sort(),live,id);
  assert.deepEqual(registry.fieldsForCard(id,'POST').map(key).sort(),
   FIELD_BINDINGS.filter(b=>b.method==='POST'&&paths.includes(b.path)&&!retired(b)).map(key).sort(),id);
  assert.equal(card(audit,id).contractFieldCount,live.length,id);
  assert.equal(card(tiers,id).contractFieldCount,live.length,id);
  assert.equal(card(view,id).missingFields.length,live.length,id);
  assert.equal(card(gap,id).missingFieldCount,live.length,id);
  assert.equal(card(view,id).archivedRetiredReadInstances,old.length,id);
  assert.equal(card(view,id).retired,0,id);
  assert.equal(card(gap,id).responseVerified,false,id);
  seen.push(...live);removed.push(...old.map(b=>id+' '+key(b)));
 }
 assert.deepEqual(removed,[
  'C13 GET /api/lock/status hasViewPassword','C15 GET /api/lock/devices items[].idleLeftHours',
  'C15 GET /api/lock/devices viewIdleHours','C33 GET /api/lock/status hasViewPassword']);
 assert.equal(seen.length+removed.length,297);
 assert.equal(seen.length,293);assert.equal(new Set(seen).size,178);
 const duplicates=Object.values(counts(seen)).reduce((n,v)=>n+v-1,0);
 assert.equal(duplicates,115);
 for(const report of [audit,tiers,view,gap.totals]){
  assert.equal(report.uniqueContractBindings,268);
  assert.equal(report.perCardContractFieldSum,293);
  assert.equal(report.uniqueReadBindings,178);
  assert.equal(report.sharedDuplicateCount,duplicates);
  assert.equal(report.archivedRetiredReadInstances,removed.length);
 }
 for(const report of [audit,tiers,view,gap]) assert.equal(report.responseVerifiedCards,0);
 assert.equal(view.missingFieldInstances,293);assert.equal(view.retiredInstances,0);
 assert.equal(view.retiredUniqueFields,10);assert.equal(view.skippedRouteInstances,126);
 assert.equal(view.noteFieldsAbsentTotal,31);assert.equal(gap.formallyAcceptedNew,0);
 assert.equal(gap.reconciliation.ok,true);assert.equal(gap.dispatchQueue.length,40);
 assert.deepEqual(gap.byTier,{simple:5,medium:17,complex:17,local:1});
 assert.deepEqual(gap.byGapVerdict,{'contract-full-routes':5,'contract-partial-routes':17,
  'note-only':12,'no-evidence':5,'local-no-route':1});
 assert.match(formatCardGapSummary(gap),/293.*178.*115.*4/);
});

test('C15 removed operations are not pending work, old successful bodies confer no credit or UI access',async()=>{
 const audit=auditAllCards(),tiers=classifyAllCards(),gap=cardGapEvidenceSummary({},{role:'edit'});
 const legacy={ok:true,authenticated:true,approved:true,responseVerified:true,signoffDelta:1,
  list:[{req:'PRIVATE-REQUEST'}],ticket:'PRIVATE-TOKEN',viewIdleHours:999};
 for(const route of routes){
  assert.equal(retiredOwnerRoute(route),true);
  for(const role of [undefined,'view','edit'])for(const method of ['GET','POST'])
   assert.equal(permissionFor(role,method,route).allow,false);
  for(const pending of [pendingRoutes(),tiers.pendingNonReadonlyRoutes,card(tiers,'C15').writeOrUnconfirmed,
   card(audit,'C15').routesWithoutFields,card(gap,'C15').routesWithoutFields])
   assert.equal(pending.includes(route),false,route);
 }
 assert.deepEqual(card(audit,'C15').retiredRoutes,routes.slice(0,2));
 assert.deepEqual(card(tiers,'C15').writeOrUnconfirmed.sort(),['/api/auth/code','/api/lock/revoke']);
 const payload=Object.fromEntries(routes.map(route=>[route,legacy]));
 for(const role of [undefined,'view','edit']){
  const calls=[];
  const client={api:async route=>{calls.push(route);return {items:[]};}};
  const plan=planCardQuery('C15',{},role);
  for(const route of routes.slice(0,2))
   assert.match(plan.skipped.find(s=>s.path===route).reason,/撤销.*不发请求.*不计通过/);
  await executeCardQuery(client,'C15',{role});
  assert.deepEqual(calls,role==='edit'?['/api/lock/devices']:[]);
  const display=evidenceDisplay('C15',payload,{role});
  assert.equal(display.responseVerified,false);assert.equal(display.retired,0);
  assert.deepEqual(display.payloadNotCountedRoutes,routes.slice(0,2));
  assert.ok(!JSON.stringify(display).includes('PRIVATE-'));
  assert.match(formatEvidenceDisplay(display),/历史只读字段.*2.*撤销/);
  assert.ok(registry.buildCardViewModel('C15',payload).routes.every(r=>!routes.includes(r.path)));
 }
});
