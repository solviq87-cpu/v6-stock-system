// node card-replay.mjs <isolated #1149 checkout> > card-replay.json
// Reads the literal archived rows without evaluating test source or sending requests.
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const tree=resolve(process.argv[2],'V6_BO');
const loadModule=file=>import(pathToFileURL(resolve(tree,'public/nova',file)));
const {buildRealSupplyB,verifyRealCardsB}=await loadModule('muse-real-cards-b.mjs');
const {fieldSemantic}=await loadModule('muse-wiring-field-semantics.mjs');
const {verifyCardWithTier}=await loadModule('muse-card-tier-verify.mjs');
const {FIELD_BINDINGS}=await loadModule('muse-wiring-registry.mjs');
const raw=readFileSync(resolve(tree,'test/muse-real-cards-b.test.mjs'),'utf8');
const sinaText=[...raw.matchAll(/^ '(var hq_str_[^']+)'/gm)].map(m=>m[1]).join('\n');
const tencentTexts=Object.fromEntries([...raw.matchAll(/^ ((?:sh|sz)\d{6}): '(v_[^']+)'/gm)].map(m=>[m[1],m[2]]));
const dailyPayload=JSON.parse(raw.match(/^const DAILY = (.+);$/m)[1]);
const fetchedAt=raw.match(/fetchedAt: '([^']+)'/)[1];
const s=buildRealSupplyB({sinaText,tencentTexts,dailyPayload,fetchedAt});
assert.equal(s.gaps.length,0);
const now=Date.parse(s.fetchedAt);
const review=verifyRealCardsB(s,{now});
assert.deepEqual([review.cards,review.uniqueReadBindings,review.rawValued,review.valued,review.missing,
  review.undecided,review.responseVerifiedCards,review.signoffDelta],[40,181,42,38,255,4,0,0]);
const dictionary=FIELD_BINDINGS.map((b,index)=>{
  const {meaning,unit,calc,meaningSource}=fieldSemantic({method:b.method,route:b.path,path:b.field});
  assert.equal(meaningSource,'dictionary');
  return {id:'FD'+String(index+1).padStart(3,'0'),...b,meaning,unit,calc};
});
const index=new Map(dictionary.filter(b=>b.method==='GET').map(b=>[b.path+' '+b.field,b.id]));
const fields=[];
for(const {cardId} of review.perCard){
  const verify=tradeDay=>verifyCardWithTier(cardId,s.payloadByRoute,{now,role:'view',tradeDay}).fieldStates||[];
  const dated=verify(s.tradeDay);
  // A rejected or missing market snapshot supplies no trusted session anchor.
  const withoutSession=verify(null);
  for(const [i,f] of dated.entries()){
    const b=withoutSession[i];
    assert.equal(b.route,f.route);
    assert.equal(b.field,f.field);
    const id=index.get(f.route+' '+f.field);
    assert.ok(id);
    fields.push({cardId,id,route:f.route,field:f.field,dated:f.state,noSession:b.state});
  }
}
assert.equal(fields.length,297);
assert.equal(fields.filter(f=>f.noSession==='ok').length,33);
console.log(JSON.stringify({fetchedAt,dictionary,fields,review},null,2));
