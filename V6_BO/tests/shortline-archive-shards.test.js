'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {splitArchive,restoreArchive,rehearseArchive,MAX_SOURCE_BYTES}=require('../src/research/shortline-archive-shards');
const sha=x=>crypto.createHash('sha256').update(x).digest('hex');
const packet=extra=>{
 const state={scope:'live',schemaVersion:1,revision:42,market:[],marketHistory:[],checks:[],plans:[],trades:[],explanations:[],candidates:[],versions:[],notes:[],bars:[],corrections:[],checkins:[],...extra};
 return Buffer.from(JSON.stringify({digest:sha(JSON.stringify(state)),state}));
};
const fixture=()=>packet({marketHistory:Array.from({length:35},(_,i)=>({date:'2026-12-01',version:i,source:'原始数据'})),notes:[{text:'合成私密内容'}],unknown:{nested:[1,null,true]}});
const split=raw=>splitArchive(raw,{expectedSha256:sha(raw),partBytes:128});
const restore=(x,raw)=>restoreArchive(x.manifest,x.parts,{expectedSha256:sha(raw)});
const clone=x=>JSON.parse(JSON.stringify(x));
const rejects=fn=>assert.throws(fn,/SHORTLINE_ARCHIVE_REHEARSAL_INVALID/);
test('lossless semantic chunks preserve exact envelope bytes, array order and unknown metadata',()=>{
 const raw=fixture(),x=split(raw);assert.ok(x.manifest.partCount>10);
 assert.ok(x.parts.every(b=>b.length<=128));assert.deepEqual(restore(x,raw),raw);
 const history=x.manifest.fields.find(f=>f.key==='marketHistory');assert.equal(history.count,35);assert.ok(history.parts.length>1);
 assert.equal(x.manifest.fields.find(f=>f.key==='bars').parts.length,0);
 const report=rehearseArchive(raw,{expectedSha256:sha(raw),partBytes:128});
 assert.equal(report.roundTripExact,true);assert.equal(report.productionWrite,false);assert.equal(report.migrationApproved,false);
 assert.ok(!JSON.stringify(report).includes('合成私密内容'));assert.equal(report.remainingLegacyBytes,MAX_SOURCE_BYTES-raw.length);
});
test('missing, duplicate, extra, reordered or modified chunks fail closed',()=>{
 const raw=fixture(),x=split(raw),parts=x.parts;
 for(const bad of [parts.slice(1),[...parts,parts[0]],[parts[1],parts[0],...parts.slice(2)],[parts[1],...parts.slice(1)]])
  rejects(()=>restoreArchive(x.manifest,bad,{expectedSha256:sha(raw)}));
 const corrupt=parts.map(Buffer.from);corrupt[0][0]^=1;
 rejects(()=>restoreArchive(x.manifest,corrupt,{expectedSha256:sha(raw)}));
});
test('a rewritten manifest cannot authorize an untrusted original SHA or reorder records',()=>{
 const raw=fixture(),x=split(raw);rejects(()=>restoreArchive(x.manifest,x.parts,{}));
 rejects(()=>restoreArchive(x.manifest,x.parts,{expectedSha256:'0'.repeat(64)}));
 for(const modify of [m=>m.revision++,m=>m.sourceBytes++,m=>m.stateDigest='0'.repeat(64),m=>m.fields.reverse(),
  m=>m.fields.push(m.fields[0]),m=>m.fields.find(f=>f.key==='marketHistory').parts.reverse(),
  m=>m.fields.find(f=>f.key==='marketHistory').count++,m=>m.fields.find(f=>f.key==='marketHistory').parts[0].index++]){
  const m=clone(x.manifest);modify(m);rejects(()=>restoreArchive(m,x.parts,{expectedSha256:sha(raw)}));
 }
});
test('original digest, exact bytes, UTF-8 and schema must be valid before partitioning',()=>{
 const raw=fixture();rejects(()=>splitArchive(raw,{expectedSha256:'0'.repeat(64)}));
 const wrong=JSON.parse(raw);wrong.digest='0'.repeat(64);
 for(const bad of [Buffer.from(JSON.stringify(wrong)),Buffer.concat([raw,Buffer.from('\n')]),Buffer.concat([Buffer.from([0xff]),raw]),
  packet({revision:0}),packet({scope:'unknown'}),packet({marketHistory:null})])rejects(()=>split(bad));
});
test('oversize records and invalid limits do not truncate original evidence',()=>{
 const raw=packet({notes:[{text:'x'.repeat(512)}]});rejects(()=>split(raw));
 rejects(()=>splitArchive(raw,{expectedSha256:sha(raw),partBytes:0}));
 rejects(()=>splitArchive(raw,{expectedSha256:sha(raw),partBytes:9*1024*1024}));
 assert.deepEqual(restore(splitArchive(raw,{expectedSha256:sha(raw),partBytes:1024}),raw),raw);
});
test('near-capacity synthetic native archive can be split and reconstructed without changing one byte',()=>{
 const row={date:'2026-12-01',evidence:'x'.repeat(1024*1024-128)};
 const raw=packet({marketHistory:Array(63).fill(row)});
 assert.ok(raw.length>62*1024*1024&&raw.length<MAX_SOURCE_BYTES);
 const report=rehearseArchive(raw,{expectedSha256:sha(raw)});
 assert.equal(report.roundTripExact,true);assert.ok(report.partCount>=32);assert.ok(report.largestPartBytes<=2*1024*1024);
 assert.equal(report.fields.find(f=>f.key==='marketHistory').count,63);
});
