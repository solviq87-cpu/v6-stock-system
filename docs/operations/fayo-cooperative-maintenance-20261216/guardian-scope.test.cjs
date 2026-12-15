'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),crypto=require('node:crypto');
const source=fs.readFileSync(process.env.FAYO_GUARDIAN_CANDIDATE,'utf8');
const digest=x=>crypto.createHash('sha256').update(x).digest('hex');
const target='/workspace/v6-fayo',gw=target+'/deploy-gateway';
function block(from,to){const a=source.indexOf(from),b=source.indexOf(to,a);assert.ok(a>=0&&b>a);return source.slice(a,b);}
test('candidate syntax compiles without importing a live Guardian',()=>{new vm.Script(source);});
test('process matching includes the approved preload and excludes other roots, other programs and extra arguments',()=>{
 const rows={
  10:{args:['node','server.js'],cwd:'/other',exe:'/usr/bin/node'},
  20:{args:['node','server.js'],cwd:target,exe:'/usr/bin/node'},
  30:{args:['node','--require',gw+'/server-mount.js','server.js'],cwd:target,exe:'/usr/bin/node'},
  40:{args:['node','--require','/other.js','server.js'],cwd:target,exe:'/usr/bin/node'},
  50:{args:['node','server.js','--other'],cwd:target,exe:'/usr/bin/node'},
  60:{args:['sh','server.js'],cwd:target,exe:'/usr/bin/sh'},
 };
 const fake={readdirSync:()=>Object.keys(rows),readFileSync:file=>{const [,pid,kind]=file.match(/^\/proc\/(\d+)\/(.*)$/);if(kind==='cmdline')return rows[pid].args.join('\0')+'\0';const fields=Array(20).fill('0');fields[19]='1234';return pid+' (node) '+fields.join(' ');},realpathSync:file=>{const [,pid,kind]=file.match(/^\/proc\/(\d+)\/(.*)$/);return rows[pid][kind];}};
 const context=vm.createContext({fs:fake,path,GW:gw,TARGET:target});vm.runInContext(block('function findServerPids() {','\nasync function portAlive'),context);
 assert.deepEqual(JSON.parse(JSON.stringify(vm.runInContext('findServerPids()',context))),[{pid:20,startTicks:'1234',preloaded:false},{pid:30,startTicks:'1234',preloaded:true}]);
});
test('start script has no process signal/cleanup and pins the startup-only preload',()=>{
 const context=vm.createContext({path,GW:gw,TARGET:target});vm.runInContext(block('function startScript() {','\nfunction spawnStart'),context);
 const script=vm.runInContext('startScript()',context);assert.ok(!/\bkill\b|\/proc|SIGTERM|SIGKILL/.test(script));
 assert.ok(script.includes('NODE_OPTIONS="--require '+gw+'/server-mount.js'));assert.ok(script.includes('nohup node server.js'));assert.ok(script.includes('${NODE_OPTIONS:+ ${NODE_OPTIONS}}'));
 for(const env of ['PORT=3000','QD_CLOUD=1','TZ=Asia/Shanghai'])assert.ok(script.includes(env));
});
test('a running writer prevents even scheduling a start',()=>{
 const context=vm.createContext({findServerPids:()=>[{pid:20}],spawn:()=>{throw Error('must not start');},fs:{readFileSync:()=>{throw Error('must not read');}}});
 vm.runInContext(block('function spawnStart(reason) {','\nlet recovering'),context);
 const r=vm.runInContext('spawnStart("test")',context);assert.equal(r.code,'COOPERATIVE_DRAIN_REQUIRED');assert.equal(r.scheduled,false);
});
test('a missing startup controller is an explicit blocked state with no live injection or fallback',async()=>{
 const context=vm.createContext({findServerPids:()=>[]});
 vm.runInContext(block('async function maintenanceAction(action, args) {','\nconst ACTIONS'),context);
 const r=await vm.runInContext('maintenanceAction("drain",{confirm:true})',context);
 assert.equal(r.code,'STARTUP_CONTROLLER_NOT_LOADED');assert.equal(r.productionMutation,false);
});
test('recover refuses to stop or restart an existing business instance',async()=>{
 const context=vm.createContext({health:async()=>({process:{running:true},port3000:true}),spawnStart:()=>{throw Error('must not start');}});
 vm.runInContext(block('let recovering = false;','\nasync function doRollback'),context);
 const r=await vm.runInContext('doRecover("test",true)',context);assert.equal(r.code,'COOPERATIVE_DRAIN_REQUIRED');assert.equal(r.restartScheduled,false);
});
test('the Guardian pins the exact tested preload bytes',()=>{
 const sha=source.match(/const MAINTENANCE_PRELOAD_SHA = '([a-f0-9]{64})';/)[1];
 assert.equal(sha,digest(fs.readFileSync(path.join(__dirname,'server-mount.js'))));
});
