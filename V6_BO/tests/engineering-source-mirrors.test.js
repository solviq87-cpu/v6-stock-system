'use strict';
// The standalone browser research bundle retains deliberate copies of pure
// engine modules. A changed canonical implementation must not silently leave
// an old copy behind. This file is the registry for every BO/WEB same-name
// source pair under V6_BO/src and V6_WEB/src: byte-identical mirrors are
// listed in `pairs`, deliberate heterogeneous projections in `heterogeneous`
// with their equivalence guard. The registry test below fails when a new
// same-name pair appears without registration, so a future mirror cannot be
// added unnoticed. Phase4-execution-limit-integrity.test.js additionally
// asserts the historical-session/a-share-price-limit/
// historical-execution-price-basis bytes in its behavioral context; this
// registry does not replace that guard.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'../..');
const pairs=[
 ...['a-share-patterns.js','feed-quality.js','historical-indicators.js','historical-session.js',
     'kline-bar-validation.js','model-evidence-clock.js','model-features.js','model-selection-conditions.js',
     'research-context-evidence.js']
  .map(name=>['V6_BO/src/strategy/'+name,'V6_WEB/src/vendor/'+name]),
 ...['a-share-calendar.js','a-share-price-limit.js','historical-execution-price-basis.js','observed-market-timing.js']
  .map(name=>['V6_BO/src/core/'+name,'V6_WEB/src/core/'+name]),
 ['V6_BO/strategies/extended-factor-pack.json','V6_BO/public/assets/v6-extended-factors.json']
];
// Deliberate non-identical projections. Each entry must name why byte
// identity is wrong and where the equivalence of the shared contract is
// enforced; the registry test verifies that guard still exists.
const heterogeneous=[
 {
  name:'historical-universe.js',
  canonical:'V6_BO/src/core/historical-universe.js',
  mirror:'V6_WEB/src/vendor/historical-universe.js',
  // The browser copy is the pure validation/observation prefix of the
  // backend module and exports only validateUniverseHistory and
  // universeObservation; the full security-master/settlement/fee coverage
  // certification (historicalUniverseCoverage,
  // auditHistoricalRosterCompleteness) stays a backend-only import/backtest
  // gate and must not ship to the browser. See V6_WEB/src/vendor/SOURCE.md.
  reason:'browser prefix projection; backend-only coverage certification is not mirrored',
  equivalence:'V6_BO/tests/browser-contract-parity.test.js'
 }
];
for(const [canonical,mirror] of pairs)test('shared source stays byte-identical: '+mirror,()=>{
 for(const file of [canonical,mirror])assert.ok(fs.lstatSync(path.join(root,file)).isFile(),'expected an ordinary source file: '+file);
 const source=fs.readFileSync(path.join(root,canonical)),copy=fs.readFileSync(path.join(root,mirror));
 assert.ok(source.length>0&&source.equals(copy),'source drift: '+canonical+' -> '+mirror+'; review compatibility and update the dependent mirror in the same change');
});
function jsSourcesByName(sideRoot){
 const byName=new Map();
 const walk=dir=>{
  for(const entry of fs.readdirSync(dir,{withFileTypes:true})){
   const file=path.join(dir,entry.name);
   if(entry.isDirectory())walk(file);
   else if(entry.isFile()&&entry.name.endsWith('.js')){
    const relative=path.relative(root,file).split(path.sep).join('/');
    if(!byName.has(entry.name))byName.set(entry.name,[]);
    byName.get(entry.name).push(relative);
   }
  }
 };
 walk(path.join(root,sideRoot));
 for(const files of byName.values())files.sort();
 return byName;
}
test('every BO/WEB same-name source is registered as a mirror or heterogeneous projection',()=>{
 const bo=jsSourcesByName('V6_BO/src'),web=jsSourcesByName('V6_WEB/src');
 const actual={};
 for(const name of [...bo.keys()].filter(name=>web.has(name)).sort())
  actual[name]={bo:bo.get(name),web:web.get(name)};
 const registered={};
 const register=(name,canonical,mirror)=>{
  assert.ok(!registered[name],'duplicate mirror registration: '+name);
  registered[name]={bo:[canonical],web:[mirror]};
 };
 for(const [canonical,mirror] of pairs)
  if(canonical.startsWith('V6_BO/src/')&&mirror.startsWith('V6_WEB/src/'))
   register(path.basename(canonical),canonical,mirror);
 for(const entry of heterogeneous){
  register(entry.name,entry.canonical,entry.mirror);
  assert.ok(entry.reason&&entry.equivalence,'heterogeneous projection needs a reason and an equivalence guard: '+entry.name);
  const guard=fs.readFileSync(path.join(root,entry.equivalence),'utf8');
  assert.ok(guard.includes(entry.name),'equivalence guard no longer covers '+entry.name+': '+entry.equivalence);
  for(const file of [entry.canonical,entry.mirror])
   assert.ok(fs.lstatSync(path.join(root,file)).isFile(),'expected an ordinary source file: '+file);
 }
 assert.deepEqual(actual,registered,
  'unregistered BO/WEB same-name source pair: add byte-identical mirrors to pairs, or register the heterogeneous reason and equivalence guard');
});
