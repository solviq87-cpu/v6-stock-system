"""Optional direct one-batch reproduction against an existing approved private source receipt.
Use separately with 5 through 8 only. No remote addresses, bodies, sessions or government filings copied to the report."""
from pathlib import Path
from urllib.parse import urlsplit,parse_qs
from datetime import datetime,timezone
import os,json,sys,hashlib,subprocess
if not __debug__:raise RuntimeError('Assertions required')
O=Path(__file__).resolve().parent;P=Path(os.environ['FAYO_PRIVATE'])/'relay';B=Path(os.environ['BUSINESS_WEB'])
P.mkdir(exist_ok=True,mode=0o700)
now=lambda:datetime.now(timezone.utc)
sha=lambda b:hashlib.sha256(b).hexdigest()
f=O/'plan.json';assert sha(f.read_bytes())=='88dbde5b294d3cbd4760859de503ed4c59d1e29945aeb8c3e20854adae18ef75'
idx=int(sys.argv[1]);assert idx in (5,6,7,8)
stocks=json.loads(f.read_bytes())['shanghaiBatches'][idx-5];assert len(stocks)in(6,7) and len(set(stocks))==len(stocks)
prev=B/'sohu1.json';receipt=json.loads((B/'sohu1.json.json').read_bytes())
assert receipt['sha256']=='5ceaaf46def287a0fe6f8d9be678c3583de948211667598e0d1dfe14ad26493b'==sha(prev.read_bytes())
src=receipt['url'];parts=urlsplit(src);qs=parse_qs(parts.query)
assert parts.scheme=='https' and not parts.username and not parts.password
assert parts.hostname=='.'.join(['q','stock','sohu','com'])and parts.path=='/hisHq' and receipt['referer']is None
assert qs['end']==['20261225'] and qs['start']==['20261221']
new=src.replace('code='+qs['code'][0],'code='+','.join('cn_'+s for s in stocks))
assert len(new)<=len(src) and urlsplit(new).netloc==parts.netloc
d=P/('sh'+str(idx)+'.raw');m=d.with_suffix('.raw.json')
if m.exists():
 meta=json.loads(m.read_bytes());assert meta['sha256']==sha(d.read_bytes()) and meta['url']==new and meta['status']==200
 print('Existing receipt verified.',idx);sys.exit(0)
assert not d.exists()and not (P/('hold'+str(idx))).exists()
if idx in (5,6,7,8):
 met=json.loads((P/('sh'+str(idx-1)+'.raw.json')).read_bytes());assert met['status']==200 and met['validBatch']
 assert(now()-datetime.fromisoformat(met['receivedAt'])).total_seconds()>=20,'Maintain at least 20 seconds after first receipt.'
(P/('hold'+str(idx))).touch(exist_ok=False,mode=0o600)
start=now().isoformat()
cp=subprocess.run(['curl','--silent','--show-error','--max-time','25','--max-filesize','300000','--output',str(d),'--write-out','%{http_code}',new],capture_output=True,text=True)
time=now().isoformat();data=d.read_bytes()if d.exists()else b''
meta=dict(name=d.name,status=int(cp.stdout or '0'),returnCode=cp.returncode,requestAt=start,receivedAt=time,sha256=sha(data),url=new,size=len(data),validBatch=False)
m.write_text(json.dumps(meta,ensure_ascii=False,indent=2))
if cp.returncode or cp.stdout!='200':raise RuntimeError('Transport or upstream error, stop.')
rr=json.loads(data.decode('gb18030'))
assert sorted(i['code']for i in rr)==['cn_'+s for s in stocks]and all(i['status']==0 for i in rr)
assert all(isinstance(i['hq'],list) and len(i['hq'])==5 and all('2026-12-21'<=r[0]<='2026-12-25' for r in i['hq'])for i in rr)
meta['validBatch']=True;m.write_text(json.dumps(meta,ensure_ascii=False,indent=2))
print(idx,meta['status'],time,len(data),[(i['code'],len(i['hq']))for i in rr])
