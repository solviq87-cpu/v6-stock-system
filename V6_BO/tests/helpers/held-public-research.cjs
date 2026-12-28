'use strict';
// Byte-preserving replays of the existing public archives. No network,
// missing document, publication time, price or strategy result is supplied.
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const {gunzipSync}=require('node:zlib'),crypto=require('node:crypto');
const Workspace=require('../../src/core/research-workspace'),Store=require('../../src/core/research-workspace-store');
const News=require('../../src/core/news-evidence-journal');
const validation=path.resolve(__dirname,'../../../docs/validation');
const json=file=>JSON.parse(fs.readFileSync(file));
const sha=raw=>crypto.createHash('sha256').update(raw).digest('hex');
function heldWorkspace(data){
 const held=path.join(validation,'fayo-intelligence-quality-20261130/live-intake');
 const root=path.join(data,'research-workspace');
 fs.mkdirSync(root,{recursive:true,mode:0o700});
 const receipt=json(path.join(held,'consumer-receipt.json')),index=json(path.join(held,'ARCHIVE_INDEX.json'));
 for(const row of index.items){
  assert.match(row.path,/^(?:archive\/00000[12]\.json\.gz|history-response\.json)$/);
  const original=fs.readFileSync(path.join(held,row.path));
  if(row.compressedSha256)assert.equal(sha(original),row.compressedSha256);
  const archived=row.path.startsWith('archive/');
  const bytes=archived?gunzipSync(original,{maxOutputLength:2*1024*1024}):original;
  assert.equal(sha(bytes),row.sha256);assert.equal(bytes.length,row.originalBytes);
  if(archived)fs.writeFileSync(path.join(root,path.basename(row.path,'.gz')),bytes,{mode:0o600,flag:'wx'});
 }
 const events=Store.readEvents(root);assert.equal(events.length,2);
 const run=events.find(x=>x.kind==='analysis');
 assert.equal(run.hash,receipt.runId);assert.equal(run.data.symbol,receipt.symbol);
 const view=asOf=>Workspace.workspaceView(root,{symbol:receipt.symbol,asOf});
 return {root,receipt,run,view,read:()=>JSON.stringify(Store.readEvents(root))};
}
function heldEvents(data,kind){
 const root=path.join(data,'news-evidence');
 const groups=[];
 if(kind==='policy'){
  const {documents}=json(path.join(validation,'fayo-policy-implementation/replay.json'));
  for(const item of documents)assert.equal(item.input.sourceRevisionId,'content-'+sha(item.input.body));
  groups.push(documents.slice(0,2),documents.slice(2));
 }else{
  assert.equal(kind,'notices');
  const events=json(path.join(validation,'fayo-logic-20261226/proof/public-events.json'));
  const {first,second}=json(path.join(validation,'fayo-unified-20261226/proof/fourth/c19-real.json'));
  const originals=[second.result.rows[0],first.result.rows[0]];
  const group=originals.map(row=>({archivedAt:row.recordedAt,eventHash:row.eventHash,
   input:events.find(e=>e.eventId===row.evidence.eventId&&e.source===row.evidence.source)}));
  groups.push(group);
 }
 for(const group of groups){
  const now=group[0].archivedAt;
  assert.ok(group.every(d=>d.archivedAt===now&&d.input.receivedAt<=now));
  const result=News.appendBatch(root,group.map(d=>d.input),{now});
  assert.deepEqual(result.results.map(r=>r.eventHash),group.map(d=>d.eventHash));
 }
 const query=(asOf,symbol=null)=>News.queryAt(root,{asOf,symbol});
 return {root,docs:groups.flat(),groups,query,read:()=>JSON.stringify(News.readJournal(root))};
}
module.exports={heldWorkspace,heldEvents};
