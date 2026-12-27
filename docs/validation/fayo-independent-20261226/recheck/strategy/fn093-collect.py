"""Optional single public issuance query and independent daily series for private FN093 reproduction.
One venue per invocation. Use a new authorized local directory. Never enable a provider or a collector."""
from pathlib import Path
import os,sys,json,subprocess,hashlib,time,re
from urllib.parse import urlencode
from datetime import datetime,timezone
if not __debug__:raise RuntimeError('Enable assertions')
D=Path(os.environ['FAYO_PRIVATE'])/'fn093';D.mkdir(exist_ok=True,mode=0o700)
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
if mode=='announcement':
 payload=dict(pageNum=1,pageSize=20,tabName='fulltext',column='sse',searchkey='600519',seDate='2026-12-11~2026-12-12',sortName='time',sortType='desc',isHLtitle='false')
 raw=get('issuer.json','https://www.cninfo.com.cn/new/hisAnnouncement/query','https://www.cninfo.com.cn/',payload)
 if not raw.lstrip().startswith(b'{'):raise SystemExit('No public directory returned.')
 matches=[v for v in json.loads(raw).get('announcements',[]) if v.get('secCode')=='600519'and '权益分派实施公告' in v.get('announcementTitle','')]
 if len(matches)!=1:raise SystemExit('Unique issuer notice unavailable.')
 doc=matches[0].get('adjunctUrl','')
 assert re.fullmatch(r'finalpage/2026-12-12/\d+\.pdf',doc,re.I)
 time.sleep(3)
 pdf=get('issuer.pdf','https://static.cninfo.com.cn/'+doc,'https://www.cninfo.com.cn/')
 assert pdf.startswith(b'%PDF')
elif mode=='qfq':
 for i,code in enumerate(['sh600519','sz002045']):
  if i:time.sleep(5)
  raw=get(code+'.qfq.json','https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param='+code+',day,,,180,qfq','https://gu.qq.com/')
  assert raw.lstrip().startswith(b'{') and json.loads(raw)['data'][code]
elif mode=='reported':
 get('sz002045.raw.json','https://q.stock.sohu.com/hisHq?code=cn_002045&start=20261120&end=20261218&stat=1&order=D&period=d&rt=json','https://q.stock.sohu.com/')
elif mode=='window':
 for i,pair in enumerate([('002045','szse'),('600519','sse')]):
  if i:time.sleep(6)
  code,venue=pair
  query=dict(pageNum=1,pageSize=20,tabName='fulltext',column=venue,searchkey=code,seDate='2026-11-19~2026-12-18',sortName='time',sortType='desc',isHLtitle='false')
  raw=get(code+'.window.json','https://www.cninfo.com.cn/new/hisAnnouncement/query','https://www.cninfo.com.cn/',query)
  if not raw.lstrip().startswith(b'{'):raise SystemExit('No public directory returned.')
elif mode=='issuer-window':
 for i,pair in enumerate([('002045','szse'),('600519','sse')]):
  if i:time.sleep(6)
  code,venue=pair
  pre=json.loads((D/(code+'.window.json')).read_bytes())
  org=next(x['orgId'] for x in pre['announcements'] if x['secCode']==code)
  query=dict(pageNum=1,pageSize=30,tabName='fulltext',column=venue,stock=code+','+org,seDate='2026-11-19~2026-12-18',sortName='time',sortType='desc',isHLtitle='false')
  raw=get(code+'.issuer.json','https://www.cninfo.com.cn/new/hisAnnouncement/query','https://www.cninfo.com.cn/',query)
  if not raw.lstrip().startswith(b'{'):raise SystemExit('No public directory returned.')
elif mode=='shares':
 get('sz002045.sina.json','https://quotes.sina.cn/cn/api/openapi.php/CN_MarketDataService.getKLineData?symbol=sz002045&scale=240&ma=no&datalen=180','https://quotes.sina.cn/')
else:raise SystemExit('Expected announcement, qfq, reported, window, issuer-window or shares')
