from szse import get
import sys,time
from pathlib import Path
p=Path(sys.argv[1]);p.mkdir(exist_ok=True)
ref='https://www.szse.cn/disclosure/memo/'
base='https://www.szse.cn/api/report/ShowReport'
for day in ['23','22','24','25']:
 for suffix,verb in [('txt','/data?SHOWTYPE=JSON'),('xlsx','?SHOWTYPE=xlsx')]:
  file='ex'+day+'.'+suffix
  existed=(p/file).exists()
  r=get(p,file,base+verb+'&CATALOGID=1799_xxpl_after&TABKEY=tab1&txtFsrq=2026-12-'+day+'&sjzlparent=7',ref)
  print(file,r.get('status'),r.get('size'),flush=True)
  if r.get('status')!=200:break
  if not existed:time.sleep(4)
for suffix,verb in [('txt','/data?SHOWTYPE=JSON'),('xlsx','?SHOWTYPE=xlsx')]:
 name='halts.'+suffix
 existed=(p/name).exists()
 r=get(p,name,base+verb+'&CATALOGID=1798&TABKEY=tab1&txtKsrq=2026-12-22&txtZzrq=2026-12-25',ref)
 print(name,r.get('status'),r.get('size'),flush=True)
 if r.get('status')!=200:break
 if not existed:time.sleep(4)
