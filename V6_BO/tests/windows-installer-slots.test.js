'use strict';
// Offline source contracts and a disposable filesystem model. These do not
// claim an EXE install, a PowerShell run or a login on the owner's computer.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const read=name=>fs.readFileSync(path.join(__dirname,'../deploy',name),'utf8');
const setup=read('windows-installer/TianShuV6.iss');
const installer=read('windows-host/TianShu-Install.ps1');
const first=read('windows-host/TianShu-FirstRun.ps1');
const desktop=read('windows-host/TianShu-Desktop.ps1');
function ordered(source,...fragments) {
 let offset=0;
 for(const fragment of fragments) {
  const index=source.indexOf(fragment,offset);
  assert.ok(index>=0,'missing or out of order: '+fragment);
  offset=index+fragment.length;
 }
}
test('SYS43 native EXE keeps first path and AppId but never overlays another version or its menu entry',()=>{
 assert.ok(setup.includes('AppId={{8EB4CD3A-D281-4A0B-A95F-89A5A7F9EF71}'));
 assert.ok(setup.includes('DefaultDirName={localappdata}\\Programs\\TianShuV6'));
 assert.ok(setup.includes('UninstallLogMode=new'));
 const files=setup.split('[Files]')[1].split('[Icons]')[0];
 assert.equal((files.match(/onlyifdoesntexist/g)||[]).length,2);
 assert.ok(files.includes('DestDir: "{code:BundlePath|runtime}"'));
 assert.ok(files.includes('DestDir: "{code:BundlePath|licenses}"'));
 for(const section of ['Icons','Run']) {
  const entry=setup.split('['+section+']')[1].split('\n')[1];
  assert.ok(entry.includes('{code:BundlePath|runtime}\\TianShu-FirstRun.ps1"" -Mode Setup'));
  assert.ok(entry.includes('WorkingDir: "{code:BundlePath|runtime}"'));
 }
 // ISCC checks the parent path before it invokes Pascal code. Compare the
 // [Icons] parent with the exact parent probed for collisions and reparse points.
 const icon=setup.split('[Icons]')[1].split('\n')[1];
 const parent='{autoprograms}\\天枢智策 V6';
 assert.ok(icon.startsWith('Name: "'+parent+'\\{code:MenuLeaf}";'));
 assert.ok(icon.endsWith('BeforeInstall: CheckMenu'));
 assert.ok(!setup.includes('Name: "{code:MenuPath}"'));
 assert.ok(setup.includes("Result := AddBackslash(ExpandConstant('"+parent+"')) + MenuLeaf(Param);"));
 ordered(setup,'function MenuLeaf(Param: String): String;', "Result := '继续安装或打开' + Suffix;",
  'function MenuPath(Param: String): String;', 'procedure CheckRoots;', "CheckDirectory(ExtractFileDir(MenuPath('')))");
 ordered(setup,'function PrepareToInstall',"Suffix := ''","BundlePath('runtime')","BundlePath('licenses')","MenuPath('') + '.lnk'","Suffix := '-' + IntToStr");
 assert.doesNotMatch(setup,/UninstallDelete|DelTree|DeleteFile|RemoveDir|ignoreversion/i);
});
test('SYS22 installation and removal reject redirection before accessing managed paths',()=>{
 assert.ok(setup.includes('GetFileAttributesW@kernel32.dll'));
 assert.ok(setup.includes('and 1024'));
 assert.ok(setup.includes("ExpandConstant('{localappdata}\\TianShuV6')"));
 ordered(setup,'function PrepareToInstall','CheckRoots','function InitializeUninstall','CheckRoots','CheckTree');
 ordered(installer,'function Verify-Package','Assert-PlainPath $Root','Assert-PlainPath $sumFile','ReadAllLines($sumFile)');
 assert.ok(installer.includes('Get-PackageFiles $Root'));
 assert.doesNotMatch(installer,/Remove-Item .*-(?:Recurse|r)\b/i);
 ordered(installer,'Assert-PlainPath $base','Assert-PlainPath $target','Verify-Package $source');
 ordered(desktop,'function Assert-Launcher','ReparsePoint','function Read-DesktopDistribution');
});
test('SYS43 first install resumes early, replacement waits for a matching backend and both pages',()=>{
 ordered(first,'Verify-Archive\n    if($Mode',"if(-not $hadLauncher) { Stage-Controls }","$status=Run-Control 'Status'",
  '$status.sourceSha -cne $installed',"$ready=Run-Control 'Entry'","Check-Entry 'http",
  "Check-Entry 'http","$confirmed=Run-Control 'Entry'",'$confirmed.entry.instance -cne $ready.entry.instance',
  'if($hadLauncher) { Stage-Controls }',"$published=Run-Control 'Entry'",'$published.entry.instance -cne $ready.entry.instance',
  "Start-Process 'http");
 assert.ok(first.includes("-Mode StageOnly -ExpectedSha $installed"));
 assert.ok(installer.includes('$sha -cne $ExpectedSha'));
 assert.ok(first.includes("$controller=Join-Path $PSScriptRoot 'windows-host.ps1'"));
 assert.ok(first.includes("$publishedPackage=([IO.File]::ReadAllText((Join-Path $staged 'source.json'))"));
});
test('SYS43 desktop conflicts and failed publication cannot redirect a previous launcher',()=>{
 ordered(installer,'Install-Shortcut -CheckOnly','Verify-Package $stage','[IO.Directory]::Move($target,$previous)',
  '[IO.Directory]::Move($stage,$target)','Install-Shortcut','catch','[IO.Directory]::Move($target,$stage)',
  'Move-Item -LiteralPath $previous -Destination $target');
 assert.ok(installer.includes('Assert-PlainPath $desktop'));
 assert.ok(installer.includes('$old.WorkingDirectory'));
 assert.ok(installer.includes('[IO.File]::Move($temporary,$desktop)'));
 assert.ok(installer.includes("Join-Path $target 'TianShu-Desktop.ps1'"));
 assert.ok(desktop.includes("Join-Path $installed 'TianShu-Desktop.ps1'"));
 assert.ok(desktop.includes("'TianShuV6\\current'"));
 assert.ok(desktop.includes('Startup-IsOurs'));
});

