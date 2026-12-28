import {registry} from './muse-wiring-registry.mjs';
import {retiredOwnerItem,retiredOwnerField} from './muse-wiring-permissions.mjs';
import {fieldSemantic} from './muse-wiring-field-semantics.mjs';
import {auditMarketTimeliness} from './muse-batch82-market-timeliness.mjs';

// Same-basis verification references, not extra fetches or claims of data provenance.
const references={
 15:[14],25:[32,21,24],26:[19],28:[27],30:[29,31],37:[34,36],41:[38,40,42],
 43:[38,42,19,21,29],44:[38,42,19,21,29],45:[38,42,19,21,29],62:[59],
 104:[105,103],105:[101,102],106:[101,102,105],116:[117,120,121,122],122:[123],
 136:[134,135],139:[137,136],141:[136],145:[143,144,146,147,148],150:[136],
 157:[152,154,155,156],158:[152,155,156],168:[167,169],170:[167,173,174],
 172:[171,167],176:[167,168,169],177:[176],217:[214,215,216],223:[224]
};
// Board lists cannot certify zero hits without checking freeze/retention/fallback.
for(const start of [178,187,196,205,225,234,243,251]){
 const frozen=start+(start<243?5:4);
 references[start]=[start+2,frozen,frozen+1,frozen+2];
 references[start+1]=[start];
 references[frozen+2]=[frozen+3];
}

// FD numbers follow the original immutable register. The validation script
// checks every tuple (including method and affected cards) against items.csv.
export function fieldDependencies(){
 const bindings=new Map();
 for(const card of registry.cards)for(const method of ['GET','POST']){
  for(const field of registry.fieldsForCard(card.id,method)){
   if(!bindings.has(field))bindings.set(field,[]);
   bindings.get(field).push(card.id);
  }
 }
 const rows=registry.fields.map((f,i)=>{
  const id='FD'+String(i+1).padStart(3,'0');
  const meta=fieldSemantic({id,method:f.method,route:f.path,path:f.field});
  // Keep the original graph and numbers. Only an exact retired binding may
  // lack a live dictionary entry. A mismatch still invalidates the lookup.
  const retired=retiredOwnerItem(id);
  // Retired fields have no live bindings. Resolve only their historical card IDs.
  const cards=retired?registry.cardsForRoute(f.method+" "+f.path).map(card=>card.id):bindings.get(f);
  if(!cards?.length||meta.typeSource!=='registry'||retired!==retiredOwnerField(f.path,f.field)||
    meta.meaningSource!==(retired?'retired':'dictionary'))throw Error('字段定义缺失');
  return {id,retired,method:f.method,route:f.path,field:f.field,interface:f.method+' '+f.path,
    cards,impact:cards.join('、'),calc:meta.calc,meaning:meta.meaning,unit:meta.unit,
    type:f.type,permission:f.permission,timing:meta.freshness.note};
 });
 for(const row of rows){
  const parents=rows.filter(p=>p.interface===row.interface&&row.field.startsWith(p.field+'.'));
  row.parents=parents.map(p=>p.id);
  row.checks=(references[Number(row.id.slice(2))]||[]).map(i=>rows[i-1].id);
  row.deps=['ext:'+row.interface,...row.parents,...row.checks];
  row.affected=[];
 }
 if(!auditMarketTimeliness('MD27',{indicators:rows}).ok)throw Error('字段依赖不完整');
 const byId=new Map(rows.map(row=>[row.id,row]));
 for(const row of rows)for(const id of row.deps.slice(1))byId.get(id).affected.push(row.id);
 return rows;
}
