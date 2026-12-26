"""Retrieve only the original five missing weeks for WB122. No raw workbook distribution."""
from pathlib import Path
from datetime import date,timedelta
import sys,time
from szse import get
web=Path(sys.argv[1])
for week in [1,3,0,2,4]:
 day=date(2026,7,20)+timedelta(days=7*week)
 last=day+timedelta(days=4)
 name=f'quotes{day}{last}.xlsx'
 src=f'https://www.szse.cn/api/report/ShowReport?SHOWTYPE=xlsx&CATALOGID=1815_stock_snapshot&TABKEY=tab1&txtBeginDate={day}&txtEndDate={last}'
 cached=(web/name).exists()
 receipt=get(web,name,src,'https://www.szse.cn/market/trend/index.html')
 print(name,receipt.get('status'),receipt.get('size'),flush=True)
 if receipt.get('status')!=200:break
 if not cached:time.sleep(4)
