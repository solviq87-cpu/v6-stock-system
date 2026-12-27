"""Optional one-time public source retrieval for personal research by a lawful local user. No schedule or redistribution."""
from pathlib import Path
import os,sys,json,subprocess,hashlib,time,re
from urllib.parse import urlencode
from datetime import datetime,timezone
if not __debug__:raise RuntimeError('Enable assertions')
D=Path(os.environ['FAYO_PRIVATE'])/'fields';D.mkdir(exist_ok=True,mode=0o700)
def now():return datetime.now(timezone.utc).isoformat()
def get(name,url,ref,data=None):
 f=D/name;m=f.with_suffix(f.suffix+'.meta')
 if m.exists():
  z=json.loads(m.read_bytes());assert z['http']=='200' and z['sha256']==hashlib.sha256(f.read_bytes()).hexdigest()
  return f.read_bytes()
 assert not f.exists()
 args=['curl','--silent','--show-error','--max-time','25','--max-filesize','4000000','--output',str(f),'--write-out','%{http_code}','--referer',ref]
 if data:args+=['--data',urlencode(data)]
 start=now();r=subprocess.run(args+[url],text=True,capture_output=True);end=now()
 raw=f.read_bytes() if f.exists()else b''
 record=dict(url=url,ref=ref,form=data,start=start,knownAt=end,http=r.stdout,bytes=len(raw),sha256=hashlib.sha256(raw).hexdigest())
 m.write_text(json.dumps(record,ensure_ascii=False));print(name,r.stdout,len(raw),end,flush=True)
 if r.returncode or r.stdout!='200':raise SystemExit('Stop on transport or HTTP error.')
 return raw
mode=sys.argv[1]
codes=['000837','000586','002045']
if mode=='flow':
 for n,c in enumerate(codes):
  if n:time.sleep(15)
  url='https://vip.stock.finance.sina.com.cn/quotes_service/api/json_v2.php/MoneyFlow.ssl_qsfx_zjlrqs?daima=sz'+c+'&page=1&num=60&sort=opendate&asc=0'
  raw=get('flow'+c+'.json',url,'https://finance.sina.com.cn/')
  if not raw.lstrip().startswith(b'['):raise SystemExit('No public flow data returned.')
  rows=json.loads(raw)
  if not rows or 'r0_net' not in rows[0] or any(r.get('daima')not in [None,'sz'+c]for r in rows):raise SystemExit('No clear identity.')
elif mode in ["q3","ex"]:
 c='000837'
 payload=dict(pageNum=1,pageSize=30,tabName='fulltext',column='szse',searchkey=c,seDate='2026-10-01~2026-12-25',sortName='time',sortType='desc',isHLtitle='false')
 raw=get(c+'-directory.json','https://www.cninfo.com.cn/new/hisAnnouncement/query','https://www.cninfo.com.cn/',payload)
 if not raw.lstrip().startswith(b'{'):raise SystemExit('No public directory returned.')
 matches=[v for v in json.loads(raw).get('announcements',[]) if v.get('secCode')==c and re.search('2026年第?三季度报告$',v.get('announcementTitle',''))]
 if len(matches)!=1:raise SystemExit('Unique issuer notice unavailable.')
 doc=matches[0].get('adjunctUrl','')
 assert re.fullmatch(r'finalpage/2026-10-[0-9]{2}/\d+\.pdf',doc,re.I)
 time.sleep(5)
 pdf=get(c+'-q3.pdf','https://static.cninfo.com.cn/'+doc,'https://www.cninfo.com.cn/')
 assert pdf.startswith(b'%PDF')
 matches=[v for v in json.loads(raw).get("announcements",[]) if v.get("secCode")==c and v["announcementTitle"]=="2026年前三季度分红派息实施公告"]
 assert len(matches)==1 and re.fullmatch(r"finalpage/2026-12-[0-9]{2}/\d+\.pdf",matches[0]["adjunctUrl"],re.I)
 time.sleep(6)
 assert get(c+("-ex.pdf"if mode=="q3"else "-ex-again.pdf"),"https://static.cninfo.com.cn/"+matches[0]["adjunctUrl"],"https://www.cninfo.com.cn/").startswith(b"%PDF")
