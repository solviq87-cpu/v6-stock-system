'use strict';
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict'),os=require('node:os');
const [base,phase]=process.argv.slice(2);
assert.ok(Object.values(os.networkInterfaces()).flat().every(x=>x.internal));
const cp=require('node:child_process'),spawn=cp.spawnSync;
const up=path.join(__dirname,'tree/V6_BO/deploy/windows-host/safe-updater.js'),work=path.join(base,'qa');
const sha=fs.readFileSync(path.join(base,'sha'),'utf8').trim();
const report={scope:'offline synthetic git project, real installed executables and prepareCandidate, no apply or remote request',phase,node:process.version,sha,systemNpm:spawn('npm',['--version'],{env:process.env}).status===0,commands:[]};
assert.equal(report.systemNpm,false);
let stop=new Error('Reached next gate');
cp.spawnSync=(command,args,options)=>{
 if(command==='git' && args.includes('fetch')){
   assert(args.includes('https://github.com/solviq87-cpu/v6-stock-system.git'));
   args=args.map(v=>v==='https://github.com/solviq87-cpu/v6-stock-system.git'?path.join(base,'remote'):v);
   report.offlineRedirect=true;
 }
 if(command===process.execPath && args[0]==='tests/full-server-isolated-smoke.js')throw stop;
 if(command==='npm')assert.equal(options.env.HOME,path.join(work,'synthetic-home'));
 const r=spawn(command,args,options);
 report.commands.push({operation:command==='git'?'git-'+(args[0]==='-C'?args[2]:args[0]):command+' '+args.join(' '),exit:r.status,error:r.error?.code||null});
 return r;
};
const {prepareCandidate}=require(up);
(async()=>{
 let err;
 try{await prepareCandidate({sha},work);}catch(e){err=e;}finally{cp.spawnSync=spawn;}
 report.reachedNextGate=err===stop;
 report.blocker=err===stop?null:err?.code||'unknown';
 const resultFile=path.join(work,'synthetic-home','result.json');
 if(fs.existsSync(resultFile))report.fixture=JSON.parse(fs.readFileSync(resultFile));
 console.log(JSON.stringify(report));
 if(phase==='before')assert.equal(report.blocker,'candidate-dependencies-failed');
 assert.equal(report.reachedNextGate,true);assert.equal(report.fixture.privateNpm,true);
})().catch(e=>{console.error(e.name);process.exitCode=1;});
