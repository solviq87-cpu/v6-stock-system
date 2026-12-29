'use strict';
// Only a private, explicitly opened observation window receives copies.
// An evidence request cannot start a collector or change its permissions.
const fs=require('node:fs'),path=require('node:path');
const {readBoundedJson}=require('../core/bounded-evidence-json');
const {digest}=require('../selection/checkpoint');
const {writePrivateSettings}=require('./settings-paths');
const {isAShareCalendarDate,aShareCalendarDate}=require('../core/a-share-calendar');
function directory(root,day,create=false){
 if(!isAShareCalendarDate(day))throw Error('日期无效');
 let dir=path.resolve(root);
 for(const name of ['data','personal-opening',day]){
  dir=path.join(dir,name);
  if(create&&!fs.existsSync(dir))fs.mkdirSync(dir,{mode:0o700});
  const st=fs.lstatSync(dir);
  if(!st.isDirectory()||fs.realpathSync(dir)!==dir||name!=='data'&&(st.mode&0o077))throw Error('受限取证目录异常');
 }
 return dir;
}
function save(root,day,at,value,check){
 let dir,window;
 try{
  dir=directory(root,day);
  window=readBoundedJson(path.join(dir,'window.json'),{requireMode600:true,maxBytes:1024,localOnly:true,rejectPublic:true});
 }catch(e){if(e.code==='ENOENT')return;throw e;}
 if(!Number.isSafeInteger(at)||aShareCalendarDate(at)!==day||![window.from,window.to].every(Number.isSafeInteger)||
  at<window.from||at>window.to||window.to-window.from>3600000||!check())return;
 const name=at+'-'+digest(value)+'.json';
 writePrivateSettings(path.join(dir,name),JSON.stringify(value),{beforeRename(){
  if(!check())throw Error('采集上下文变化');
 }});
}
function capture(root,day,sample,packetHash,check,type){
 save(root,day,sample.receivedAt,{type:type??(sample.requested?'focus':'base'),packetHash,sample},check);
}
function record(root,view,packetHash,check){
 const {day,completedAt,qualification,marketRisk,coverage}=view;
 const movement=view.pools.find(p=>p.id==='movement');
 const abnormal=movement?.items.map(r=>r.code)??[];
 save(root,day,completedAt,{type:'scan',packetHash,day,completedAt,quotes:qualification?.quotes,
  pools:qualification?.pools,round:coverage?.round,roster:coverage?.roster,market:marketRisk?.level,
  warningCount:view.riskChanges?.length,abnormal},check);
}
module.exports={directory,capture,record};
