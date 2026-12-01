'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {execFileSync}=require('node:child_process');
const ts=require('../V6_WEB/node_modules/typescript');
const {audit,parseTree,blobId,resolveLocal,scanJs}=require('./fayo-source-audit');
function fixture(t){
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-tree-audit-'));t.after(()=>fs.rmSync(temp,{recursive:true,force:true}));
 const root=path.join(temp,'repo');fs.mkdirSync(root);const git=(...args)=>execFileSync('git',['-C',root,...args],{stdio:['ignore','pipe','pipe']}).toString().trim();
 git('init','-q');git('config','user.name','fixture');git('config','user.email','fixture@example.invalid');
 const write=(p,c)=>{const f=path.join(root,p);fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,c);};
 write('V6_BO/src/main.js',"const {go}=require('./helper'); go();\n");write('V6_BO/src/helper.js','exports.go=()=>1;\n');
 write('V6_BO/src/check.py','from . import helper\nx=1\n');write('V6_BO/src/helper.py','x=1\n');
 write('archive/bad.js','const = 1;');write('data.json','{"a":1}');write('text.txt','synthetic fixture');
 git('add','.');git('commit','-qm','fixture');return {root,write,sha:git('rev-parse','HEAD'),out:n=>path.join(temp,'report-'+n),git};
}
test('Git inventory matches actual bytes and records static dependency/call candidates without certifying runtime or logic',t=>{
 const f=fixture(t),out=f.out(1),s=audit({root:f.root,out,expectedSha:f.sha,ts});
 assert.equal(s.entries,7);assert.equal(s.integrity.matched,7);assert.equal(s.hardFailures,0);assert.equal(s.staticFindingsNeedReview,1);assert.equal(s.fullLogicAuditCertified,false);
 const rows=fs.readFileSync(path.join(out,'inventory.jsonl'),'utf8').trim().split('\n').map(JSON.parse);
 assert.equal(rows.find(r=>r.path==='text.txt').staticStatus,'not-checked-file-type');
 assert.equal(rows.find(r=>r.path==='V6_BO/src/check.py').staticStatus,'parsed');
 const edges=fs.readFileSync(path.join(out,'dependencies.jsonl'),'utf8').trim().split('\n').map(JSON.parse);
 assert.ok(edges.some(e=>e.from==='V6_BO/src/main.js'&&e.to==='V6_BO/src/helper.js'&&e.kind==='binding-call-candidate'));
 assert.ok(edges.some(e=>e.to==='V6_BO/src/helper.py'&&e.kind==='python-import-candidate'));
 assert.ok(rows.every(r=>r.logicStatus==='unrecorded'));
});
test('mismatched bytes, missing files and wrong checkout SHA cannot be certified',t=>{
 const f=fixture(t);f.write('text.txt','changed');fs.unlinkSync(path.join(f.root,'data.json'));
 const s=audit({root:f.root,out:f.out(2),expectedSha:f.sha,ts});
 assert.equal(s.hardFailures,2);assert.equal(s.integrity['mismatch-or-unreadable'],2);
 assert.throws(()=>audit({root:f.root,out:f.out(3),expectedSha:'wrong',ts}),/SHA/);
 assert.throws(()=>audit({root:f.root,out:path.join(f.root,'report'),expectedSha:f.sha,ts}),/outside/);
});
test('active syntax errors fail the added check and exact review records become stale on changed blob',t=>{
 const f=fixture(t),reviewFile='review.json',original=f.git('rev-parse','HEAD:V6_BO/src/main.js');
 f.write('V6_BO/src/main.js','const = 1;');f.write(reviewFile,JSON.stringify([{path:'V6_BO/src/main.js',blobSha:original,status:'targeted-logic-review',findingIds:['EXAMPLE']}]));
 f.git('add','.');f.git('commit','-qm','changed');const out=f.out(4);
 const s=audit({root:f.root,out,expectedSha:f.git('rev-parse','HEAD'),ts,reviewFile});
 assert.equal(s.hardFailures,1);assert.equal(s.logicStatus['review-stale'],1);
});
test('tree parser and relative module resolver reject escape paths and do not invent unresolved edges',()=>{
 const id=blobId(Buffer.from('x'));const rows=parseTree(Buffer.from('100644 blob '+id+' 1\tfile.js\0'));
 assert.equal(rows[0].path,'file.js');assert.throws(()=>parseTree(Buffer.from('100644 blob '+id+' 1\t../escape\0')));
 assert.equal(resolveLocal('a/main.js','../../secret',new Set(['secret'])),null);
 const r=scanJs(ts,'a/main.js',"require('./missing'); import(name);",new Set());
 assert.equal(r.unresolvedRelative,1);assert.equal(r.dynamicModuleSites,1);assert.equal(r.deps.length,0);
});
