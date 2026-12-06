'use strict';
// Operator-only offline worker, never call on the HTTP/market/trade hot path.
// The original archive owns raw bytes; this module never downloads or writes.
const {spawnSync}=require('node:child_process');
const {createHash}=require('node:crypto');
const {TextDecoder}=require('node:util');
const sha=x=>createHash('sha256').update(x).digest('hex');
const MAX_RAW=2*1024*1024,MAX_TEXT=2*1024*1024,MAX_PAGES=100;
const flags=Object.freeze({researchOnly:true,canTrade:false,canNotify:false,canTrain:false,sourceAuthenticated:false,completeTextExtraction:false});
const time=x=>Number.isSafeInteger(x)&&x>=946684800000&&x<4102444800000;
function byteReceipt(raw,{rawSha256,receivedAt,knownAt,asOf}={}){
 if(!Buffer.isBuffer(raw)||raw.length<8||raw.length>MAX_RAW||raw.subarray(0,5).toString('ascii')!=='%PDF-'||sha(raw)!==rawSha256||![receivedAt,knownAt,asOf].every(time)||receivedAt>knownAt||knownAt>asOf)throw Error('INVALID_PDF_RECEIPT');
 return {rawSha256,receivedAt,knownAt,asOf,rawBytes:raw.length};
}
function receipt(raw,{sourceUrl,rawSha256,receivedAt,knownAt,asOf}={}){
 const bytes=byteReceipt(raw,{rawSha256,receivedAt,knownAt,asOf});
 let u;try{u=new URL(sourceUrl);}catch{throw Error('INVALID_SOURCE_URL');}
 if(u.protocol!=='https:'||u.username||u.password||u.port||u.hash||u.search)throw Error('INVALID_SOURCE_URL');
 // Source identity is a path clue, never a network request or publisher attestation.
 const m=/^https:\/\/static\.cninfo\.com\.cn\/finalpage\/(\d{4}-\d{2}-\d{2})\/\d{1,30}\.[pP][dD][fF]$/.exec(sourceUrl);
 if(!m||!Number.isFinite(Date.parse(m[1]))||new Date(m[1]).toISOString().slice(0,10)!==m[1]||m[1]>new Date(receivedAt+28800000).toISOString().slice(0,10))throw Error('UNSUPPORTED_PDF_SOURCE');
 return {sourceUrl:u.href,...bytes};
}
// Local inspection is distinct from a publisher-identified announcement.
// A declared permission reference never grants external or archive authority.
function localReceipt(raw,metadata){
 const keys=['schemaVersion','documentKind','permissionScope','permissionRef','rawSha256','receivedAt','knownAt','asOf'];
 if(!metadata||typeof metadata!=='object'||Array.isArray(metadata)||Object.keys(metadata).length!==keys.length||
  !keys.every(k=>Object.hasOwn(metadata,k))||metadata.schemaVersion!==1||
  !['financial-report','research-report','announcement'].includes(metadata.documentKind)||
  metadata.permissionScope!=='inspect-once'||typeof metadata.permissionRef!=='string'||!/^[a-zA-Z0-9._-]{1,100}$/.test(metadata.permissionRef)||
  metadata.knownAt!==metadata.receivedAt||metadata.asOf!==metadata.knownAt)throw Error('LOCAL_PDF_PERMISSION_OR_RECEIPT_INVALID');
 const {documentKind,permissionScope}=metadata;
 return {...byteReceipt(raw,metadata),sourceKind:'operator-local-file',documentKind,permissionScope,permissionIndependentlyVerified:false};
}
// No shell, network, user home, credentials, host tmp, or project directories.
// Linux bubblewrap + Poppler + prlimit are optional operator prerequisites;
// missing binaries/unsupported namespaces must fail closed, never unsandbox.
function sandboxArgs(){return ['--unshare-all','--die-with-parent','--new-session','--cap-drop','ALL','--clearenv','--setenv','PATH','/usr/bin','--setenv','LANG','C.UTF-8','--setenv','HOME','/tmp','--setenv','XDG_CACHE_HOME','/tmp','--dir','/usr','--dir','/usr/bin','--ro-bind','/usr/bin/pdftotext','/usr/bin/pdftotext','--ro-bind','/usr/bin/prlimit','/usr/bin/prlimit','--ro-bind','/usr/lib','/usr/lib','--ro-bind','/lib','/lib','--ro-bind-try','/lib64','/lib64','--ro-bind-try','/usr/share/fonts','/usr/share/fonts','--ro-bind-try','/usr/share/fontconfig','/usr/share/fontconfig','--ro-bind-try','/etc/fonts','/etc/fonts','--tmpfs','/tmp','--dev','/dev','--chdir','/tmp','--','/usr/bin/prlimit','--as=536870912','--cpu=8','--nofile=32','--fsize=2097152','--','/usr/bin/pdftotext','-layout','-enc','UTF-8','-f','1','-l',String(MAX_PAGES+1),'-','-'];}
function decodePages(source,stdout,{warnings=false}={}){
 if(!Buffer.isBuffer(stdout)||stdout.length>MAX_TEXT)throw Error('PDF_TEXT_LIMIT');
 let body;try{body=new TextDecoder('utf-8',{fatal:true}).decode(stdout);}catch{throw Error('INVALID_PDF_TEXT_ENCODING');}
 if(/[\x00-\x08\x0b\x0e-\x1f\x7f]/.test(body))throw Error('UNSAFE_PDF_TEXT_CONTROL');
 const parts=body.split('\f');if(parts.at(-1)==='')parts.pop();
 if(parts.length>MAX_PAGES+1||!body.endsWith('\f')&&body.length>0)throw Error('UNBOUND_PDF_PAGE_BOUNDARIES');
 const pages=parts.slice(0,MAX_PAGES).map((text,index)=>({pageNumber:index+1,text,textHash:sha(text),status:text.trim()?'extracted-text-unverified':'text-empty-or-scanned'}));
 return {schemaVersion:1,source,status:warnings?'parser-warning-review':parts.length>MAX_PAGES?'page-limit-reached':pages.some(p=>p.text.trim())?'text-extracted-review':'text-unavailable',pages,parserWarnings:warnings,limited:parts.length>MAX_PAGES,parser:'poppler-pdftotext-layout',...flags};
}
function decodePdfOutput(raw,stdout,metadata,options){return decodePages(receipt(raw,metadata),stdout,options);}
function decodeLocalPdfOutput(raw,stdout,metadata,options){return decodePages(localReceipt(raw,metadata),stdout,options);}
function parseSandbox(raw,source){
 const result=spawnSync('/usr/bin/bwrap',sandboxArgs(),{input:raw,encoding:'buffer',maxBuffer:MAX_TEXT,timeout:12000,killSignal:'SIGKILL',env:{PATH:'/usr/bin',LANG:'C.UTF-8'},stdio:['pipe','pipe','pipe']});
 if(result.error||result.status!==0||result.signal)return {schemaVersion:1,source,status:result.error?.code==='ENOENT'?'sandbox-unavailable':'sandbox-or-parser-failed',pages:[],parserWarnings:null,limited:null,...flags};
 try{return decodePages(source,result.stdout,{warnings:result.stderr.length!==0});}
 catch{return {schemaVersion:1,source,status:'invalid-parser-output',pages:[],parserWarnings:null,limited:null,...flags};}
}
function parsePdfDocument(raw,metadata){return parseSandbox(raw,receipt(raw,metadata));}
function parseLocalPdfDocument(raw,metadata){return parseSandbox(raw,localReceipt(raw,metadata));}
module.exports={parsePdfDocument,decodePdfOutput,sandboxArgs,parseLocalPdfDocument,decodeLocalPdfOutput};
