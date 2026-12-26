"""Optional private, low-frequency supplemental EOD range to check ex-date discontinuities. Stop on any non-200."""
from pathlib import Path
from hashlib import sha256
from datetime import datetime,timezone
import json,os,sys,time,subprocess
if not __debug__:raise RuntimeError('Enable assertions')
C=Path(sys.argv[1]);D=Path(os.environ['FAYO_PRIVATE'])
W=(C/'docs/validation/fayo-wb122-real-market-input-20261225.json').read_bytes()
assert sha256(W).hexdigest()=='0f46bfe8afa7c0b72eb5c8e6a05e205039d5fbe149c3a897b36566f8bb40ebe6'
for item in json.loads(W)['stocks']:
 code=item['symbol']
 url='https://q.stock.sohu.com/hisHq?code=cn_'+code+'&start=20260320&end=20260601&stat=1&order=D&period=d&rt=json'
 f=D/('early'+code+'.json');m=f.with_suffix('.meta')
 if m.is_file():
  d=json.loads(m.read_bytes())
  assert d['url']==url and d['http']=='200' and sha256(f.read_bytes()).hexdigest()==d['sha256']
  continue
 assert not f.exists()
 started=datetime.now(timezone.utc).isoformat()
 r=subprocess.run(['curl','--silent','--show-error','--max-time','20','--output',str(f),'--write-out','%{http_code}',url],capture_output=True,text=True,check=True)
 received=datetime.now(timezone.utc).isoformat()
 m.write_text(json.dumps(dict(source='sohu',url=url,http=r.stdout,start=started,knownAt=received,bytes=f.stat().st_size,sha256=sha256(f.read_bytes()).hexdigest())))
 print('early',code,r.stdout,f.stat().st_size,flush=True)
 if r.stdout!='200':raise SystemExit('Stop on HTTP error.')
 time.sleep(1.1)
