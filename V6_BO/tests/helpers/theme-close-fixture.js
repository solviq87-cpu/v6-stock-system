'use strict';
// Isolated source responses only. The reader, stores, history selector, HTTP
// route and nova assets remain the repository implementations. No live config.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createFixture}=require('./v6-studio-fixture');
const day='2026-11-20',previous='2026-11-19';
async function createThemeCloseFixture(){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-theme-close-'));
 const clock=path.join(dir,'clock'),control=path.join(dir,'control.json'),seed=path.join(dir,'seed.json');
 let now=Date.parse(day+'T19:00:00+08:00'),mode='valid',instance;
 const write=()=>{fs.writeFileSync(clock,String(now));fs.writeFileSync(control,JSON.stringify({mode,day,previous}));};
 write();fs.writeFileSync(seed,'{}');
 const source=fs.readFileSync(path.join(__dirname,'../../server.js'),'utf8');
 const declaration="const readCloseReviewEvidence = require('./src/core/close-review-evidence').createCloseReviewReader({";
 const dependencies="  market:em,fetchBrief:require('./src/core/close-review-evidence').fetchThsDailyBrief,poolFile:path.join(__dirname,'data','close-review-limit-pools.json'),";
 if(source.split(declaration).length!==2||source.split(dependencies).length!==2)throw Error('original close fixture anchor changed');
 const injected=`
const themeCloseControl=()=>JSON.parse(fs.readFileSync(${JSON.stringify(control)},'utf8'));
for(const [name,bytes] of Object.entries(JSON.parse(fs.readFileSync(${JSON.stringify(seed)},'utf8')))){
 const file=path.join(__dirname,'data',name);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,Buffer.from(bytes,'base64'));
}
function themeClosePool(requestedDay,kind){
 const c=themeCloseControl(),current=requestedDay===c.day;
 if(c.mode==='missing'||current&&c.mode==='mixed'&&kind==='broken')return null;
 const industry=current&&c.mode==='revision'?'通信':'电子';
 const stocks=kind==='sealed'?[['600001','同池甲',current?3:2,industry],['600003','同池乙',1,'汽车']]:[['600002','同池炸板',null,industry],['600004','分类缺失',null,null]];
 if(!current&&kind==='sealed')stocks.push(['600009','前日高位',2,'电子']);
 const result={source:'eastmoney',tradeDate:requestedDay,requestedDate:requestedDay,scope:'沪深专题池',board:'all',scopeId:'original-scope',
  complete:true,partial:false,totalCount:stocks.length,retrievedAt:Date.now()-1000,
  records:stocks.map(([symbol,name,consecutiveLimits,industry])=>({symbol,name,consecutiveLimits,industry,breakCount:1,amountCny:100000000,firstSealTime:'093100'}))};
 if(current&&kind==='broken'){
  if(c.mode==='scope-conflict')result.board='main';
  if(c.mode==='overlap')result.records[0].symbol='600001';
  if(c.mode==='withdrawn')result.records[0].quality={status:'withdrawn'};
  if(c.mode==='expired')result.expiredAt=Date.now()-1000;
 }
 if(!current&&c.mode==='previous-withdrawn')result.status='withdrawn';
 return result;
}
`;
 const deps=`  market:{fetchZtReason:async()=>themeCloseControl().mode==='missing'?new Map():new Map([['600001',{reason:'同日原归因',reasonTradeDate:themeCloseControl().day}]]),fetchDTCount:async()=>null,fetchIdxRt:async()=>[],fetchLhb:async()=>null,get:async()=>null},
  fetchPool:async(d,k)=>themeClosePool(d,k),fetchReason:async()=>null,fetchBrief:async()=>null,poolFile:path.join(__dirname,'data','close-review-limit-pools.json'),`;
 const serverSource=source.replace(declaration,injected+declaration).replace(dependencies,deps);
 const start=()=>createFixture({count:0,serverSource,clockFile:clock});
 const token=()=>instance.deviceToken||instance.token;
 const request=(url,method='GET',body=null,tok=token())=>instance.request(url,method,body,tok);
 try{
  instance=await start();
  return {day,previous,get now(){return now;},get port(){return instance.port;},get tmp(){return instance.tmp;},
   get token(){return token();},get viewerToken(){return instance.viewerToken;},get password(){return instance.password;},
   request,
   async set(next){mode=next;now+=300001;write();return request('/api/close-review-evidence?date='+day);},
   async restart(){
    const saved={};for(const name of ['close-review-limit-pools.json','close-review-reports/'+day+'.json']){
     const file=path.join(instance.tmp,'data',name);if(fs.existsSync(file))saved[name]=fs.readFileSync(file).toString('base64');
    }
    fs.writeFileSync(seed,JSON.stringify(saved));await instance.close();instance=await start();
   },
   archive:()=>JSON.parse(fs.readFileSync(path.join(instance.tmp,'data','close-review-limit-pools.json'),'utf8')),
   async close(){try{await instance?.close();}finally{fs.rmSync(dir,{recursive:true,force:true});}}
  };
 }catch(error){try{await instance?.close();}finally{fs.rmSync(dir,{recursive:true,force:true});}throw error;}
}
module.exports={createThemeCloseFixture};