elif mode=='prior':
 c='000837'
 payload=dict(pageNum=1,pageSize=30,tabName='fulltext',column='szse',stock='000837,gssz0000837',seDate='2025-10-01~2025-11-05',sortName='time',sortType='desc',isHLtitle='false')
 raw=get(c+'-prior-directory.json','https://www.cninfo.com.cn/new/hisAnnouncement/query','https://www.cninfo.com.cn/',payload)
 matches=[v for v in json.loads(raw).get('announcements',[]) if v.get('secCode')==c and re.search('2025年第?三季度报告$',v.get('announcementTitle',''))]
 if len(matches)!=1:raise SystemExit('Unique issuer notice unavailable.')
 doc=matches[0].get('adjunctUrl','')
 assert re.fullmatch(r'finalpage/2025-10-[0-9]{2}/[0-9]+[.]pdf',doc,re.I)
 time.sleep(5)
 pdf=get(c+'-q3prior.pdf','https://static.cninfo.com.cn/'+doc,'https://www.cninfo.com.cn/')
 assert pdf.startswith(b'%PDF')
elif mode=='muse':
 for n,c in enumerate(codes):
  if n:time.sleep(15)
  u='https://money.finance.sina.com.cn/quotes_service/api/json_v2.php/MoneyFlow.ssl_qsfx_zjlrqs?page=1&num=2&sort=opendate&asc=0&daima=sz'+c
  b=get('muse'+c+'.json',u,'https://finance.sina.com.cn/')
  if not b.lstrip().startswith(b'[')or len(json.loads(b))!=2:raise SystemExit('No two-day flow comparison available.')
elif mode=='snapshot':
 for n,c in enumerate(codes):
  if n:time.sleep(15)
  url='https://vip.stock.finance.sina.com.cn/quotes_service/api/json_v2.php/MoneyFlow.ssi_ssfx_flzjtj?daima=sz'+c
  b=get('snap'+c+'.json',url,'https://finance.sina.com.cn/')
  if not b.lstrip().startswith(b'{')or 'r0_in'not in json.loads(b):raise SystemExit('No aggregate available.')
elif mode=='distribution':
 c=sys.argv[2] if len(sys.argv)>2 else '000586';assert c in codes
 url='https://vip.stock.finance.sina.com.cn/quotes_service/api/json_v2.php/MoneyFlow.ssl_qsfx_lscjfb?daima=sz'+c+'&page=1&num=60&sort=opendate&asc=0'
 b=get('detail'+c+'.json',url,'https://finance.sina.com.cn/')
 if not b.lstrip().startswith(b'['):raise SystemExit('No historical breakdown returned.')
elif mode=='info':
 b=get('info000586.html','https://finance.sina.com.cn/realstock/company/sz000586/nc.shtml','https://finance.sina.com.cn/')
 if len(b)>1200000:raise SystemExit('Oversize')
elif mode=='definition':
 b=get('definition.html','https://vip.stock.finance.sina.com.cn/moneyflow/','https://finance.sina.com.cn/')
 if not b:raise SystemExit('No public page')
elif mode=='legend':
 u='//n.sinaimg.cn/finance/cnstock/pc/zjlx.z.js?ver=1.1'
 assert u.encode()in(D/'definition.html').read_bytes()
 get('legend.raw','https:'+u,'https://vip.stock.finance.sina.com.cn/moneyflow/')
elif mode=='rank':
 assert b'MoneyFlow.ssl_bkzj_ssggzj'in(D/'legend.raw').read_bytes()
 u='https://vip.stock.finance.sina.com.cn/quotes_service/api/json_v2.php/MoneyFlow.ssl_bkzj_ssggzj?page=1&num=20&sort=r0_net&asc=0&bankuai=&shichang='
 get('rank.json',u,'https://vip.stock.finance.sina.com.cn/moneyflow/')
elif mode in ('intraday','full'):
 c=sys.argv[2];assert c in codes
 assert b'MoneyFlow.ssx_ggzj_fszs'in(D/'legend.raw').read_bytes()
 u='https://vip.stock.finance.sina.com.cn/quotes_service/api/json_v2.php/MoneyFlow.ssx_ggzj_fszs?page=1&num=20&daima=sz'+c+'&sort=time'
 if mode=='full':u=u.replace('num=20','num=240')
 get(('full' if mode=='full'else 'session')+c+'.json',u,'https://vip.stock.finance.sina.com.cn/moneyflow/')
else:raise ValueError(mode)
