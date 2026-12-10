'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const root=path.resolve(__dirname,'..');
const os=require('node:os'),{pathToFileURL}=require('node:url');
test('real CJS consumers load with public modules and network denied',()=>{
 const consumers=['./src/core/intelligence-templates','./src/core/public-quote-probe','./src/research/shortline-v6-data','./src/research/shortline-market-backfill','./src/server/stock-workbook-job','./src/core/intelligence-research','./src/core/evolution-model-causality','./src/core/intelligence-execution-validation','./src/core/research-stage4-crossasset','./src/core/local-model-learning-proposer','./src/core/factor-model-comparison','./src/core/evolution-market-evidence','./src/core/evolution-research-statistics','./src/core/decision-plan-research','./src/core/fayo-research-governance','./src/core/intelligence-evolution','./src/core/probability-reliability-sources','./src/core/research-stage4-validation-review'];
 const script=`const Module=require('node:module'),path=require('node:path');
 const publicRoot=path.resolve('public')+path.sep,load=Module._load;
 Module._load=function(request,parent,isMain){
  const resolved=Module._resolveFilename(request,parent,isMain);
  if(typeof resolved==='string'&&resolved.startsWith(publicRoot))throw Error('PUBLIC_TREE_FORBIDDEN');
  return load.apply(this,arguments);
 };
 for(const name of ['node:http','node:https'])require(name).request=()=>{throw Error('NETWORK_FORBIDDEN');};
 require('node:net').Socket.prototype.connect=()=>{throw Error('NETWORK_FORBIDDEN');};
 for(const name of ${JSON.stringify(consumers)})if(!require(name))throw Error('MISSING_CONSUMER');
 process.stdout.write('loaded-original-consumers');`;
 assert.equal(cp.execFileSync(process.execPath,['-e',script],{cwd:root,encoding:'utf8',timeout:15000}),'loaded-original-consumers');
});
test('current pure browser mirrors and backend models retain identical algorithms and contracts',async()=>{
 const pairs=[['public/nova/shortline/structure-core.js','src/core/shortline-structure.js'],['public/nova/shortline/numeric-factors.js','src/core/numeric-factor-model.js'],['public/assets/stock-list-parser.js','src/core/stock-list-parser.js'],['public/nova/shortline/sample-quality.js','src/core/sample-quality.js'],['public/nova/shortline/catalog.json','src/core/shortline-factor-catalog.json'],['public/nova/shortline/pressure.js','src/core/shortline-pressure.js'],['public/nova/shortline/factor-dictionary.mjs','src/core/shortline-factor-dictionary.mjs']];
 for(const [browser,backend] of pairs){
  assert.deepEqual(fs.readFileSync(path.join(root,backend)),fs.readFileSync(path.join(root,browser)),backend);
  if(browser.endsWith('.json'))continue;
  const before=browser.endsWith('.mjs')?await import(pathToFileURL(path.join(root,browser))):require(path.join(root,browser)),after=backend.endsWith('.mjs')?await import(pathToFileURL(path.join(root,backend))):require(path.join(root,backend));
  assert.deepEqual(Object.keys(after),Object.keys(before),backend);
  for(const key of Object.keys(before))if(typeof before[key]==='function')assert.equal(after[key].toString(),before[key].toString(),backend+':'+key);
 }
 const before=require('../public/assets/stock-provider-links'),after=require('../src/core/stock-provider-links');
 assert.deepEqual(Object.keys(after),['links']);assert.equal(after.links.toString(),before.links.toString());
 for(const code of ['600000','000001','688001','300001','920001','bad',null])assert.deepEqual(after.links(code),before.links(code));
});

test('the actual backend decision model imports from a directory containing no public tree',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-decision-no-public-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const name of ['decision-model.mjs','system-pick-rules.mjs'])fs.copyFileSync(path.join(root,'src/core',name),path.join(dir,name));
 const actual=await import(pathToFileURL(path.join(dir,'decision-model.mjs')));
 assert.ok(Object.keys(actual).length>1);assert.equal(actual.systemPickDay({},'20261210'),'2026-12-10');
});

test('ESM backend model bridges preserve the existing browser export contracts',async()=>{
 for(const [beforeName,afterName] of [['numeric-factors.mjs','numeric-factor-model.mjs'],['sample-quality.mjs','sample-quality.mjs'],['pressure.mjs','shortline-pressure.mjs']]){
  const before=await import('../public/nova/shortline/'+beforeName),after=await import('../src/core/'+afterName);
  assert.deepEqual(Object.keys(after),Object.keys(before));
  for(const key of Object.keys(before))if(typeof before[key]==='function')assert.equal(after[key].toString(),before[key].toString(),key);
 }
});
