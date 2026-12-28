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
 for(const name of ['decision-model.mjs','system-pick-rules.mjs','decision-quote-receipt.js','quote-observation-view.js','a-share-calendar.js','refresh-cadence.js','market-evidence-quality.js'])fs.copyFileSync(path.join(root,'src/core',name),path.join(dir,name));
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

test('shortline calculations retain reviewed source parity without importing UI renderers',async()=>{
 const {names,modelSource}=require('./helpers/shortline-model-parity');
 for(const name of names){
  const backend=path.join(root,'src/core',name+'.mjs');
  const source=fs.readFileSync(backend,'utf8');
  assert.equal(source,modelSource(name),name);
  assert.doesNotMatch(source,/\b(?:innerHTML|document|querySelector)\b|(?:from|import\()\s*['"][^'"]*public\//,name);
  const current=await import(pathToFileURL(backend));
  const browser=await import(pathToFileURL(path.join(root,'public/nova',name+'.mjs')));
  for(const [key,value] of Object.entries(current)){
   if(typeof value==='function')assert.equal(value.toString(),browser[key].toString(),name+' '+key);
  }
 }
 assert.deepEqual(fs.readFileSync(path.join(root,'src/core/shortline/sample-kline.csv')),
  fs.readFileSync(path.join(root,'public/nova/shortline/sample-kline.csv')));
 const {files}=require('../src/core/evolution-diagnostic-version').diagnosticImplementationManifest();
 assert.ok(files.some(f=>f.path==='src/core/shortline/learning.mjs'));
 assert.ok(files.some(f=>f.path==='src/core/shortline/backtest.mjs'));
 assert.deepEqual(files.filter(f=>f.path.startsWith('public/')),[]);
});

test('without any public tree, native research persists an isolated demo and reopens it in a fresh process',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-backend-isolated-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const sub of ['src','strategies','config'])fs.cpSync(path.join(root,sub),path.join(dir,sub),{recursive:true});
 for(const name of fs.readdirSync(root).filter(n=>n.endsWith('.js')||n==='package.json'))
  fs.copyFileSync(path.join(root,name),path.join(dir,name));
 const run=write=>cp.execFileSync(process.execPath,['--input-type=module','-e',`
  import assert from 'node:assert/strict';
  import fs from 'node:fs';
  import net from 'node:net';
  import path from 'node:path';
  net.Socket.prototype.connect=()=>{throw Error('NETWORK_FORBIDDEN');};
  const {shortlineJob}=await import('./src/research/shortline/store.mjs');
  const {parseSelectionCommand}=await import('./src/core/command-selection.mjs');
  assert.equal(parseSelectionCommand('精选评分前5').ok,true);
  await import('./src/core/research-review.mjs');
  await import('./src/research/shortline/center-feedback.mjs');
  const root=path.resolve('books');
  const main=await shortlineJob({root});
  assert.equal(main.state.bars.length,0);
  const demo=await shortlineJob({root,book:'demo',input:${write?"{revision:0,action:'book:demo',payload:{}}":'undefined'}});
  assert.equal(demo.state.scope,'demo');assert.ok(demo.state.bars.length>0);
  assert.equal(demo.state.canTrade,false);assert.equal(demo.state.canNotify,false);
  const home=await shortlineJob({root,book:'demo',view:'home'});
  assert.equal(home.ok,true);assert.equal(home.result.revision,demo.state.revision);
  assert.equal((await shortlineJob({root,view:'notices'})).ok,true);
  assert.equal((await shortlineJob({root})).state.bars.length,0);
  assert.equal(fs.existsSync('public'),false);
  process.stdout.write(JSON.stringify([demo.state.revision,demo.state.bars.length,demo.state.trades.length]));
 `],{cwd:dir,encoding:'utf8',timeout:25000});
 const saved=run(true);assert.equal(run(false),saved);
});
