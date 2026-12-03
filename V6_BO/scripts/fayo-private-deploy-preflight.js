#!/usr/bin/env node
'use strict';
// Trusted deployment-side gate. No network, production writes, signing keys,
// automatic restore, runtime licensing or publication. Run while writers are stopped.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const REPO=path.resolve(__dirname,'../..');
const SHA=/^[a-f0-9]{40}$/,HASH=/^[a-f0-9]{64}$/,ID=/^[A-Za-z0-9_.-]{1,100}$/;
const NAMES=['config.json','config.json.guard','access.json','access.json.guard'];
const MiB=1024*1024;
function fail(code){throw Object.assign(Error(code),{code});}
function inside(root,file){const relative=path.relative(root,file);return relative===''||(!relative.startsWith('..'+path.sep)&&relative!=='..'&&!path.isAbsolute(relative));}
function safePath(file){
 if(typeof file!=='string'||!path.isAbsolute(file)||file!==path.resolve(file)||file.includes('\0')||inside(REPO,file)||file.split(path.sep).some(x=>/^(?:public|www|htdocs|dist|\.git)$/i.test(x)))fail('PRIVATE_PATH_REQUIRED');
 return file;
}
function privateDir(dir){
 safePath(dir);const s=fs.lstatSync(dir);
 if(!s.isDirectory()||fs.realpathSync(dir)!==dir||(s.mode&0o077)!==0||(process.getuid&&s.uid!==process.getuid()))fail('PRIVATE_DIRECTORY_REQUIRED');
 return dir;
}
function same(a,b){return a.dev===b.dev&&a.ino===b.ino&&a.size===b.size&&a.mtimeNs===b.mtimeNs&&a.ctimeNs===b.ctimeNs&&a.mode===b.mode&&a.nlink===b.nlink;}
function readPrivate(file,limit,{collect=false,empty=false}={}){
 safePath(file);privateDir(path.dirname(file));
 const fd=fs.openSync(file,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0)|(fs.constants.O_NONBLOCK||0));
 try{
  const a=fs.fstatSync(fd,{bigint:true});
  if(!a.isFile()||a.nlink!==1n||(a.mode&0o077n)!==0n||(process.getuid&&a.uid!==BigInt(process.getuid())))fail('PRIVATE_FILE_REQUIRED');
  if(a.size>BigInt(limit)||(!empty&&a.size===0n))fail('FILE_SIZE_REJECTED');
  const size=Number(a.size),hash=crypto.createHash('sha256'),chunks=[],buffer=Buffer.alloc(Math.min(size||1,MiB));
  let offset=0;
  while(offset<size){const n=fs.readSync(fd,buffer,0,Math.min(buffer.length,size-offset),offset);if(!n)fail('FILE_CHANGED');const block=buffer.subarray(0,n);hash.update(block);if(collect)chunks.push(Buffer.from(block));offset+=n;}
  if(fs.readSync(fd,buffer,0,1,offset)!==0||!same(a,fs.fstatSync(fd,{bigint:true}))||!same(a,fs.lstatSync(file,{bigint:true})))fail('FILE_CHANGED');
  privateDir(path.dirname(file));
  return {bytes:size,sha256:hash.digest('hex'),...(collect?{raw:Buffer.concat(chunks)}:{})};
 }finally{fs.closeSync(fd);}
}
function canonical(doc){return Buffer.from(JSON.stringify(doc)+'\n');}
function parse(raw){let doc;try{doc=JSON.parse(raw.toString('utf8'));}catch{fail('INVALID_MANIFEST');}if(!doc||Array.isArray(doc)||typeof doc!=='object'||!canonical(doc).equals(raw))fail('INVALID_MANIFEST');return doc;}
function keys(doc,names){return Object.keys(doc).sort().join(',')===names.slice().sort().join(',');}
function verifyRelease({manifest,signature,publicKey,artifact,repository,sourceSha,target}){
 const raw=readPrivate(manifest,16384,{collect:true}).raw;
 const doc=parse(raw);
 if(!keys(doc,['schemaVersion','purpose','repository','sourceSha','target','profile','artifactBytes','artifactSha256'])||doc.schemaVersion!==1||doc.purpose!=='fayo-private-node-release'||doc.profile!=='runtime'||typeof repository!=='string'||!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository)||doc.repository!==repository||!SHA.test(sourceSha||'')||doc.sourceSha!==sourceSha||!ID.test(target||'')||doc.target!==target||!Number.isSafeInteger(doc.artifactBytes)||doc.artifactBytes<1||doc.artifactBytes>512*MiB||typeof doc.artifactSha256!=='string'||!HASH.test(doc.artifactSha256))fail('RELEASE_IDENTITY_REJECTED');
 const sig=readPrivate(signature,64,{collect:true}).raw,keyBytes=readPrivate(publicKey,4096,{collect:true}).raw;
 if(!keyBytes.toString('ascii').startsWith('-----BEGIN PUBLIC KEY-----\n'))fail('SIGNING_KEY_REJECTED');
 let key;try{key=crypto.createPublicKey(keyBytes);}catch{fail('SIGNING_KEY_REJECTED');}
 if(key.asymmetricKeyType!=='ed25519'||sig.length!==64||!crypto.verify(null,raw,key,sig))fail('SIGNATURE_REJECTED');
 const actual=readPrivate(artifact,doc.artifactBytes);
 if(actual.bytes!==doc.artifactBytes||actual.sha256!==doc.artifactSha256)fail('ARTIFACT_MISMATCH');
 return {status:'release-bytes-verified',signatureVerified:true,artifactVerified:true,repositoryPrivacyVerified:false,testsVerified:false,productionDeployed:false};
}
function authority(volume){
 privateDir(volume);
 const one=()=>NAMES.map(name=>{const guard=name.endsWith('.guard'),v=readPrivate(path.join(volume,name),16*MiB,{empty:guard,collect:!guard});
  if(!guard){let obj;try{obj=JSON.parse(v.raw.toString('utf8'));}catch{fail('AUTHORITY_JSON_REJECTED');}if(!obj||typeof obj!=='object'||Array.isArray(obj))fail('AUTHORITY_JSON_REJECTED');}
  return {name,bytes:v.bytes,sha256:v.sha256};});
 const first=one();if(JSON.stringify(first)!==JSON.stringify(one()))fail('AUTHORITY_CHANGED_DURING_CAPTURE');return first;
}
function baselinePath(volume,file){safePath(file);privateDir(path.dirname(file));if(inside(volume,file))fail('BASELINE_MUST_BE_SEPARATE');}
function captureSettings({volume,baseline}){
 baselinePath(volume,baseline);const data=canonical({schemaVersion:1,purpose:'fayo-quiesced-authority',files:authority(volume)});
 const fd=fs.openSync(baseline,'wx',0o600);
 try{fs.writeFileSync(fd,data);fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
 const parent=fs.openSync(path.dirname(baseline),'r');try{fs.fsyncSync(parent);}finally{fs.closeSync(parent);}
 if(!readPrivate(baseline,16384,{collect:true}).raw.equals(data))fail('BASELINE_WRITE_MISMATCH');
 return {status:'baseline-captured',files:NAMES.length,durabilityProven:false,productionDataModified:false};
}
function verifySettings({volume,baseline}){
 baselinePath(volume,baseline);const doc=parse(readPrivate(baseline,16384,{collect:true}).raw);
 if(!keys(doc,['schemaVersion','purpose','files'])||doc.schemaVersion!==1||doc.purpose!=='fayo-quiesced-authority'||!Array.isArray(doc.files)||doc.files.length!==NAMES.length||doc.files.some((r,i)=>!r||!keys(r,['name','bytes','sha256'])||r.name!==NAMES[i]||!Number.isSafeInteger(r.bytes)||r.bytes<0||r.bytes>16*MiB||typeof r.sha256!=='string'||!HASH.test(r.sha256)))fail('BASELINE_INVALID');
 const current=authority(volume);
 if(JSON.stringify(current)!==JSON.stringify(doc.files))fail('AUTHORITY_CHANGED_OR_ROLLED_BACK');
 return {status:'authority-bytes-preserved',files:NAMES.length,durabilityProven:false,productionDataModified:false};
}
function main(){
 const env=process.env,settings={volume:env.V6_USER_SETTINGS_DIR,baseline:env.V6_PRIVATE_SETTINGS_BASELINE};
 const release={manifest:env.V6_PRIVATE_RELEASE_MANIFEST,signature:env.V6_PRIVATE_RELEASE_SIGNATURE,publicKey:env.V6_PRIVATE_RELEASE_PUBLIC_KEY,artifact:env.V6_PRIVATE_RELEASE_ARTIFACT,repository:env.V6_PRIVATE_RELEASE_REPOSITORY,sourceSha:env.V6_PRIVATE_RELEASE_SHA,target:env.V6_PRIVATE_RELEASE_TARGET};
 try{
  let result;
  if(process.argv.length!==3)fail('COMMAND_REQUIRED');
  switch(process.argv[2]){
   case 'capture-settings':result=captureSettings(settings);break;
   case 'verify-settings':result=verifySettings(settings);break;
   case 'verify-release':result=verifyRelease(release);break;
   case 'verify-deployment':result={status:'release-and-authority-preflight-verified',release:verifyRelease(release),settings:verifySettings(settings),productionDeployed:false};break;
   default:fail('COMMAND_REQUIRED');
  }
  console.log(JSON.stringify(result));
 }catch(e){const code=typeof e.code==='string'&&/^[A-Z_]{3,80}$/.test(e.code)?e.code:'PREFLIGHT_FAILED';console.log(JSON.stringify({status:'blocked',code,productionDeployed:false,productionDataModified:false}));process.exitCode=2;}
}
if(require.main===module)main();
module.exports={verifyRelease,captureSettings,verifySettings};
