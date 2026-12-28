'use strict';
const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {build}=require('./tree/V6_BO/scripts/build-fayo-upgrade-entry');
const stage=process.argv[2],root=process.env.WSL_PROBE_DIR;
const sha=fs.readFileSync(path.join(__dirname,'baseline.txt'),'utf8').trim();
const cmd=path.join(root,'entry.cmd'),ps=path.join(root,'probe.ps1'),selected=path.join(process.env.LOCALAPPDATA,'TianShuV6/WSLDistribution.txt');
const args=path.join(root,'args.jsonl'),opened=path.join(root,'opened');
const hash=data=>crypto.createHash('sha256').update(data).digest('hex');
const control=name=>fs.readFileSync(path.join(__dirname,'tree/V6_BO/deploy/windows-host',name));
const page=name=>fs.readFileSync(path.join('payload/public/nova',name));
fs.writeFileSync(ps,`function Start-Process { param([string]$FilePath) [IO.File]::WriteAllText($env:PROBE_OPENED,$FilePath) }
$raw=[IO.File]::ReadAllText($env:PROBE_CMD)
$mark=':FAYO_POWERSHELL_PAYLOAD'
& ([ScriptBlock]::Create($raw.Substring($raw.LastIndexOf($mark)+$mark.Length)))
`);
async function main(){
 console.log(JSON.stringify({scope:'original Linux local host payload, private isolated smoke, real PowerShell on Linux with WSL argument stubs and no browser launch, no installation or update on Windows'}));
 for(const [route,asset] of [['/','tianshu.html'],['/nova/index.html?fayoReturn=tianshu','index.html']]){
  const response=await fetch('http://127.0.0.1:8787'+route,{redirect:'error'});
  const bytes=Buffer.from(await response.arrayBuffer());
  assert.equal(hash(bytes),hash(page(asset)));
  console.log(JSON.stringify({route,asset,bytes:bytes.length,status:response.status,sha256:hash(bytes),bootStatus:bytes.includes('id="bootStatus"'),fayoRoot:bytes.includes('id="fayo-root"')}));
 }
 const cases=stage==='before'?['stored','default']:['stored','default','unknown','bad-home','bad-login','custom'];
 for(const name of cases){
  for(const f of [selected,opened,args])fs.rmSync(f,{force:true});
  if(name!=='default')fs.writeFileSync(selected,name==='unknown'?'Other':'Ubuntu');
  const readPage=file=>((name==='bad-home'&&file==='tianshu.html')||(name==='bad-login'&&file==='index.html'))?Buffer.concat([page(file),Buffer.from(' ')]):page(file);
  const readSource=key=>key.startsWith('../../public/nova/')?readPage(path.basename(key)):control(key);
  const entry=build({sha,installationName:name==='custom'?'.tian-shu-separate':'.tian-shu-local',readSource});
  fs.writeFileSync(cmd,entry.cmd);
  const result=spawnSync(process.env.FAYO_TEST_PWSH,['-NoProfile','-NonInteractive','-File',ps],{encoding:'utf8',env:{...process.env,OS:'Windows_NT',PROBE_OPENED:opened,PROBE_CMD:cmd,POWERSHELL_TELEMETRY_OPTOUT:'1',DOTNET_CLI_TELEMETRY_OPTOUT:'1'},timeout:25000});
  const calls=fs.existsSync(args)?fs.readFileSync(args,'utf8').trim().split('\n').map(JSON.parse):[];
  const url=fs.existsSync(opened)?fs.readFileSync(opened,'utf8'):'';
  const expectedTarget=['default','custom'].includes(name)?'Ubuntu-24.04':'Ubuntu';
  const targeted=name==='unknown'?calls.length===0:calls.length===2&&calls.every(x=>x.target===expectedTarget);
  const shouldOpen=['default','stored','custom'].includes(name);
  const open=url==='http://127.0.0.1:8787/';
  const ok=targeted&&open===shouldOpen&&result.status===(shouldOpen?0:1);
  console.log(JSON.stringify({name,calls,targeted,exit:result.status,authorizedOpen:open,ok,legacyBlocked:result.stdout.includes('Windows 尚未连通新页面'),sha256:entry.sha256}));
  if(stage!=='before'&&!ok){console.error(result.stdout.slice(0,280));throw new Error('check failed');}
 }
 if(stage==='before')throw Error('pre-fix checks failed');
}
main().catch(e=>{console.error(e.message);process.exitCode=1});
