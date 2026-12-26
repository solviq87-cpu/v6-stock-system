"""Read only public Shenzhen exchange publications with evidence and cache."""
from datetime import datetime,timezone
from hashlib import sha256
from pathlib import Path
import sys,time,json
from urllib.parse import urlsplit
from urllib.request import Request,urlopen
from urllib.error import HTTPError,URLError
def stamp():return datetime.now(timezone.utc).isoformat(timespec='milliseconds')
def get(folder,name,url,ref=None):
 assert urlsplit(url).scheme=='https' and urlsplit(url).hostname in ('www.szse.cn','q.stock.sohu.com','push2ex.eastmoney.com','quotes.sina.cn','web.ifzq.gtimg.cn')
 d=Path(folder);d.mkdir(exist_ok=True)
 path=d/name;meta=d/(name+'.json')
 if meta.exists():
  receipt=json.loads(meta.read_text())
  assert receipt['url']==url
  if 'sha256' in receipt:assert receipt['sha256']==sha256(path.read_bytes()).hexdigest()
  return receipt
 record=dict(name=name,url=url,referer=ref,requestAt=stamp())
 headers={'User-Agent':'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/121.0.0.0 Safari/537.36'}
 if ref:headers.update(Referer=ref)
 try:
  try:r=urlopen(Request(url,headers=headers),timeout=20)
  except HTTPError as e:r=e
  data=r.read(16*1024*1024)
  record.update(status=r.status,size=len(data),sha256=sha256(data).hexdigest(),date=r.headers.get('Date'),contentType=r.headers.get('Content-Type'))
  path.write_bytes(data)
 except (URLError,TimeoutError) as e:record.update(error=str(e)[:120])
 record.update(receivedAt=stamp())
 meta.write_text(json.dumps(record,ensure_ascii=False,indent=2)+'\n')
 return record
if __name__=='__main__':print(get(*sys.argv[1:]))
