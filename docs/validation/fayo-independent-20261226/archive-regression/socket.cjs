'use strict';
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),crypto=require('node:crypto');
const hash=x=>crypto.createHash('sha256').update(x).digest('hex');
const dir=process.env.TMPDIR;
const sources=process.argv.slice(2).map(sha=>{
 const file=path.resolve(dir,sha+'.cjs');return {sha,sha256:hash(fs.readFileSync(file)),request:require(file).request};
});
async function trial(src,delay,seed,keepAlive,phase='headers'){
 const sockets=new Set(), hits=[];let primed;
 const server=http.createServer((req,res)=>{
  sockets.add(req.socket);hits.push({reuse:sockets.size===1&&hits.length>0,requestConnection:req.headers.connection});
  if(req.url==='/prime')return res.end('{}');
  if(phase==='body'){res.writeHead(200);res.write('{');}
  setTimeout(()=>res.end(phase==='body'?'}':'{}'),delay);
 });
 server.keepAliveTimeout=keepAlive;
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const port=server.address().port;
 try{
  if(seed)primed=(await src.request(port,'/prime')).headers['keep-alive'];
  const start=performance.now();
  let result;
  try{const r=await src.request(port,'/api/research/evolution');result={status:r.status};}
  catch(e){if(!e.message.startsWith('studio fixture timeout '))throw e;result=JSON.parse(e.message.slice('studio fixture timeout '.length));}
  return {sha:src.sha,delay,seed,keepAlive,phase,primed,sockets:sockets.size,hits,actual:result,ms:+(performance.now()-start).toFixed(2)};
 }finally{server.close();server.closeAllConnections();}
}
(async()=>{
 const pairs=[[3600,true,5000],[4450,true,5000],[4450,false,5000],[4450,true,8000],[5350,true,5000],[4450,true,5000,'body']];
 const records=await Promise.all(sources.flatMap(src=>pairs.map(p=>trial(src,...p))));
 console.log(JSON.stringify({time:new Date().toISOString(),node:process.version,fixture:'V6_BO/tests/helpers/v6-studio-fixture.js',scope:'loopback, same binary, original request() and timeout, delayed control only',sources,records},null,1));
})().catch(e=>{console.error(e);process.exitCode=1;});
