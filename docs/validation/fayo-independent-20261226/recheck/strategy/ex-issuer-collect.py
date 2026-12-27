"""Optional manual retrieval of seven public filings on already identified ex dates.
Keep supplier files in the local private directory, never in a repository. Stop on transport refusal.
"""
import sys,os,json,hashlib,re,time,subprocess
from pathlib import Path
from datetime import datetime,date,timedelta,timezone
from urllib.parse import urlencode
if not __debug__:raise RuntimeError('Enable assertions')
O=Path(__file__).parent;D=Path(os.environ['FAYO_PRIVATE'])/'ex-issuer';D.mkdir(mode=0o700,exist_ok=True)
H='https://www.cninfo.com.cn/';Q=H+'new/hisAnnouncement/query'
def utc():return datetime.now(timezone.utc).isoformat()
def pull(name,url,query=None):
 f=D/name;m=Path(str(f)+'.meta')
 if m.exists():
  h=json.loads(m.read_bytes());assert h['url']==url and h['form']==query
  assert h['status']==200 and h['sha256']==hashlib.sha256(f.read_bytes()).hexdigest();return f.read_bytes()
 assert not f.exists()
 args=['curl','--silent','--show-error','--referer',H,'--max-time','24','--max-filesize','3500000','--write-out','%{http_code}','--output',str(f)]
 if query:args+=['--data',urlencode(query)]
 st=utc();r=subprocess.run([*args,url],capture_output=True,text=True);known=utc()
 b=f.read_bytes()if f.exists()else b''
 info=dict(url=url,form=query,started=st,knownAt=known,bytes=len(b),sha256=hashlib.sha256(b).hexdigest(),status=int(r.stdout or 0))
 m.write_text(json.dumps(info,ensure_ascii=False));print(name,r.stdout,len(b),known,flush=True)
 if r.returncode or r.stdout!='200':raise SystemExit('Stop on refusal.')
 time.sleep(9)
 return b
cases=[(e['symbol'],e['day'])for e in json.loads((O/'action-source.json').read_bytes())['events']if e['symbol'].startswith('6')and e['symbol']!='600519'and not e['beforeReporting']]
assert len(cases)==7
if len(sys.argv)>1:cases=[x for x in cases if x[0] in sys.argv[1:]]
for stock,ex in cases:
 since=(date.fromisoformat(ex)-timedelta(days=14)).isoformat()
 args=dict(pageNum=1,pageSize=30,tabName='fulltext',column='sse',searchkey=stock,seDate=since+'~'+ex,sortName='time',sortType='desc',isHLtitle='false')
 z=json.loads(pull(stock+'.json',Q,args))
 def exact(z):return [x for x in z.get('announcements',[])if x.get('secCode')==stock]
 def notices(rows):return [x for x in rows if re.search('权益分派实施公告|A股分红派息实施公告',x.get('announcementTitle','')) and '更正' not in x['announcementTitle']]
 relevant=exact(z);candidates=notices(relevant)
 if not candidates and relevant:
  orgs={x['orgId']for x in relevant};assert len(orgs)==1
  del args['searchkey'];args['stock']=stock+','+orgs.pop()
  z=json.loads(pull(stock+'.company.json',Q,args))
  candidates=notices(exact(z))
 print('matches',stock,[(x['announcementId'],x['announcementTitle'])for x in candidates],flush=True)
 if len(candidates)!=1:continue
 x=candidates[0];doc=x['adjunctUrl']
 assert re.fullmatch(r'finalpage/2026-\d\d-\d\d/\d+\.pdf',doc,re.I)and since<=doc.split('/')[1]<=ex
 assert str(x['announcementId']) in doc
 pdf=pull(stock+'.pdf','https://static.cninfo.com.cn/'+doc);assert pdf.startswith(b'%PDF')
