#!/usr/bin/env node
'use strict';
// Operator-only offline replay/precision diagnostic, no network or writes.
const fs=require('node:fs'),{safeNew}=require('./factor-shadow-evolution');
const {replayEtfIntradayLinkage}=require('../src/core/market-linkage-history');
const {compareNumericPrecision}=require('../src/core/factor-model-comparison');
function readInput(file){
 const target=safeNew(file),fd=fs.openSync(target,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);
 try{
  const before=fs.fstatSync(fd);if(!before.isFile()||before.nlink!==1||before.mode&0o077||before.size<2||before.size>4*1024*1024)throw Error('private-input-required');
  const raw=fs.readFileSync(fd,'utf8'),after=fs.fstatSync(fd);
  if(Buffer.byteLength(raw)!==before.size||['dev','ino','size','mtimeMs','ctimeMs'].some(k=>before[k]!==after[k]))throw Error('input-changed');
  safeNew(target);const current=fs.lstatSync(target);if(current.dev!==before.dev||current.ino!==before.ino)throw Error('input-replaced');
  return JSON.parse(raw);
 }finally{fs.closeSync(fd);}
}
function execute(args){
 if(args.length!==2||!['etf-replay','numeric-precision'].includes(args[0]))throw Error('usage: audit-h-remaining.js etf-replay|numeric-precision <private-input.json>');
 const input=readInput(args[1]);
 return args[0]==='etf-replay'?replayEtfIntradayLinkage(input):compareNumericPrecision(input);
}
if(require.main===module){try{const result=execute(process.argv.slice(2));console.log(JSON.stringify(result));if(!['observed-research-only','compared-unverified'].includes(result.status))process.exitCode=2;}catch{console.error(JSON.stringify({ok:false,error:'audit-input-or-execution-invalid'}));process.exitCode=2;}}
module.exports={execute};
