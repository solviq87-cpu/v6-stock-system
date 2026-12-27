"""30.d retrospective SZSE venue panel. Reuse each previous response including failures."""
from pathlib import Path
from fetch import fetch
import csv,json,sys,time,hashlib
folder=Path(__file__).resolve().parent
dates=[r['day'] for r in csv.DictReader((folder/'recovery.csv').open()) if r['period']=='original']
assert len(set(dates))==len(dates)==12
assert dates[0]=='2026-11-20' and dates[-1]=='2026-12-07'
base='https://www.szse.cn/api/report/ShowReport?SHOWTYPE=xlsx&CATALOGID=1804_gptj_merge_after&TABKEY=tab1&txtQueryDate='
referer='https://www.szse.cn/market/stock/deal/index.html'
last=None
fresh=0
for d in dates:
 name='study-'+d+'.xlsx'
 url=base+d+'&zqlbdm=GP'
 meta=Path('raw')/(name+'.meta')
 if not meta.exists():
  if sys.argv[1:]!=['--collect']:raise SystemExit('No original '+name)
  if last is not None:time.sleep(max(0,15-(time.monotonic()-last)))
  last=time.monotonic();fresh+=1
 b=fetch(name,url,referer)
 if not b or not b.startswith(b'PK'):
  print('Stop at first unavailable public source. No retries.');break
assert fresh<=12
