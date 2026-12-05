'use strict';
// Offline rehearsal only. No filesystem writes, runtime format changes, or
// authority to replace research.json. Bind every round trip to a trusted SHA.
const crypto=require('node:crypto');
const {TextDecoder}=require('node:util');
const MAX_SOURCE_BYTES=64*1024*1024;
const MAX_PART_BYTES=8*1024*1024;
const MAX_PARTS=4096,MAX_FIELDS=256;
const required=['market','marketHistory','checks','plans','trades','explanations','candidates','versions','notes','bars','corrections','checkins'];
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const encode=value=>Buffer.from(JSON.stringify(value),'utf8');
const hashOk=value=>typeof value==='string'&&/^[0-9a-f]{64}$/.test(value);
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const bad=()=>{throw Error('SHORTLINE_ARCHIVE_REHEARSAL_INVALID');};
const integer=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
function decode(raw){
 if(!Buffer.isBuffer(raw))bad();
 let value;
 try{value=JSON.parse(new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(raw));}catch{bad();}
 // Duplicate keys, noncanonical numbers, whitespace and BOM cannot be silently
 // normalized: the old archive's original byte identity must survive migration.
 if(!encode(value).equals(raw))bad();
 return value;
}
function source(raw,expectedSha256){
 if(!Buffer.isBuffer(raw)||!integer(raw.length,1,MAX_SOURCE_BYTES)||!hashOk(expectedSha256)||sha(raw)!==expectedSha256)bad();
 const packet=decode(raw),state=packet?.state;
 if(!object(packet)||Object.keys(packet).join(',')!=='digest,state'||!hashOk(packet.digest)||!object(state)||
   state.schemaVersion!==1||!integer(state.revision,1,Number.MAX_SAFE_INTEGER)||!['live','demo'].includes(state.scope??'live')||
   Object.keys(state).length>MAX_FIELDS||required.some(k=>!Array.isArray(state[k]))||sha(encode(state))!==packet.digest)bad();
 return packet;
}
function splitArchive(raw,{expectedSha256,partBytes=2*1024*1024}={}){
 if(!integer(partBytes,128,MAX_PART_BYTES))bad();
 const packet=source(raw,expectedSha256),parts=[],fields=[];
 const add=(value,count,field)=>{
  const bytes=encode(value);
  if(!integer(bytes.length,1,partBytes)||parts.length>=MAX_PARTS)bad();
  field.parts.push({index:parts.length,bytes:bytes.length,sha256:sha(bytes),count});parts.push(bytes);
 };
 for(const [key,value] of Object.entries(packet.state)){
  const field={key,kind:Array.isArray(value)?'array':'value',count:Array.isArray(value)?value.length:1,parts:[]};
  if(field.kind==='array'){
   let group=[],bytes=2;
   for(const row of value){
    const size=encode(row).length;
    if(size+2>partBytes)bad();
    if(bytes+size+(group.length?1:0)>partBytes){add(group,group.length,field);group=[];bytes=2;}
    bytes+=size+(group.length?1:0);group.push(row);
   }
   if(group.length)add(group,group.length,field);
  }else add(value,1,field);
  fields.push(field);
 }
 return {manifest:{format:1,sourceSha256:expectedSha256,sourceBytes:raw.length,stateDigest:packet.digest,
  scope:packet.state.scope??'live',revision:packet.state.revision,partBytes,partCount:parts.length,fields},parts};
}
function restoreArchive(manifest,parts,{expectedSha256}={}){
 if(!object(manifest)||manifest.format!==1||!hashOk(expectedSha256)||manifest.sourceSha256!==expectedSha256||
   !integer(manifest.sourceBytes,1,MAX_SOURCE_BYTES)||!hashOk(manifest.stateDigest)||
   !integer(manifest.revision,1,Number.MAX_SAFE_INTEGER)||!['live','demo'].includes(manifest.scope)||
   !integer(manifest.partBytes,128,MAX_PART_BYTES)||!integer(manifest.partCount,1,MAX_PARTS)||
   !Array.isArray(parts)||parts.length!==manifest.partCount||!Array.isArray(manifest.fields)||
   !integer(manifest.fields.length,1,MAX_FIELDS))bad();
 const state=Object.create(null),keys=new Set();let index=0,total=0;
 for(const field of manifest.fields){
  if(!object(field)||typeof field.key!=='string'||keys.has(field.key)||!['array','value'].includes(field.kind)||
    !integer(field.count,0,MAX_SOURCE_BYTES)||!Array.isArray(field.parts)||field.parts.length>MAX_PARTS||
    (field.kind==='value'&&(field.count!==1||field.parts.length!==1)))bad();
  keys.add(field.key);let value=field.kind==='array'?[]:undefined,count=0;
  for(const entry of field.parts){
   if(!object(entry)||entry.index!==index||index>=parts.length||!hashOk(entry.sha256)||
     !integer(entry.bytes,1,manifest.partBytes)||!integer(entry.count,1,field.count))bad();
   const bytes=parts[index++];total+=entry.bytes;
   if(total>manifest.sourceBytes+2*MAX_PARTS+MAX_FIELDS*16||!Buffer.isBuffer(bytes)||bytes.length!==entry.bytes||sha(bytes)!==entry.sha256)bad();
   const part=decode(bytes);
   if(field.kind==='array'){
    if(!Array.isArray(part)||part.length!==entry.count)bad();
    for(const row of part)value.push(row);
   }else{if(Array.isArray(part)||entry.count!==1)bad();value=part;}
   count+=entry.count;if(count>field.count)bad();
  }
  if(count!==field.count)bad();state[field.key]=value;
 }
 if(index!==parts.length||state.revision!==manifest.revision||(state.scope??'live')!==manifest.scope||sha(encode(state))!==manifest.stateDigest)bad();
 const raw=encode({digest:manifest.stateDigest,state});
 if(raw.length!==manifest.sourceBytes)bad();
 source(raw,expectedSha256);return raw;
}
// Only counts, byte sizes and source identity are needed for capacity planning.
// Never return the private contents of a record in an operational summary.
function rehearseArchive(raw,options){
 const {manifest,parts}=splitArchive(raw,options);
 const restored=restoreArchive(manifest,parts,{expectedSha256:options.expectedSha256});
 if(!restored.equals(raw))bad();
 return {format:manifest.format,sourceSha256:manifest.sourceSha256,sourceBytes:manifest.sourceBytes,
  revision:manifest.revision,partCount:manifest.partCount,remainingLegacyBytes:MAX_SOURCE_BYTES-raw.length,
  largestPartBytes:Math.max(...parts.map(p=>p.length)),roundTripExact:true,
  fields:manifest.fields.map(f=>({key:f.key,kind:f.kind,count:f.count,parts:f.parts.length,bytes:f.parts.reduce((n,p)=>n+p.bytes,0)})),
  productionWrite:false,migrationApproved:false};
}
module.exports={splitArchive,restoreArchive,rehearseArchive,MAX_SOURCE_BYTES,MAX_PART_BYTES};
