'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {pathToFileURL}=require('node:url');
const root=path.resolve(__dirname,'..');
test('backend selection works in an isolated directory with no public UI tree',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-core-independent-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'rules.mjs');fs.copyFileSync(path.join(root,'src/core/system-pick-rules.mjs'),file);
 const rules=await import(pathToFileURL(file));
 const rows=[{code:'000001',name:'正常股票',score:80,paths:['低位启动']},{code:'000002',name:'ST风险',score:99}];
 assert.equal(rules.topSystemPicks(rows).length,1);assert.equal(rules.topSystemPicks(rows)[0].code,'000001');
 assert.deepEqual(rules.pickReasons(rows[0]),['低位启动']);assert.equal(rules.systemPickDay(rows[0],'20261210'),'2026-12-10');
});
test('current browser compatibility projection retains identical original pure rules',async()=>{
 const core=await import('../src/core/system-pick-rules.mjs'),view=await import('../public/nova/system-picks.mjs');
 for(const name of ['eligiblePick','pickReasons','topSystemPicks','systemPickDay'])assert.equal(core[name].toString(),view[name].toString(),name);
 const server=fs.readFileSync(path.join(root,'server.js'),'utf8');
 assert.match(server,/const loadSystemPickRules = \(\) => import\('\.\/src\/core\/system-pick-rules\.mjs'\)/);
});
