'use strict';
// The recovery bundle is immutable. Only the c876d2a2 controller may be
// served by the web application, including when upgrading from a prior copy.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const editor=fs.readFileSync(path.join(__dirname,'legacy-source-editor.js'),'utf8');
const digest=data=>crypto.createHash('sha256').update(data).digest('hex');
const frozen='f7a0d9ce37b9c61200b540a1a1020278189039f22416aac04f42ab8d9d14afd1';
const protectedVersion='4fd5d0adc107f7a1da96489f6be3bf96cebebf10083c715e21dd2eb70285bc77';
module.exports=function legacyController(bytes){
 const original=digest(bytes);
 if(original===protectedVersion)return bytes;
 if(original!==frozen)throw Error('Unknown legacy controller');
 const source=bytes.toString('utf8');
 const start=source.indexOf('async function loadSrc()');
 const end=source.indexOf('// 本机免密；手机',start);
 if(start<0||end<=start)throw Error('Missing legacy source editor');
 const result=Buffer.from((source.slice(0,start)+editor+source.slice(end))
  .replace('function doLock() {','$&\n  clearSourceSession();')
  .replace('function applyToken(t, isDevice, role) {',"$&\n  if(role==='view'||t!==LOCK.token)clearSourceSession();")
  .replace('function logoutHere() {','$&\n  clearSourceSession();'));
 if(digest(result)!==protectedVersion)throw Error('Legacy controller integrity failure');
 return result;
};
