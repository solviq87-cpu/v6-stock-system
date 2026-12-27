"""One explicitly named SZSE week per invocation. Check for an existing receipt before using the original public endpoint."""
from pathlib import Path
from hashlib import sha256
from datetime import datetime,timezone
import json,os,sys
from urllib.request import Request,urlopen
if not __debug__:raise RuntimeError('Enable assertions')
f=sys.argv[1];assert f in ['01','08','15']
d='2026-06-'+f;end='2026-06-'+{'01':'05','08':'12','15':'18'}[f]
name='events-stock'+d[5:]+'.xlsx'
D=Path(os.environ['FAYO_PRIVATE']);dest=D/name;meta=D/(name+'.meta')
url='https://www.szse.cn/api/report/ShowReport?SHOWTYPE=xlsx&CATALOGID=1815_stock_snapshot&TABKEY=tab1&txtBeginDate='+d+'&txtEndDate='+end
ref='https://www.szse.cn/market/trend/index.html'
if meta.exists():
 m=json.loads(meta.read_bytes());assert m['url']==url and m['sha256']==sha256(dest.read_bytes()).hexdigest();print('reused',name);sys.exit(0)
assert not dest.exists()
clock=lambda:datetime.now(timezone.utc).isoformat(timespec='milliseconds')
start=clock()
with urlopen(Request(url,headers={'Referer':ref}),timeout=35) as r:
 assert r.status==200
 raw=r.read(3000001)
 assert len(raw)<=3000000 and raw[:2]==b'PK'
 m=dict(name=name,url=url,referer=ref,post=None,startAt=start,status=r.status,bytes=len(raw),sha256=sha256(raw).hexdigest(),knownAt=clock())
 dest.write_bytes(raw);meta.write_text(json.dumps(m,indent=2))
print(m)
