import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const dir = pathToFileURL(process.cwd()+'/V6_BO/public/nova/').href;
const mod = n => import(dir+n+'.mjs');
const {FOUR_STATE_ITEMS} = await mod('muse-wiring-batch16');
const {C329_BINDINGS,audit1229} = await mod('muse-wiring-runtime');
const {dispatchTruthFor,dispatchByTruth,summarizeDispatchTruth} = await mod('muse-dispatch-truth');
const {producerFor,p3a58For,p3bc15For,p1b82For} = await mod('muse-integration-hub');
const {P1B_BACKEND10_IDS} = await mod('muse-p1b-backend10-isolation');
const {semanticSpecFor} = await mod('muse-wiring-semantics');
globalThis.fetch=()=>{throw new Error('network prohibited')};
const audit = audit1229({fourStateItems:FOUR_STATE_ITEMS,bindings329:C329_BINDINGS});
const usedIds = new Set(readFileSync('docs/validation/fayo-168-20261217/items.csv','utf8').trimEnd().split(/\r?\n/).slice(1).map(line=>line.split(',')[0]));
const rows=[];
for (const id of usedIds) {
 const a=audit.items.find(r=>r.id===id), c=C329_BINDINGS.find(r=>r.id===id);
 const truth=dispatchTruthFor(id), e=dispatchByTruth(id,{},{}), r=e.result??e;
 const prod=producerFor(id);
 const marks=[p3a58For(id)&&'p3a58',p3bc15For(id)&&'p3bc15',p1b82For(id)&&'p1b82',P1B_BACKEND10_IDS.includes(id)&&'backend10',prod?.autonomy==='isolated-contract'&&'producer'].filter(Boolean);
 const isolated=['p3a-write-isolated','p1b82-isolation'].includes(truth.ownerRoute)||r.proof==='isolated'||r.countsAsReal===false||marks.length>0;
 rows.push({id,declared:a?.level,ledger:a?.ledger,handler:a?.handler,spec:c&&semanticSpecFor(c)?.kind,owner:truth.owner,route:truth.ownerRoute,state:r.state??r.status??null,ok:r.ok??null,wired:r.wired??null,proof:r.proof??null,reason:r.reason??'',marks,prod:prod??null,layer:isolated?'隔离层':truth.owner?'已接可达':'未接',shadowed:truth.shadowed.length});
}
console.log(JSON.stringify({rows,summary:summarizeDispatchTruth(), synthetic:audit.items.filter(x=>!usedIds.has(x.id)).length},null,2));
