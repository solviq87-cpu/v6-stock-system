"""One previous session for ex dates on the first day. Do not change the fixed 84/60-day sample."""
import json,sys,time
from pathlib import Path
from fetch import fetch
from importlib import import_module
search=import_module('ann-query')
if __name__=='__main__':
 d='2026-08-21'
 u='https://www.szse.cn/api/report/ShowReport?SHOWTYPE=xlsx&CATALOGID=1815_stock_snapshot&TABKEY=tab1&txtBeginDate='+d+'&txtEndDate='+d
 q=fetch('previous.xlsx',u,'https://www.szse.cn/market/trend/index.html')
 assert q.startswith(b'PK')
 search.query('refsep',['300185'],'2026-09-08','2026-09-22')
 if not Path('raw/refaug.json').exists():time.sleep(10)
 search.query('refaug',['300497','300824'],'2026-08-05','2026-08-24')
