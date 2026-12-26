"""Run from private working directory with PYTHONPATH pointing to ../market audit tools."""
from fetch import fetch
from pathlib import Path
import json,sys,time
for start,end in [('2026-08-24','2026-08-28'),('2026-08-31','2026-09-04'),('2026-09-07','2026-09-11'),('2026-09-14','2026-09-18')]:
 url=f'https://www.szse.cn/api/report/ShowReport?SHOWTYPE=xlsx&CATALOGID=1815_stock_snapshot&TABKEY=tab1&txtBeginDate={start}&txtEndDate={end}'
 data=fetch(f'quotes{start}{end}.xlsx',url,'https://www.szse.cn/market/trend/index.html')
 if not data:break
 time.sleep(3)
for s in json.load(open(sys.argv[1]))['selection']:
 if s=='000009':continue
 result=fetch(s+'.raw',f'https://q.stock.sohu.com/hisHq?code=cn_{s}&start=20260401&end=20261225&stat=1&order=D&period=d&rt=json')
 if not result:break
 time.sleep(4)
