"use strict";
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const {spawn}=require('node:child_process');
const curl='/usr/bin/curl',dir=fs.mkdtempSync(path.join(os.tmpdir(),'wb-cork-evidence-'));
const body=JSON.stringify({ok:true,html:'\u0001'.repeat(4096)}),results=[];
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const server=http.createServer((req,res)=>{res.setHeader('content-type','application/json');if(req.url==='/failure'){res.statusCode=500;res.end('{"ok":false}');}else res.end(body)});
async function run(mode,fail=false){
 const wrapper=path.join(dir,mode+'.js');
 fs.writeFileSync(wrapper,`const {spawn}=require('node:child_process'),fs=require('node:fs');let input='';process.stdin.on('data',data=>input+=data);process.stdin.on('end',()=>{process.stdout.cork();const p=spawn(${JSON.stringify(curl)},['--disable','--config','-'],{stdio:['pipe','pipe','pipe']});p.stdout.pipe(process.stdout);p.stderr.resume();p.on('error',()=>process.exit(4));p.on('close',code=>{fs.writeSync(3,JSON.stringify({pendingStdout:process.stdout.writableLength,highWaterMark:process.stdout.writableHighWaterMark,code})+'\\n');setImmediate(()=>process.stdout.uncork());${mode==='old'?'process.exit(code??5)':'process.exitCode=code??5'}});p.stdin.end(input);});`);
 const child=spawn(process.execPath,[wrapper],{stdio:['pipe','pipe','pipe','pipe']});
 let chunks=[],detail='';child.stdio[3].setEncoding('utf8');child.stdio[3].on('data',x=>detail+=x);child.stderr.resume();child.stdout.on('data',chunk=>chunks.push(chunk));
 const finished=new Promise((resolve,reject)=>{child.on('error',reject);child.on('close',(code,signal)=>resolve({code,signal}));});
 const options=[`url = "http://127.0.0.1:${server.address().port}/${fail?'failure':'success'}"`,'request = "GET"','silent','proto = "=http"','max-time = 12','write-out = "\\nV6_HTTP_STATUS:%{http_code}"'];if(fail)options.push('fail');child.stdin.end(options.join('\n')+'\n');
 const outcome=await finished,actual=Buffer.concat(chunks),suffix='\nV6_HTTP_STATUS:'+(fail?'500':'200'),expected=Buffer.from((fail?'':body)+suffix);const result={mode,scenario:fail?'real curl HTTP failure must retain exit 22':'real curl successful body held until close-scheduled uncork',expectedBytes:expected.length,actualBytes:actual.length,missingBytes:expected.length-actual.length,exact:actual.equals(expected),terminalStatus:actual.subarray(-suffix.length).toString()===suffix,expectedSha256:hash(expected),actualSha256:hash(actual),...outcome,forwarderDetail:detail.trim()?JSON.parse(detail.trim()):null};results.push(result);console.log(JSON.stringify(result));
}
(async()=>{await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));try{await run('old');await run('fixed');await run('fixed',true);}finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));fs.rmSync(dir,{recursive:true,force:true});fs.writeFileSync(path.join(__dirname,'reproduce-corked-drain-results.json'),JSON.stringify({source:'deterministic loopback stream-drain experiment; cork holds the complete bounded response, close schedules its release',node:process.version,results},null,2)+'\n');}})().catch(e=>{console.error(e);process.exitCode=1});
