"""Official PDF cross-check. Local examination only. From the study directory with market/fetch.py on PYTHONPATH."""
import json,time,hashlib,re,subprocess,os
from pathlib import Path
from fetch import fetch,sha
def get(name):
 f=Path('raw')/name
 m=json.loads(f.with_name(f.name+'.meta').read_bytes())
 assert m['status']==200 and m['sha256']==sha(f.read_bytes())
 return f,m
def test(files,ids,label):
 pool={}
 for f in files:
  path,m=get(f+'.json');q=json.loads(path.read_bytes())
  assert m['url']=='https://www.szse.cn/api/disc/announcement/annList'
  assert len(q['data'])==q['announceCount']<=50
  for r in q['data']:
   assert set(r['secCode']) & set(m['post']['stock'])
   pool[r['annId']]=(r,m)
 result=[]
 for i,id in enumerate(ids):
  r,cm=pool[id];d=r['publishTime'][:10]
  assert re.fullmatch(r'[0-9-]{10} \d\d:\d\d:\d\d',r['publishTime'])
  assert re.fullmatch(r'/disc/disk\d+/finalpage/'+d+r'/[a-fA-F\d\-]+\.PDF',r['attachPath'])
  src='https://disc.static.szse.cn/download'+r['attachPath'];alt=f'https://static.cninfo.com.cn/finalpage/{d}/{id}.PDF'
  fn='ref'+str(id)+'.pdf';cn='cn'+str(id)+'.pdf'
  if i and not Path('raw',fn).exists():time.sleep(7)
  a=fetch(fn,src,'https://www.szse.cn/disclosure/listed/notice/index.html')
  assert a and a.startswith(b'%PDF')
  b=fetch(cn,alt,'https://www.cninfo.com.cn/')
  assert b==a
  p,sm=get(fn);_,nm=get(cn)
  text=subprocess.check_output(['pdftotext','-layout',str(p),'-'],timeout=25)
  folder=Path('tmp/pdfs');folder.mkdir(parents=True,exist_ok=True)
  (folder/(str(id)+'.txt')).write_bytes(text)
  result.append(dict(id=id,codes=r['secCode'],publishedDateOnly=d,venuePublishClock=(r['publishTime'] if r['publishTime'][11:]!='00:00:00' else None),title=r['title'],url=src,copy=alt,bytes=len(a),
     catalogHash=cm['sha256'],sha256=sha(a),textHash=sha(text),catalogReadAt=cm['knownAt'],exchangeReadAt=sm['knownAt'],mirrorReadAt=nm['knownAt'],firstPublicMinute=None))
 Path('out',label+'.json').write_text(json.dumps(result,indent=1,ensure_ascii=False)+'\n')
if __name__=='__main__':test(['refdec','refoct'],[1225722687,1225722688,1225707054,1225596845,1225606149],'ann-read')
