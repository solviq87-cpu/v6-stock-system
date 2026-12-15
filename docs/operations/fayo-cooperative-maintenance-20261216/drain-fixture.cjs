'use strict';
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),net=require('node:net');
const {install}=require('./server-mount');
const dir=process.argv[2],scenario=process.argv[3];let validFreeze=true,finish=null,unknown=null;
const records=[];
const audit={verifyChain:()=>({ok:scenario!=='bad-audit'}),append:x=>{records.push(x);fs.appendFileSync(path.join(dir,'audit.jsonl'),JSON.stringify(x)+'\n');return {hash:'test-only-audit'};}};
let ctl;
try{ctl=install({audit,freezeStatus:()=>({valid:true,active:validFreeze,owner:'release-tx'}),token:'fixture-secret',root:dir,ports:null,quietMs:20,deadlineMs:scenario==='deadline'?150:5000});}
catch(e){process.send({installationError:e.message});process.exit(0);}
const base=()=>({expectedPid:process.pid,expectedStartTicks:fs.readFileSync('/proc/self/stat','utf8').split(/\) /).pop().split(/\s+/)[19],owner:'release-tx'});
ctl.inControl(()=>{
 const control=net.createServer(socket=>{
  let text='';socket.on('data',chunk=>{text+=chunk;if(!text.endsWith('\n'))return;
   const msg=JSON.parse(text);
 let result;
 try{
  if(msg.kind==='finish'){finish?.();result={ok:true};}
  else if(msg.kind==='freeze-off'){validFreeze=false;result={ok:true};}
  else if(msg.kind==='close-unknown'){unknown.close();result={ok:true};}
  else result=ctl.command({...base(),...msg.args},msg.token===undefined?'fixture-secret':msg.token);
 }catch(e){result={ok:false,code:e.message};}
   socket.end(JSON.stringify(result)+'\n');
  });
 });
 control.listen(path.join(dir,'control.sock'));
});
const count=()=>fs.appendFileSync(path.join(dir,'ticks'),'x');
setInterval(count,15);
if(scenario==='promise'||scenario==='deadline'){
 new Promise(resolve=>{finish=resolve;}).then(()=>fs.writeFileSync(path.join(dir,'promise-finished'),'preserved'));
}
if(scenario==='callback')setTimeout(()=>fs.writeFile(path.join(dir,'late-write'),'preserved',()=>{}),100);
if(scenario==='unknown'){
 unknown=net.createServer();unknown.listen(0,'127.0.0.1');
}
const server=http.createServer((req,res)=>{
 if(req.url==='/held'){setTimeout(()=>res.end('finished'),200);return;}
 if(req.url==='/sse'){if(scenario==='sse-cleanup')res.once('finish',()=>setTimeout(()=>fs.writeFileSync(path.join(dir,'cleanup-finished'),'preserved'),150));res.writeHead(200,{'Content-Type':'text/event-stream'});res.write('data: existing\n\n');return;}
 fs.appendFileSync(path.join(dir,'admitted'),'x');res.end('business');
});
server.listen(0,'127.0.0.1',()=>ctl.inControl(()=>{process.send({ready:true,port:server.address().port,identity:base()},()=>process.disconnect());}));
ctl.inControl(()=>{setTimeout(()=>process.exit(7),10000).unref();});
