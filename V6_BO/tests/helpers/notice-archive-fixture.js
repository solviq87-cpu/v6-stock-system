'use strict';
// Explicit in-memory storage boundary for existing VM sender tests. The real
// admission factory and real server functions still run; no test may omit a
// production persistence dependency and silently obtain sending permission.
const fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../../server'),'utf8');
function original(name){const a=source.indexOf('function '+name+'('),b=source.indexOf('\n}\n',a)+2;if(a<0||b<=a)throw Error('missing server archive fixture dependency '+name);return source.slice(a,b);}
function install(context){
 const ctx=vm.isContext(context)?context:vm.createContext(context);
 if(!Array.isArray(ctx.PUSH_LOG))ctx.PUSH_LOG=[];
 if(typeof ctx.PUSH_LOG.archiveOriginal!=='function'){
  // These producer tests isolate disk I/O. The actual-disk, failed-capture and
  // restart paths are separately executed by preservation/admission regressions.
  const saved=[];
  Object.defineProperty(ctx.PUSH_LOG,'archiveOriginal',{value:rows=>{
   if(!Array.isArray(rows))return false;
   saved.push(...structuredClone(rows));return true;
  }});
 }
 const originalRequire=ctx.require;
 ctx.require=name=>name==='./src/server/feishu-archive-admission'?require('../../src/server/feishu-archive-admission'):
  typeof originalRequire==='function'?originalRequire(name):(()=>{throw Error('unexpected VM dependency '+name);})();
 if(typeof ctx.stripHtmlTags!=='function')vm.runInContext(original('stripHtmlTags'),ctx);
 vm.runInContext(original('notificationArchiveAdmission'),ctx);
 return ctx;
}
function createContext(context,options){return install(vm.createContext(context,options));}
module.exports={install,createContext};
