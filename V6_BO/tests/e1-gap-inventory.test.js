'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const {audit,gapMarkers}=require('../scripts/audit-evidence-call-sites');
test('gap markers give line coordinates and counts, never raw text',()=>{
 const r=gapMarkers('const x="待核验";\n// missing-evidence and stale\nconst secret="unknown PRIVATE";\nplain',{limit:2});
 assert.deepEqual(r.rows,[{line:1,categories:['pending']},{line:2,categories:['missing','stale']}]);
 assert.equal(r.counts.unknown,1);assert.equal(r.omitted,1);assert.equal(JSON.stringify(r).includes('PRIVATE'),false);
});
test('zero row budget still accounts for every matched line',()=>{
 const r=gapMarkers('冲突\n未知\n证据不足',{limit:0});
 assert.deepEqual(r.rows,[]);assert.equal(r.omitted,3);assert.equal(r.counts.missing,1);assert.equal(r.counts.conflict,1);
});
test('legacy scan unchanged; expanded scan binds Python and frontend blobs and reports changed files',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'e1-gap-audit-'));
 const git=(...args)=>execFileSync('git',args,{cwd:root,stdio:'pipe',encoding:'utf8'});
 const write=(p,v)=>{const f=path.join(root,p);fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,v);};
 try{
  git('init','-q');git('config','user.name','E1 test');git('config','user.email','e1@example.invalid');
  write('V6_BO/server.js','const status="unknown";\n');
  write('V6_BO/scripts/demo.py','status = "待核验"\n');
  write('V6_BO/public/view.html','<p>证据不足</p>\n');
  write('V6_BO/data/private.json','{"status":"unknown"}');
  git('add','.');git('commit','-qm','fixture');
  const old=audit(root);assert.equal(old.trackedCodeFiles,1);assert.equal(old.gapInventory,undefined);
  const full=audit(root,{includeGapInventory:true});
  assert.equal(full.gapInventory.complete,true);assert.equal(full.gapInventory.rows.length,3);
  assert.equal(full.gapInventory.revision,git('rev-parse','HEAD').trim());
  assert.equal(full.gapInventory.rows.every(r=>/^[a-f0-9]{40,64}$/.test(r.blob)),true);
  assert.equal(full.gapInventory.files.some(r=>r.file.includes('/data/')),false);
  write('V6_BO/public/view.html','<p>changed</p>');
  const changed=audit(root,{includeGapInventory:true});assert.equal(changed.gapInventory.complete,false);
  assert.equal(changed.skips.some(r=>r.file==='V6_BO/public/view.html'&&r.reason==='working-tree-does-not-match-head'),true);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});
