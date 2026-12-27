// Point to the candidate checkout. This only reads native registration data.
import {pathToFileURL} from 'node:url';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import path from 'node:path';
import assert from 'node:assert/strict';
const tree=path.resolve(process.argv[2]);
const file='V6_BO/public/nova/muse-wiring-registry.mjs';
const git=(...args)=>execFileSync('git',['-C',tree,...args],{encoding:'utf8',maxBuffer:1024*1024*2});
const sha=git('rev-parse','HEAD').trim();
const src=readFileSync(path.join(tree,file));
assert.equal(src.toString(),git('show','HEAD:'+file));
const {registry}=await import(pathToFileURL(path.join(tree,file)));
const cards=registry.cards.map(c=>({...c,fields:registry.fieldsForCard(c.id,'GET'),post:registry.fieldsForCard(c.id,'POST')}));
assert.equal(cards.length,40);
const flattened=(a,k)=>a.flatMap(c=>c[k].map(f=>[c.id,f.method,f.path,f.field]));
for(const [kind,size] of [['fields',297],['post',118]]){
 const assigned=flattened(cards,kind);
 assert.equal(assigned.length,size);
 assert.equal(new Set(assigned.map(f=>JSON.stringify(f))).size,size);
}
assert.equal(registry.fields.length,268);
console.log(JSON.stringify({sha,registryHash:createHash('sha256').update(src).digest('hex'),cards,original:registry.fields}));
