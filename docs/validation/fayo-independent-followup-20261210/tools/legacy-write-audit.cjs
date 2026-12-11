'use strict';
// A module inventory must never run an offline experiment.
if(require.main===module){
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm');
const repo=path.resolve(process.argv[2]||path.join(__dirname,'../../../..'));
const source=fs.readFileSync(path.join(repo,'V6_BO/server.js'),'utf8');
const start=source.indexOf('function atomicWrite('),end=source.indexOf('\n}\n',start)+2;
if(start<0||end<=start)throw Error('source boundary missing');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-legacy-write-'));let oldMask;
try{
 fs.chmodSync(dir,0o700);const file=path.join(dir,'synthetic-state.json');fs.writeFileSync(file,'{"version":1}',{mode:0o600});
 const before=fs.statSync(file).mode&0o777,trace=[];
 const observed={...fs,writeFileSync(...a){trace.push('write');return fs.writeFileSync(...a);},renameSync(...a){trace.push('rename');return fs.renameSync(...a);},fsyncSync(...a){trace.push('fsync');return fs.fsyncSync(...a);}};
 const fn=vm.runInNewContext('('+source.slice(start,end)+')',{fs:observed,console:{error(){}}});
 oldMask=process.umask(0o022);const result=fn(file,'{"version":2}');
 console.log(JSON.stringify({sourceHead:require('node:child_process').execFileSync('git',['-C',repo,'rev-parse','HEAD'],{encoding:'utf8'}).trim(),returnedSuccess:result,beforeMode:before.toString(8),afterMode:(fs.statSync(file).mode&0o777).toString(8),trace,fsyncCalls:trace.filter(x=>x==='fsync').length,syntheticBytesMatch:fs.readFileSync(file,'utf8')==='{"version":2}',actualPowerFailureExercised:false,productionLeakObserved:false},null,2));
}finally{if(oldMask!==undefined)process.umask(oldMask);fs.rmSync(dir,{recursive:true,force:true});}
}