test('SYS43 manual actions stay on the displayed Ubuntu and checkbox restoration is read only',()=>{
 const read=desktop.slice(desktop.indexOf('function Read-DesktopDistribution'),desktop.indexOf('function Run-Host'));
 assert.doesNotMatch(read,/return 'Ubuntu-24\.04'/);
 ordered(desktop,'function Run-Host','$distro=Read-DesktopDistribution $true','function Get-State',
  '$selection=Read-DesktopDistribution $false',"Run-Host 'Status' $selection",'function Refresh-State',
  '$script:displayedDistribution=$state.Distribution','function Run-Button','Run-Host $Action $script:displayedDistribution');
 ordered(desktop,'function Sync-StartupCheckbox','$script:readingStartup=$true','$auto.Checked=Startup-IsOurs',
  'finally { $script:readingStartup=$false }','$auto.Add_CheckedChanged','if($script:readingStartup) { return }',
  'DialogResult]::Yes) { Sync-StartupCheckbox; return }','Set-Startup $auto.Checked');
 assert.ok(desktop.includes('[IO.File]::Move($tempLink,$startup)'));
 assert.ok(desktop.includes('$link.WorkingDirectory -ieq $installed'));
});
test('SYS43 setup preflights existing desktop conflicts before touching WSL',()=>{
 ordered(first,'function Verify-Archive',"$Mode -eq 'Setup'","'-CheckDesktop'",'-Mode Verify @checks',
  'Verify-Archive\n    if($Mode','Get-Command wsl.exe');
 ordered(installer,'if($CheckDesktop)','Install-Shortcut -CheckOnly','PACKAGE_VERIFIED:');
});
test('SYS22 use the actual manifest path rejection pattern for drive escapes, ADS, aliases and normal names',()=>{
 const reject=new RegExp(installer.match(/if \(\$name -match '([^']+)'/)[1]);
 for(const name of ['../private','a/../../private','a/./b','a//b','dir./file','dir /file','file.',
  'file ','/root','\\\\share\\record','C:/outside','a.txt:stream','a\\..\\escape','folder/'])
  assert.equal(reject.test(name),true,name);
 for(const name of ['source.json','payload/src/core/index.js','payload/目录/示例 2.js','payload/.valid/file.mjs'])
  assert.equal(reject.test(name),false,name);
});
test('SYS43 disposable model: recover current on a failed move or late shortcut error, then retry',t=>{
 const base=fs.mkdtempSync(path.join(os.tmpdir(),'v6-swap-'));
 t.after(()=>fs.rmSync(base,{recursive:true,force:true}));
 const current=path.join(base,'current'),account=path.join(base,'WSLDistribution.txt');
 fs.mkdirSync(current);fs.writeFileSync(path.join(current,'version'),'old');
 fs.writeFileSync(account,'Ubuntu');
 const open=()=>fs.readFileSync(path.join(current,'version'),'utf8');
 for(const step of ['move','shortcut','ok']) {
  const previous=path.join(base,'previous-'+step),stage=path.join(base,'staging-'+step);
  fs.mkdirSync(stage);fs.writeFileSync(path.join(stage,'version'),'new');
  fs.renameSync(current,previous);
  let published=false;
  try {
   if(step==='move')throw new Error(step);
   fs.renameSync(stage,current);published=true;
   if(step==='shortcut')throw new Error(step);
  } catch(e) {
   assert.equal(e.message,step);
   if(published)fs.renameSync(current,stage);
   if(!fs.existsSync(current))fs.renameSync(previous,current);
  }
  assert.equal(open(),step==='ok'?'new':'old');
  assert.equal(fs.readFileSync(account,'utf8'),'Ubuntu');
 }
 assert.equal(fs.readFileSync(path.join(base,'previous-ok','version'),'utf8'),'old');
});
test('SYS43 disposable model: overlay fails both ways, fresh slots survive partial install and latest-only removal',t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'v6-slots-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const app=path.join(root,'app'),outside=path.join(root,'private');
 fs.mkdirSync(app);fs.mkdirSync(outside);
 const marker=path.join(outside,'KEEP.txt');
 fs.writeFileSync(marker,'unchanged');
 const save=(dir,files,version)=>{
  for(const name of files) {
   const dest=path.join(dir,name);
   fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,version);
  }
 };
 const snapshot=dir=>fs.readdirSync(dir,{recursive:true}).filter(name=>fs.lstatSync(path.join(dir,name)).isFile())
  .map(name=>[name.split(path.sep).join('/'),fs.readFileSync(path.join(dir,name),'utf8')]).sort();
 const old=['source.json','payload/scripts/audit-view-idle-secure.js','payload/src/research/shortline/bark-notice.mjs'];
 const next=['source.json','payload/scripts/attach-close-review.py'];
 for(const [a,b] of [[old,next],[next,old]]) {
  const dir=path.join(root,'mixed-'+a.length);save(dir,a,'one');save(dir,b,'two');
  assert.ok(snapshot(dir).length>b.length,'old files trigger strict SHA256SUMS rejection');
 }
 const place=(files,version)=>{
  for(let i=0;i<100;i++) {
   const suffix=i?'-'+i:'';
   const targets=['runtime','licenses','menu'].map(n=>path.join(app,n+suffix));
   const existing=targets.map(p=>fs.lstatSync(p,{throwIfNoEntry:false}));
   if(existing.some(stat=>stat?.isSymbolicLink()))throw new Error('reparse');
   if(existing.some(Boolean))continue;
   const [runtime,licenses,menu]=targets;
   save(runtime,files,version);fs.mkdirSync(licenses);fs.writeFileSync(menu,runtime);
   return {runtime,licenses,menu};
  }
  throw new Error('full');
 };
 const initial=place(old,'old'),frozen=snapshot(initial.runtime);
 assert.equal(path.basename(initial.runtime),'runtime');
 fs.mkdirSync(path.join(app,'licenses-1'));
 const interrupted=place(['partial'],'partial'),upgrade=place(next,'new'),rollback=place(old,'old');
 assert.equal(path.basename(interrupted.runtime),'runtime-2');
 assert.equal(snapshot(upgrade.runtime).length,next.length);
 assert.deepEqual(snapshot(rollback.runtime),frozen);
 for(const slot of [initial,upgrade,rollback])assert.equal(fs.readFileSync(slot.menu,'utf8'),slot.runtime);
 for(const p of Object.values(rollback))fs.rmSync(p,{recursive:true,force:true});
 assert.equal(snapshot(upgrade.runtime).length,next.length);
 assert.deepEqual(snapshot(initial.runtime),frozen);
 fs.symlinkSync(outside,rollback.runtime,'junction');
 assert.throws(()=>place(next,'bad'),/reparse/);
 assert.equal(fs.readFileSync(marker,'utf8'),'unchanged');
});
