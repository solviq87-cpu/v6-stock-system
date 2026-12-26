"""Optional low-frequency event verification on the two public exchange notice pages.
Use a fresh private directory after collecting the 24 Tencent receipts. Never claim historical receipt.
"""
from pathlib import Path
from datetime import date,timedelta,datetime,timezone
from urllib.parse import urlencode
import os,hashlib,sys,time,json,subprocess,re
if not __debug__:raise RuntimeError('Enable assertions')
D=Path(os.environ['FAYO_PRIVATE']);C=Path(sys.argv[1]);W=(C/'docs/validation/fayo-wb122-real-market-input-20261225.json').read_bytes()
assert hashlib.sha256(W).hexdigest()=='0f46bfe8afa7c0b72eb5c8e6a05e205039d5fbe149c3a897b36566f8bb40ebe6'
codes=[q['symbol'] for q in json.loads(W)['stocks']]
ts=lambda:datetime.now(timezone.utc).isoformat()
def fetch(name,url,ref,post=None):
 f=D/name;m=D/(name+'.meta')
 if m.exists():
  r=json.loads(m.read_bytes());assert r['url']==url and r['post']==post
  if r['http']!='200':return
  assert hashlib.sha256(f.read_bytes()).hexdigest()==r['sha256']
  return f.read_bytes()
 assert not f.exists()
 cmd=['curl','--silent','--show-error','--max-time','32','--max-filesize','8000000','--output',str(f),'--write-out','%{http_code}','--referer',ref]
 if post:cmd+=['--header','Content-Type: application/json','--data',json.dumps(post)]
 start=ts();r=subprocess.run(cmd+[url],capture_output=True,text=True)
 t=ts();b=f.read_bytes() if f.exists() else b''
 m.write_text(json.dumps(dict(url=url,referer=ref,post=post,start=start,knownAt=t,http=r.stdout,bytes=len(b),sha256=hashlib.sha256(b).hexdigest())))
 print(name,r.stdout,len(b),flush=True)
 if r.stdout in ('403','429'):raise SystemExit('Stop on denial')
 time.sleep(1.3)
 if r.stdout=='200':return b
mode=sys.argv[2] if len(sys.argv)>=3 else 'normal'
assert mode in ['normal','earlier','retry']
for c in codes:
 zone='sh' if c.startswith('6') else 'sz'
 order=json.loads((D/('tencent'+c+'.json')).read_bytes())['data'][zone+c]['day']
 for row in order:
  if len(row)<7 or row[0]<'2026-04-21' or (row[0]<'2026-07-20') != (mode=='earlier'):continue
  stem='notice-'+c
  if mode=='earlier':stem='prior-'+c
  if mode=='retry':
   prior=json.loads((D/(stem+'.json.meta')).read_bytes())
   if prior['http'] not in ('000','502'):continue
   stem='retry-'+c
  ex=row[0];assert row[6]['cqr']==ex
  start=(date.fromisoformat(ex)-timedelta(days=14 if mode!='retry' else 11)).isoformat()
  if zone=='sh':
   ref='https://www.sse.com.cn/disclosure/listedinfo/announcement/'
   url='https://query.sse.com.cn/security/stock/queryCompanyBulletin.do?'+urlencode({'isPagination':'true','pageHelp.pageSize':15,'pageHelp.pageNo':1,'pageHelp.beginPage':1,'pageHelp.cacheSize':1,'pageHelp.endPage':1,'securityType':'0101,120100,020100,020200,120200','reportType2':'','reportType':'','beginDate':start,'endDate':ex,'productId':c,'keyWord':'','tradeType':'','stockType':'','_sseflag_':1})
   b=fetch(stem+'.json',url,ref)
   if not b:continue
   a=json.loads(b);assert a['productId']==c and a['beginDate']==start and a['endDate']==ex
   notices=[(r['TITLE'],'https://www.sse.com.cn'+r['URL'],r['SSEDATE']) for r in a['pageHelp']['data'] if r['SECURITY_CODE']==c]
  else:
   ref='https://www.szse.cn/disclosure/listed/notice/index.html'
   url='https://www.szse.cn/api/disc/announcement/annList'
   b=fetch(stem+'.json',url,ref,dict(pageSize=50,pageNum=1,stock=[c],channelCode=['listedNotice_disc'],plateCode=['11','16'],seDate=[start,ex]))
   if not b:continue
   a=json.loads(b)
   notices=[(r['title'],'https://disc.static.szse.cn/download'+r['attachPath'],r['publishTime'][:10])for r in a['data'] if c in r['secCode']]
  chosen=[(title,href,d)for title,href,d in notices if re.search('权益分派实施|分红A股实施|分红派息实施|现金红利.*实施|派息实施|现金分红实施|利润分配实施',title) and '实施后' not in title]
  print(c,ex,chosen,flush=True)
  if len(chosen)!=1:continue
  title,link,day=chosen[0]
  assert start<=day<=ex and re.fullmatch(r'https://(?:www\.sse\.com\.cn/disclosure/listedinfo/announcement/c/new|disc\.static\.szse\.cn/download/disc)/[\w/.-]+\.[Pp][Dd][Ff]',link)
  if zone=='sh':continue # The static filing server did not return the PDF. Only use original matching directory metadata.
  f=fetch(stem+'.pdf',link,ref)
  if not f:continue
  assert f.startswith(b'%PDF')
