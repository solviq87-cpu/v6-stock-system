'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {writePrivateSettings} = require('../server/settings-paths');
const {isProxy}=require('node:util').types;
const {readBoundedJsonEvidence}=require('./bounded-evidence-json');

const MAX_WATCH = 20;
const MAX_BYTES = 8192;
const isWatchCode = code => typeof code === 'string' && /^(?:00|30|60|68|43|83|87|88|92)\d{4}$/.test(code);

function validCondition(value) {
  if(!value||typeof value!=='object'||isProxy(value)||Array.isArray(value)||![Object.prototype,null].includes(Object.getPrototypeOf(value))||Object.getOwnPropertySymbols(value).length)return false;
  const keys=['direction','price','approachDistance','expiresAt'],fields=Object.getOwnPropertyDescriptors(value);
  if(Object.keys(fields).length!==keys.length||keys.some(k=>!Object.hasOwn(fields,k)||!Object.hasOwn(fields[k],'value')||!fields[k].enumerable))return false;
  return ['above','below'].includes(value.direction) && Number.isFinite(value.price) && value.price > 0 &&
    Number.isFinite(value.approachDistance) && value.approachDistance >= 0 && value.approachDistance < value.price &&
    Number.isSafeInteger(value.expiresAt) && value.expiresAt > 0 && Number.isFinite(new Date(value.expiresAt).getTime());
}
function createFastStockWatch(file) {
  function snapshot() {
    // An absent initial file is an empty list. A disappearing/replaced file
    // after that observation is a failed read, not an empty authoritative list.
    let initial;
    try { initial=fs.lstatSync(file,{bigint:true}); }
    catch(error){if(error.code==='ENOENT')return {items:[]};throw error;}
    if(!initial.isFile()||initial.isSymbolicLink()||initial.size>BigInt(MAX_BYTES)||(initial.mode&0o077n))throw Error('invalid watch file');
    const {data,stat,raw}=readBoundedJsonEvidence(file,{maxBytes:MAX_BYTES,localOnly:true,rejectPublic:true});
    if((stat.mode&0o077n)!==0n||stat.dev!==initial.dev||stat.ino!==initial.ino||stat.size!==initial.size||stat.mtimeNs!==initial.mtimeNs||stat.ctimeNs!==initial.ctimeNs)throw Error('invalid watch file identity');
    const {schemaVersion,items}=data;
    if(schemaVersion!==1||!Array.isArray(items)||items.length>MAX_WATCH||
       items.some(item=>!isWatchCode(item?.code)||typeof item.name!=='string'||item.name.length>50)||
       items.some(item=>item.condition!==undefined&&!validCondition(item.condition))||
       new Set(items.map(item=>item.code)).size!==items.length)throw Error('invalid watch list');
    return {raw,items:items.map(({code,name,condition})=>({code,name,...(condition?{condition}:{})}))};
  }
  function read() {
    return snapshot().items;
  }

  function set(code, enabled, officialName, condition) {
    if(condition !== undefined && condition !== null && !validCondition(condition))throw Error('invalid watch condition');
    if (!isWatchCode(code) || typeof enabled !== 'boolean') throw Error('invalid watch selection');
    const {items,raw} = snapshot();
    if (condition === undefined && enabled === items.some(item => item.code === code)) return items;
    if (enabled && !items.some(item=>item.code===code) && items.length >= MAX_WATCH) throw Error('watch capacity');
    const name = typeof officialName === 'string' ? officialName.trim().slice(0, 50) : '';
    const prior=items.find(item=>item.code===code);
    const next = enabled ? [...items.filter(item=>item.code!==code), {code,name:name||prior?.name||'',
      ...((condition===undefined?prior?.condition:condition)?{condition:condition===undefined?prior.condition:condition}:{})}] : items.filter(item => item.code !== code);
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    const text=JSON.stringify({schemaVersion:1,items:next});
    if(Buffer.byteLength(text)>MAX_BYTES)throw Error('watch size');
    writePrivateSettings(file,text,{beforeRename(){
      // The original bytes must still match after staging the rollback copy.
      // Compare the actual previous bytes, including absence on first write.
      const current=snapshot().raw;
      if(raw ? !current?.equals(raw) : current)throw Error('watch changed');
    }});
    return next;
  }

  return { read, set };
}

module.exports = { createFastStockWatch, isWatchCode, MAX_WATCH, validCondition };
