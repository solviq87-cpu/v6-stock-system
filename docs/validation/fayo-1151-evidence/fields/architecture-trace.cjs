'use strict';
// REPORT01. Local Node debugger session only, no inspector port. Record the
// first entry per original target, file/line frames and argument types only.
const fs=require('node:fs'),path=require('node:path'),inspector=require('node:inspector');
const {pathToFileURL,fileURLToPath}=require('node:url');
const {AsyncLocalStorage}=require('node:async_hooks');
const context=new AsyncLocalStorage();
const probe=process.env.FAYO_ARCH_PROBE;
if(!probe)throw Error('No isolated output specified');
const {entries,routes,out}=JSON.parse(fs.readFileSync(probe,'utf8'));
const session=new inspector.Session();
const ids=new Map(),sources=new Map();
const file=path.join(out,'entries.jsonl');
const write=data=>fs.appendFileSync(file,JSON.stringify(data)+'\n',{mode:0o600});
const api=routes.length>0;
const seen=new Set();
function windowCoverage(ordinal) {
 session.post('Profiler.takePreciseCoverage',(error,result)=>{
  if(error)throw error;
  if(ordinal===undefined)return;
  const files={};
  for(const item of result.result){
   const rel=sources.get(item.scriptId);
   if(!rel||!/[.](?:m?js|cjs)$/.test(rel))continue;
   const count=item.functions.filter(f=>f.ranges[0]?.count>0).length;
   if(count)files[rel]=count;
  }
  fs.appendFileSync(path.join(out,'windows.jsonl'),JSON.stringify({ordinal,files})+'\n',{mode:0o600});
 });
}
if(api)require('node:diagnostics_channel').subscribe('http.server.request.start',({request,response})=>{
  const ordinal=request.headers['x-fayo-local-ordinal'];
  if(request.method==='GET'&&String(routes.indexOf(request.url))===ordinal){
    context.enterWith({ordinal:Number(ordinal)});
    windowCoverage();
    response.once('finish',()=>windowCoverage(Number(ordinal)));
  }
});
session.connect();
session.on('Debugger.scriptParsed',({params:r})=>{
 if(!r.url.startsWith('file:'))return;
 const rel=path.relative(process.cwd(),fileURLToPath(r.url));
 if(!rel.startsWith('..')&&!path.isAbsolute(rel))sources.set(r.scriptId,rel);
});
const frameInfo=frame=>{
 const location=frame.location||frame;
 const rel=sources.get(location.scriptId);
 if(!rel)return null;
 return {file:rel,name:frame.functionName,line:location.lineNumber+1};
};
session.on('Debugger.paused',({params:r})=>{
 try {
  for(const id of r.hitBreakpoints||[]){
   const item=ids.get(id),at=context.getStore()?.ordinal;
   if(!item||api&&(at===undefined||!item.everyRoute&&at!==item.routeIndex))continue;
   if(seen.has(item.index+':'+at))continue;
   const first=r.callFrames[0];
   if(first?.functionName!==item.name)continue;
   const stack=r.callFrames.map(frameInfo).filter(Boolean);
   const asyncFrames=[];
   for(let block=r.asyncStackTrace;block;block=block.parent)
     asyncFrames.push(...block.callFrames.map(frameInfo).filter(Boolean));
   const local=first.scopeChain.find(scope=>scope.type==='local');
   const types={};
   if(local)session.post('Runtime.getProperties',{objectId:local.object.objectId,ownProperties:true},(e,props)=>{
    if(e||!props)return;
    for(const p of props.result){
     if(!item.params.includes(p.name)||!p.value)continue;
     types[p.name]=p.value.subtype||p.value.type;
    }
   });
   write({index:item.index,routeIndex:at??null,stack,asyncFrames,types});
   seen.add(item.index+':'+at);
   if(item.everyRoute)continue;
   session.post('Debugger.removeBreakpoint',{breakpointId:id});
   ids.delete(id);
  }
 } finally {
  session.post('Debugger.resume');
 }
});
session.post('Debugger.enable');
if(api){
 session.post('Profiler.enable');
 session.post('Profiler.startPreciseCoverage',{callCount:true,detailed:false});
}
session.post('Debugger.setAsyncCallStackDepth',{maxDepth:5});
for(const item of entries){
 const url=pathToFileURL(path.resolve(item.file)).href;
 session.post('Debugger.setBreakpointByUrl',{lineNumber:item.line-1,columnNumber:item.column,url},(e,point)=>{
   if(e)throw e;
   ids.set(point.breakpointId,item);
 });
}
