'use strict';
// The recovery bundle is immutable. Only the original and two exact
// audited corrections may be served, each with its own bound output.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const editor=fs.readFileSync(path.join(__dirname,'legacy-source-editor.js'),'utf8');
const digest=data=>crypto.createHash('sha256').update(data).digest('hex');
const frozen='f7a0d9ce37b9c61200b540a1a1020278189039f22416aac04f42ab8d9d14afd1';
const corrected='d2929d30e20e6ed7d9efa9a1efe435887135917daba0e219dd7a022bb22bee1d';
const protectedVersion='4fd5d0adc107f7a1da96489f6be3bf96cebebf10083c715e21dd2eb70285bc77';
const protectedCorrectedVersion='2a08917a3facc0c6a61e50f9cad8cd560670aa63afab3ca611da66a28dc1b9f4';
const paper='39300eaa677052a8de97fd95ca94ef05b873b01fa56a32a1f5542af72c17d92a';
const protectedPaper='0fe7a20576b566282e3837f3a6114a48498b5d1036bd9be22cbb4b1f6b4ef5d5';
module.exports=function legacyController(bytes){
 const original=digest(bytes);
 if(original===protectedVersion||original===protectedCorrectedVersion||original===protectedPaper)return bytes;
 if(original!==frozen&&original!==corrected&&original!==paper)throw Error('Unknown legacy controller');
 const source=bytes.toString('utf8');
 const start=source.indexOf('async function loadSrc()');
 const end=source.indexOf('// 本机免密；手机',start);
 if(start<0||end<=start)throw Error('Missing legacy source editor');
 const result=Buffer.from((source.slice(0,start)+editor+source.slice(end))
  .replace('function doLock() {','$&\n  clearSourceSession();')
  .replace('function applyToken(t, isDevice, role) {',"$&\n  if(role==='view'||t!==LOCK.token)clearSourceSession();")
  .replace('function logoutHere() {','$&\n  clearSourceSession();'));
 if(digest(result)!==(original===paper?protectedPaper:original===corrected?protectedCorrectedVersion:protectedVersion))throw Error('Legacy controller integrity failure');
 return result;
};
