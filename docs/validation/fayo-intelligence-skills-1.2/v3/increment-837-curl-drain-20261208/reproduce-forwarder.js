"use strict";
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const {spawn}=require('node:child_process');
const curl='/usr/bin/curl',dir=fs.mkdtempSync(path.join(os.tmpdir(),'wb-forwarder-evidence-'));
const body=JSON.stringify({ok:true,published:true,site:{html:'\u0001'.repeat(2*1024*1024),title:'local-fixture',author:'local-fixture',at:1}});
const suffix='\nV6_HTTP_STATUS:200',expected=Buffer.from(body+suffix),results=[];
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const server=http.createServer((req,res)=>{res.setHeader('content-type','application/json');res.end(body)});
async function run(mode,index,delay){
 const wrapper=path.join(dir,mode+'.js');
 fs.writeFileSync(wrapper,`const {spawn}=require('node:child_process'),fs=require('node:fs');let input='';process.stdin.on('data',data=>input+=data);process.stdin.on('end',()=>{const p=spawn(${JSON.stringify(curl)},['--disable','--config','-'],{stdio:['pipe','pipe','pipe']});p.stdout.pipe(process.stdout);p.stderr.resume();p.on('error',()=>process.exit(4));p.on('close',code=>{fs.writeSync(3,JSON.stringify({pendingStdout:process.stdout.writableLength,code})+'\\n');${mode==='old'?'process.exit(code??5)':'process.exitCode=code??5'}});p.stdin.end(input);});`);
 const child=spawn(process.execPath,[wrapper],{stdio:['pipe','pipe','pipe','pipe']});
 let chunks=[],detail='';const started=Date.now();
 child.stdio[3].setEncoding('utf8');child.stdio[3].on('data',x=>detail+=x);
 child.stderr.resume();
 child.stdout.on('data',chunk=>{chunks.push(chunk);if(delay){child.stdout.pause();setTimeout(()=>child.stdout.resume(),delay);}});
 const finished=new Promise((resolve,reject)=>{child.on('error',reject);child.on('close',(code,signal)=>resolve({code,signal}));});
 child.stdin.end([`url = "http://127.0.0.1:${server.address().port}/api/site"`,'request = "GET"','silent','proto = "=http"','max-time = 12','max-filesize = 50331648','write-out = "\\nV6_HTTP_STATUS:%{http_code}"'].join('\n')+'\n');
 const outcome=await finished,actual=Buffer.concat(chunks);const result={mode,index,delayMsPerRead:delay,expectedBytes:expected.length,actualBytes:actual.length,missingBytes:expected.length-actual.length,exact:actual.equals(expected),terminalStatus:actual.subarray(-suffix.length).toString()===suffix,expectedSha256:hash(expected),actualSha256:hash(actual),elapsedMs:Date.now()-started,...outcome,forwarderDetail:detail.trim()?JSON.parse(detail.trim()):null};results.push(result);console.log(JSON.stringify(result));
}
(async()=>{await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));try{for(const mode of ['old','fixed'])for(let i=1;i<=3;i++)await run(mode,i,4);}finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));fs.rmSync(dir,{recursive:true,force:true});fs.writeFileSync(path.join(__dirname,'reproduce-forwarder-results.json'),JSON.stringify({source:'controlled loopback transport reproduction; no public request',node:process.version,results},null,2)+'\n');}})().catch(e=>{console.error(e);process.exitCode=1});
