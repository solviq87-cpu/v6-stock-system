'use strict';
// Offline wiring checks. The original PowerShell Probe modes also exercise
// their own validation functions on Windows without invoking WSL or the GUI.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const read=file=>fs.readFileSync(path.join(__dirname,'../deploy/windows-host',file),'utf8');
const wizard=read('TianShu-FirstRun.ps1'),desktop=read('TianShu-Desktop.ps1'),host=read('windows-host.ps1');
const cut=(source,first,next)=>{
 const a=source.indexOf(first),b=source.indexOf(next,a+first.length);
 assert.ok(a>=0&&b>a,first+' to '+next);return source.slice(a,b);
};
test('SYS43 first-run and reused normal instances verify Windows authentication and both exact page identities',()=>{
 const entry=cut(host,"$Action -eq 'Entry'","$Action -eq 'Open'");
 assert.match(entry,/Test-WindowsEndpoint/);assert.match(entry,/Get-RunningEntry/);
 const bytes=cut(wizard,'function Assert-PageIdentity','function Verify-Archive');
 assert.match(bytes,/text\/html/);assert.match(bytes,/\$actual -cne \$expected/);
 assert.match(bytes,/\$actual\.ToLowerInvariant\(\) -cne \$runningHash/);
 const opening=cut(wizard,"$ready=Run-Control 'Entry'","Start-Process 'http://127.0.0.1:8787/'");
 assert.match(opening,/Assert-PageIdentity .*Content-Type.*\$actual \$expected \$runningHash/);
 assert.match(opening,/Check-Entry .*tianshu\.html'.*\$ready\.entry\.home/);
 assert.match(opening,/Check-Entry .*index\.html'.*\$ready\.entry\.login/);
 const confirm=opening.slice(opening.indexOf("$confirmed=Run-Control 'Entry'"));
 for(const key of ['home','login','instance'])assert.ok(confirm.includes('$confirmed.entry.'+key+' -cne $ready.entry.'+key));
 assert.match(confirm,/ReadAllText.*source\.json/);
 assert.match(confirm,/\$finalPackage -cne \$installed/);
});
test('SYS43 login startup requires the saved original Ubuntu and checks the full instance version before and after',()=>{
 const selection=cut(desktop,'function Read-DesktopDistribution','function Run-Host');
 assert.match(selection,/WSLDistribution\.txt/);assert.match(selection,/ReparsePoint/);
 assert.match(selection,/if \(\$Required\).*throw/);
 const hostCall=cut(desktop,'function Run-Host','function Get-State');
 assert.match(hostCall,/Read-DesktopDistribution/);
 assert.match(hostCall,/\$distro -cne \$ExpectedDistribution/);
 const startup=cut(desktop,"if ($Mode -eq 'AutoStart')","Add-Type -AssemblyName");
 assert.match(startup,/Startup-IsOurs/);
 assert.match(startup,/\$target=Read-DesktopDistribution \$true/);
 assert.deepEqual([...startup.matchAll(/Run-Host '([A-Za-z]+)' \$target/g)].map(m=>m[1]),['Status','Start','Status']);
 assert.match(startup,/\$after\.Result\.sourceSha -cne \$before\.Result\.sourceSha/);
 assert.doesNotMatch(startup,/Initialize|ApplyUpdate|Run-Host '(Stop|Update)'/);
 assert.match(cut(desktop,'function Set-Startup',"if ($Mode -eq 'Probe')"),/if \(\$Enabled\).*Read-DesktopDistribution \$true/);
});
test('SYS22 desktop and wizard probes validate decisions without modifying settings or starting WSL',()=>{
 const first=cut(wizard,"if($Mode -eq 'Probe')","Write-Output 'NATIVE_FIRST_RUN_PROBE_OK'");
 const second=cut(desktop,"if ($Mode -eq 'Probe')","Write-Output 'DESKTOP_PROBE_OK'");
 assert.ok((first.match(/Assert-PageIdentity /g)||[]).length>=2);
 assert.match(second,/Test-StartupStatus/);
 for(const probe of [first,second])assert.doesNotMatch(probe,/Invoke-WebRequest|Start-Process|Run-Control |Run-Host |Set-Startup |WriteAllText|wsl\.exe|Remove-Item/);
});
