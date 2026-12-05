'use strict';
// Isolated append-only history prototype. Not a live research.json adapter.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const MAX_PART=1024*1024,MAX_APPEND=8*MAX_PART,MAX_TOTAL=512*MAX_PART,MAX_GEN=4096,MAX_ROWS=16000;
const FORMAT='shortline-history-journal-v1',opts={bigint:true};
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const int=(x,min,max)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
const fail=()=>{throw Error('SHORTLINE_HISTORY_JOURNAL_INVALID');};
const conflict=()=>{throw Error('SHORTLINE_HISTORY_JOURNAL_CONFLICT');};
const encode=x=>Buffer.from(JSON.stringify(x),'utf8');
const genName=n=>'gen-'+String(n).padStart(6,'0')+'.json';
const stamp=s=>[s.dev,s.ino,s.mode,s.nlink,s.size,s.mtimeNs,s.ctimeNs].join(':');
function dir(p){
 if(typeof p!=='string'||!path.isAbsolute(p)||path.resolve(p)!==p||fs.realpathSync(p)!==p)fail();
 const s=fs.lstatSync(p,opts);if(!s.isDirectory()||(s.mode&0o077n)!==0n)fail();return p;
}
function syncDir(p){const fd=fs.openSync(dir(p),fs.constants.O_RDONLY|fs.constants.O_DIRECTORY|fs.constants.O_NOFOLLOW);try{fs.fsyncSync(fd);}finally{fs.closeSync(fd);}}
function read(file,max){
 const fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);
 try{const a=fs.fstatSync(fd,opts);if(!a.isFile()||(a.mode&0o077n)!==0n||a.nlink!==1n||a.size<1n||a.size>BigInt(max)||stamp(a)!==stamp(fs.lstatSync(file,opts)))fail();
  const raw=Buffer.allocUnsafe(Number(a.size));let n=0;while(n<raw.length){const got=fs.readSync(fd,raw,n,raw.length-n,null);if(got<=0)fail();n+=got;}
  if(stamp(a)!==stamp(fs.fstatSync(fd,opts))||stamp(a)!==stamp(fs.lstatSync(file,opts)))fail();return raw;
 }finally{fs.closeSync(fd);}
}
function decode(raw){let v;try{v=JSON.parse(raw.toString('utf8'));}catch{fail();}if(!encode(v).equals(raw))fail();return v;}
function publish(parent,name,raw,{reuse=false}={}){
 dir(parent);const final=path.join(parent,name);
 if(reuse&&fs.existsSync(final)){if(!read(final,MAX_PART).equals(raw))fail();syncDir(parent);return false;}
 const tmp=path.join(parent,'.pending-'+crypto.randomBytes(16).toString('hex'));let created=true;
 const fd=fs.openSync(tmp,'wx',0o600);
 try{fs.writeFileSync(fd,raw);fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
 try{
  try{fs.linkSync(tmp,final);}catch(e){if(e.code!=='EEXIST')throw e;if(!reuse)conflict();created=false;}
 }finally{fs.unlinkSync(tmp);}
 // The only reused object has a content-addressed name and is reread before
 // admitting it. A failed sync is uncertain, never a successful receipt.
 if(!read(final,Math.max(MAX_PART,raw.length)).equals(raw))fail();syncDir(parent);return created;
}
function validRecord(x){return x!==null&&typeof x==='object'&&!Array.isArray(x);}
function rowBytes(row){
 if(!validRecord(row))fail();
 const text=JSON.stringify(row,(_k,v)=>{if(v===undefined||typeof v==='function'||typeof v==='symbol'||typeof v==='bigint'||typeof v==='number'&&!Number.isFinite(v))fail();return v;});
 const b=Buffer.from(text,'utf8');if(!validRecord(decode(b))||b.length+2>MAX_PART)fail();return b;
}
function buildParts(rows){
 if(!Array.isArray(rows)||!int(rows.length,1,MAX_ROWS))fail();
 const parts=[];let group=[],size=2,total=0;
 const flush=()=>{if(!group.length)return;const raw=Buffer.concat([Buffer.from('['),...group,Buffer.from(']')],size);total+=raw.length;if(total>MAX_APPEND)fail();parts.push({raw,sha256:sha(raw),bytes:raw.length,count:(group.length+1)/2});group=[];size=2;};
 for(const row of rows){const b=rowBytes(row);if(size+b.length+(group.length?1:0)>MAX_PART)flush();if(group.length){group.push(Buffer.from(','));size++;}group.push(b);size+=b.length;}
 flush();return parts;
}
function names(root){
 dir(root);dir(path.join(root,'objects'));
 const entries=fs.readdirSync(root).filter(n=>n!=='objects'&&!/^\.pending-[a-f0-9]{32}$/.test(n)).sort();
 if(!int(entries.length,1,MAX_GEN+1)||entries.some((n,i)=>n!==genName(i)))fail();return entries;
}
function receipt(g,raw){return {generation:g.generation,sha256:sha(raw),sourceSha256:g.sourceSha256,count:g.count,bytes:g.bytes};}
function scan(root,sourceSha256){
 if(!hex(sourceSha256))fail();const entries=names(root),chain=[];let parent=null,count=0,bytes=0;
 for(let i=0;i<entries.length;i++){
  const raw=read(path.join(root,entries[i]),64*1024),g=decode(raw);
  if(!g||Object.keys(g).join(',')!=='format,generation,sourceSha256,parentSha256,count,bytes,parts'||g.format!==FORMAT||g.generation!==i||g.sourceSha256!==sourceSha256||g.parentSha256!==parent||!Array.isArray(g.parts)||g.parts.length>(i?MAX_ROWS:0)||i>0&&g.parts.length===0)fail();
  let added=0,addedBytes=0;
  for(const p of g.parts){if(!p||Object.keys(p).join(',')!=='sha256,bytes,count'||!hex(p.sha256)||!int(p.bytes,3,MAX_PART)||!int(p.count,1,MAX_ROWS))fail();added+=p.count;addedBytes+=p.bytes;}
  count+=added;bytes+=addedBytes;
  if(added>MAX_ROWS||addedBytes>MAX_APPEND||bytes>MAX_TOTAL||g.count!==count||g.bytes!==bytes)fail();
  const r=receipt(g,raw);chain.push({manifest:g,receipt:r});parent=r.sha256;
 }
 return chain;
}
function match(actual,expected){return !!expected&&actual.generation===expected.generation&&actual.sha256===expected.sha256&&actual.sourceSha256===expected.sourceSha256&&actual.count===expected.count&&actual.bytes===expected.bytes;}
function visitParts(root,chain,visit){
 let count=0;for(const {manifest:g} of chain)for(const p of g.parts){const raw=read(path.join(dir(path.join(root,'objects')),p.sha256+'.json'),MAX_PART);if(raw.length!==p.bytes||sha(raw)!==p.sha256)fail();const rows=decode(raw);if(!Array.isArray(rows)||rows.length!==p.count||rows.some(x=>!validRecord(x)))fail();for(const row of rows){if(visit)visit(row);count++;}}
 if(count!==chain.at(-1).receipt.count)fail();return count;
}
function initializeHistory({root,sourceSha256}={}){
 if(!hex(sourceSha256)||typeof root!=='string'||!path.isAbsolute(root)||path.resolve(root)!==root)fail();dir(path.dirname(root));
 fs.mkdirSync(root,{mode:0o700});fs.mkdirSync(path.join(root,'objects'),{mode:0o700});syncDir(root);syncDir(path.dirname(root));
 const g={format:FORMAT,generation:0,sourceSha256,parentSha256:null,count:0,bytes:0,parts:[]},raw=encode(g);publish(root,genName(0),raw);return receipt(g,raw);
}
function appendHistory({root,expected,rows}={}){
 if(!expected||!hex(expected.sourceSha256))fail();const chain=scan(root,expected.sourceSha256),head=chain.at(-1).receipt;
 if(!match(head,expected))conflict();if(head.generation>=MAX_GEN)fail();
 // Refuse to build on a corrupt old history. The verification is bounded per
 // part but currently O(total history); no earlier data file is rewritten.
 visitParts(root,chain);
 const parts=buildParts(rows),bytes=head.bytes+parts.reduce((n,p)=>n+p.bytes,0);if(bytes>MAX_TOTAL)fail();
 const objects=dir(path.join(root,'objects'));let created=0;
 for(const p of parts){if(publish(objects,p.sha256+'.json',p.raw,{reuse:true}))created++;}
 const g={format:FORMAT,generation:head.generation+1,sourceSha256:head.sourceSha256,parentSha256:head.sha256,count:head.count+rows.length,bytes,parts:parts.map(({raw,...p})=>p)},raw=encode(g);
 if(raw.length>64*1024)fail();
 // Exclusive next-generation publication is the CAS boundary; two writers
 // with the same expected head cannot both publish a new manifest.
 publish(root,genName(g.generation),raw);return {...receipt(g,raw),newObjects:created};
}
function readHistory({root,expected,historical=false,visit}={}){
 if(!expected||!hex(expected.sourceSha256)||typeof historical!=='boolean'||visit!==undefined&&typeof visit!=='function')fail();
 const chain=scan(root,expected.sourceSha256),i=historical?expected.generation:chain.length-1;
 if(!int(i,0,chain.length-1)||!match(chain[i].receipt,expected))conflict();const selected=chain.slice(0,i+1);
 visitParts(root,selected);if(visit)visitParts(root,selected,visit);
 const after=scan(root,expected.sourceSha256);if(!match(after[i]?.receipt??{},expected)||!historical&&after.length!==chain.length)conflict();
 return {...selected.at(-1).receipt,historical,readOnly:true};
}
module.exports={initializeHistory,appendHistory,readHistory,MAX_PART,MAX_APPEND,MAX_TOTAL};
