'use strict';
// Optional original-byte verification. Input files stay in the operator's private directory.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const inputDir=process.argv[2];if(!inputDir)throw Error('需显式传原只读私有副本目录，不自动读取生产或凭据');
const capture=JSON.parse(fs.readFileSync(path.join(__dirname,'observations.json')));
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const codes=new Set(['000521','600127','600000','003033','920116']);
const files=[['market.json','data/market-display-snapshot.json'],['cards.json','strategy_cards.json'],['responses.json','data/market-response-snapshots.json']];
const records=[];
const project=row=>Object.fromEntries(Object.entries(row).filter(([k,v])=>v===null||['string','number','boolean'].includes(typeof v)||['researchEvidence','conditionEvidence'].includes(k)));
for(const [local,source] of files){
 const raw=fs.readFileSync(path.join(inputDir,local)),expected=capture.sources.find(r=>r.path===source);
 assert.ok(expected);assert.equal(hash(raw),expected.sha256);assert.equal(raw.length,expected.bytes);
 function walk(x,p){
  if(Array.isArray(x))return x.forEach((v,i)=>walk(v,p+'['+i+']'));
  if(!x||typeof x!=='object')return;
  if(codes.has(x.code)){records.push({source,path:p,originalRowSha256:hash(JSON.stringify(x)),row:project(x)});return;}
  for(const [k,v]of Object.entries(x))walk(v,p+'.'+k);
 }
 walk(JSON.parse(raw),'$');
}
assert.deepEqual(records,capture.records);
console.log(JSON.stringify({files:files.length,records:records.length,fields:records.reduce((n,r)=>n+Object.keys(r.row).length,0),originalBytesAndProjectionMatch:true,
 providerAuthenticated:false,scope:'same captured originals only; not source authenticity, current production or real-time certification'}));
