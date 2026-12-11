'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const path=require('node:path');
const root=path.resolve(__dirname,'../..');
const research=path.join(root,'docs/research/fayo-capability-fusion-20261211');
test('published fusion artifacts pass complete manifest verification through the permanent npm consumer',()=>{
 const out=execFileSync('npm',['run','research:fusion:verify'],{cwd:root,encoding:'utf8',timeout:30000});
 assert.match(out,/SHA256\/大小\/完整文件集合通过/);
});
test('portable fusion verifier rejects changed facts, missing or extra evidence and escaped paths without Git history',()=>{
 execFileSync('python3',[path.join(research,'test-maintenance.py')],{cwd:root,encoding:'utf8',timeout:30000});
});
