"""Optional new personal receipts. Read public unadjusted EOD and action annotations only.
Use an empty private directory. A provider denial stops further requests. New timestamps are never historical receipt evidence.
"""
from pathlib import Path
from hashlib import sha256
from datetime import datetime,timezone
import json,os,sys,time,subprocess
if not __debug__:raise RuntimeError('Enable assertions')
C=Path(sys.argv[1]);D=Path(os.environ['FAYO_PRIVATE'])
W=(C/'docs/validation/fayo-wb122-real-market-input-20261225.json').read_bytes()
assert sha256(W).hexdigest()=='0f46bfe8afa7c0b72eb5c8e6a05e205039d5fbe149c3a897b36566f8bb40ebe6'
codes=[x['symbol'] for x in json.loads(W)['stocks']]
assert len(set(codes))==24
for provider in ['tencent','sohu']:
 for code in codes:
  pair=('sh' if code.startswith('6') else 'sz')+code
  url='https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param='+pair+',day,,,180,' if provider=='tencent' else 'https://q.stock.sohu.com/hisHq?code=cn_'+code+'&start=20260601&end=20261225&stat=1&order=D&period=d&rt=json'
  f=D/(provider+code+'.json');m=f.with_suffix('.meta')
  if m.is_file():
   d=json.loads(m.read_bytes())
   assert d['url']==url and d['http']=='200' and sha256(f.read_bytes()).hexdigest()==d['sha256']
   continue
  assert not f.exists()
  started=datetime.now(timezone.utc).isoformat()
  r=subprocess.run(['curl','--silent','--show-error','--max-time','20','--output',str(f),'--write-out','%{http_code}',url],capture_output=True,text=True,check=True)
  received=datetime.now(timezone.utc).isoformat()
  m.write_text(json.dumps(dict(source=provider,url=url,http=r.stdout,start=started,knownAt=received,bytes=f.stat().st_size,sha256=sha256(f.read_bytes()).hexdigest())))
  print(provider,code,r.stdout,f.stat().st_size,flush=True)
  if r.stdout!='200':raise SystemExit('Stop on HTTP error.')
  time.sleep(1.1)
