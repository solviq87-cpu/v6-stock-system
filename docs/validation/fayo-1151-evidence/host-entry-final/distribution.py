import os,json,subprocess,sys,tempfile
from pathlib import Path
HERE=Path(__file__).resolve().parent
PWSH=os.environ['FAYO_TEST_PWSH']
with tempfile.TemporaryDirectory() as wd:
 t=Path(wd); home=t/'test user'; config=home/'Local App Data'; (config/'TianShuV6').mkdir(parents=True)
 wsl=t/'wsl.exe';record=t/'calls'; pkg=HERE/'tree'/'V6_BO'
 wsl.write_text('''#!/usr/bin/env python3
import json,sys,os,pathlib
a=sys.argv[1:]
with open(os.environ['WSL_PROBE'],'a') as f:f.write(json.dumps([a[1],a[3]])+'\\n')
if a[3]=='wslpath':print('/tmp/dry-office')
if a[3]=='bash':assert a[-1]=='status' or '--home' in a
''');wsl.chmod(0o700)
 env=dict(OS='Windows_NT',HOME=str(home),LOCALAPPDATA=str(config),WSL_PROBE=str(record),PATH=str(t)+':'+os.environ['PATH'],LANG='C.UTF-8',POWERSHELL_TELEMETRY_OPTOUT='1',DOTNET_CLI_TELEMETRY_OPTOUT='1')
 saved=config/'TianShuV6/WSLDistribution.txt';checks=0
 for label,selection,flags,expected in [('default',None,[],'Ubuntu-24.04'),('selected','Ubuntu',[],'Ubuntu'),('mismatch','Raw',[],None),('explicit','Ubuntu',['-Distribution','Ubuntu-24.04'],'Ubuntu-24.04'),('custom','Ubuntu',['-InstallationHome','/home/user/separate'],'Ubuntu-24.04')]:
  saved.unlink(missing_ok=True);record.unlink(missing_ok=True)
  if selection:saved.write_text(selection)
  r=subprocess.run([PWSH,'-NoProfile','-File',str(pkg/'deploy/windows-host/windows-host.ps1'),'-Action','UpdateStatus',*flags],env=env,timeout=10,capture_output=True)
  calls=list(map(json.loads,record.read_text().splitlines()))if record.exists()else []
  ok=(r.returncode==1 and not calls)if not expected else r.returncode==0 and calls==[[expected,'wslpath'],[expected,'bash']]
  print(json.dumps(dict(scope='Linux PowerShell with stub WSL argument capture only',case=label,exit=r.returncode,calls=calls,ok=ok)))
  if ok:checks+=1
 sys.exit(0 if checks==5 else 1)
