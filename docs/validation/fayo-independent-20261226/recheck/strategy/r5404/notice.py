"""Optional one-record reproduction from public issuer directory or a PDF linked by that directory."""
from pathlib import Path
from datetime import datetime,timezone
from urllib.parse import urlencode
import json,os,subprocess,sys,hashlib,re
if not __debug__:raise RuntimeError('Assertions required')
D=Path(os.environ['FAYO_PRIVATE'])/'relay';now=lambda:datetime.now(timezone.utc);sha=lambda b:hashlib.sha256(b).hexdigest()
directory=D/'603360-directory.raw'
mode=sys.argv[1]
if mode=='directory':
 f=directory;args=dict(pageNum=1,pageSize=30,tabName='fulltext',column='sse',searchkey='603360',seDate='2026-12-18~2026-12-23',sortName='time',sortType='desc',isHLtitle='false')
 url='https://www.cninfo.com.cn/new/hisAnnouncement/query'
else:
 assert re.fullmatch(r'[0-9]{10}',mode)
 ann=[v for v in json.loads(directory.read_bytes())['announcements'] if v['secCode']=='603360'and v['announcementId']==mode];assert len(ann)==1
 notice=ann[0];doc=notice['adjunctUrl'];assert re.fullmatch('finalpage/2026-12-[0-9]{2}/'+mode+'[.]pdf',doc,re.I)
 assert re.search('停牌|复牌|异常波动|风险提示',notice['announcementTitle'])
 url='https://static.cninfo.com.cn/'+doc;args=None;f=D/('603360-'+mode+'.pdf')
meta=Path(str(f)+'.json')
if meta.exists():
 m=json.loads(meta.read_bytes());assert m['sha256']==sha(f.read_bytes()) and m['url']==url and m['status']==200
 sys.exit(0)
for p in D.glob('603360-*.json'):
 m=json.loads(p.read_bytes());assert m['status']==200 and (now()-datetime.fromisoformat(m['receivedAt'])).total_seconds()>=20
tmp=Path(str(f)+'.hold');tmp.touch(exist_ok=False,mode=0o600);assert not f.exists()
cmd=['curl','--silent','--show-error','--max-time','25','--max-filesize','2000000','--referer','https://www.cninfo.com.cn/','--output',str(f),'--write-out','%{http_code}']
if args:cmd+=['--data',urlencode(args)]
started=now().isoformat();r=subprocess.run(cmd+[url],text=True,capture_output=True);done=now().isoformat()
raw=f.read_bytes() if f.exists()else b'';m=dict(status=int(r.stdout or '0'),requestAt=started,receivedAt=done,sha256=sha(raw),form=args,url=url,size=len(raw));meta.write_text(json.dumps(m,ensure_ascii=False,indent=2))
assert r.returncode==0 and m['status']==200
print(mode,m['status'],len(raw),done)
if args:
 d=json.loads(raw);print(d['totalAnnouncement'],[(v['announcementId'],v['announcementTitle'])for v in d['announcements']if v.get('secCode')=='603360'])
else:assert raw.startswith(b'%PDF-')
