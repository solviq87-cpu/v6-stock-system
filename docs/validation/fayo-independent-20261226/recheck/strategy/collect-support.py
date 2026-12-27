"""Optional fresh public personal receipts. Never use a new response in place of archived evidence."""
from pathlib import Path
from urllib.parse import urlparse
from hashlib import sha256
import sys,json,subprocess,time
if not __debug__:raise RuntimeError('Enable assertions')
O=Path(__file__).resolve().parent;D=Path(sys.argv[1])
for record in json.loads((O/'support.json').read_bytes())['cross']:
 c=record['symbol'];assert c in ['600050','000009']
 root=D if c=='600050'else D/c;root.mkdir(mode=0o700,parents=True,exist_ok=True)
 for m in record['allSources']:
  u=m['url'];v=urlparse(u);assert v.scheme=='https'and v.hostname in ['quotes.sina.cn','web.ifzq.gtimg.cn','q.stock.sohu.com']and c in u
  p=m['provider'];assert p in ['sina','tencent','sohu']
  f=root/(p+'.json')
  if f.exists():continue
  r=subprocess.run(['curl','--silent','--show-error','--max-time','25','--max-filesize','2500000','--output',str(f),'--write-out','%{http_code}',u],capture_output=True,text=True)
  assert r.returncode==0 and r.stdout=='200'
  b=f.read_bytes();a=dict(provider=p,url=u,http=r.stdout,retrievedAt=f.stat().st_mtime_ns//1000000,sha256=sha256(b).hexdigest(),bytes=len(b))
  f.with_suffix('.meta').write_text(json.dumps(a))
  print(c,p,'matches frozen hash',a['sha256']==m['sha256'],flush=True)
  time.sleep(1.2)
