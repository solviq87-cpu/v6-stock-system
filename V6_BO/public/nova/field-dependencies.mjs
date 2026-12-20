import {registry} from './muse-wiring-registry.mjs';
import {fieldSemantic} from './muse-wiring-field-semantics.mjs';
import {auditMarketTimeliness} from './muse-batch82-market-timeliness.mjs';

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
  const id='FD'+String(i+1).padStart(3,'0'),cards=bindings.get(f);
  const meta=fieldSemantic({id,method:f.method,route:f.path,path:f.field});
  if(!cards?.length||meta.typeSource!=='registry'||meta.meaningSource!=='dictionary')throw Error('字段定义缺失');
  return {id,method:f.method,route:f.path,field:f.field,interface:f.method+' '+f.path,
    cards,impact:cards.join('、'),calc:meta.calc,meaning:meta.meaning,unit:meta.unit,
    type:f.type,permission:f.permission,timing:meta.freshness.note};
 });
 for(const row of rows){
  const parents=rows.filter(p=>p.interface===row.interface&&row.field.startsWith(p.field+'.'));
  row.deps=['ext:'+row.interface,...parents.map(p=>p.id)];
 }
 if(!auditMarketTimeliness('MD27',{indicators:rows}).ok)throw Error('字段依赖不完整');
 return rows;
}
