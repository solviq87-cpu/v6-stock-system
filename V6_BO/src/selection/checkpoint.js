'use strict';
const fs=require('node:fs'),path=require('node:path');
const {createHash}=require('node:crypto');
const {readBoundedJson}=require('../core/bounded-evidence-json');
const {isAShareCalendarDate}=require('../core/a-share-calendar');
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const options={localOnly:true,rejectPublic:true,requireMode600:true,maxBytes:32*1024*1024};
function targetFor(dir,day){
 if(!isAShareCalendarDate(day))throw Error('交易日无效');
 return path.join(dir,'personal-observations','pools-'+day+'.json');
}
function readCheckpoint(dir,day){
 const file=targetFor(dir,day);
 if(!fs.existsSync(file))return null;
 const {view,quotes,sha256}=readBoundedJson(file,options);
 if(!view||view.day!==day||sha256!==digest({view,quotes})||view.canNotify!==false||view.canRecommend!==false||
   view.learningEligible!==false||view.pools?.length!==22||view.pools.some(p=>p.items.some(r=>
    r.canNotify!==false||r.canRecommend!==false||r.canTrade!==false||r.learningEligible!==false)))
  throw Error('选股批次校验失败');
 return {view,quotes};
}
function savedView(dir,day){return readCheckpoint(dir,day)?.view;}
module.exports={targetFor,savedView,readCheckpoint,digest,options};
