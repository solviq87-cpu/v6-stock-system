"""Optional personal re-capture of one public, unadjusted Tencent daily stock series. Never replayed as a historic first receipt."""
from pathlib import Path
from datetime import datetime,timezone
import sys,os,subprocess,json,hashlib
p=Path(os.environ['FAYO_PRIVATE'])/'tencent600519.json'
url='https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param=sh600519,day,,,180,'
if p.exists() or p.with_suffix('.meta').exists():raise FileExistsError(p.name)
started=datetime.now(timezone.utc).isoformat()
h=subprocess.run(['curl','--silent','--show-error','--max-time','20','--output',str(p),'--write-out','%{http_code}',url],capture_output=True,text=True,check=True)
received=datetime.now(timezone.utc).isoformat()
m={'source':'tencent','url':url,'http':h.stdout,'start':started,'knownAt':received,'bytes':p.stat().st_size,'sha256':hashlib.sha256(p.read_bytes()).hexdigest()}
p.with_suffix('.meta').write_text(json.dumps(m))
print(m)
assert h.stdout=='200'
