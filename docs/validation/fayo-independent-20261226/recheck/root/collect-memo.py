"""Read SZSE ex-date notices once per day. Reuse original business receipts on 12/22–25. Stop on source error."""
import sys,json,time,datetime
from pathlib import Path
from szse import get
src,root=map(Path,sys.argv[1:3])
days=json.loads((root/'local/input.json').read_bytes())['days'][20:]
if len(sys.argv)>3:
 sessions=json.loads((Path(sys.argv[3])/'V6_BO/config/research-calendar-2026.json').read_bytes())['sessions']
 days=[x['date'] for x in sessions if x['open'] and '2026-08-24'<=x['date']<='2026-12-25']
 assert len(days)==84
base='https://www.szse.cn/api/report/ShowReport'
p=root/'raw/memo'
p.mkdir(parents=True,exist_ok=True)
for day in days:
 for ext,tail in [('txt','/data?SHOWTYPE=JSON'),('xlsx','?SHOWTYPE=xlsx')]:
  name='ex'+day+'.'+ext
  url=base+tail+'&CATALOGID=1799_xxpl_after&TABKEY=tab1&txtFsrq='+day+'&sjzlparent=7'
  if day>='2026-12-22':
   a=src/('ex'+day[-2:]+'.'+ext)
   for suff in ('','.json'):
    f=p/(name+suff)
    if not f.exists():f.symlink_to(Path(str(a)+suff).resolve())
  cached=(p/(name+'.json')).exists()
  if not cached:time.sleep(8)
  res=get(p,name,url,'https://www.szse.cn/disclosure/memo/')
  print(day,ext,res.get('status'),res.get('size'),flush=True)
  if res.get('status')!=200:sys.exit(1)
  if ext=='txt':
   meta=json.loads((p/name).read_bytes())[0]['metadata']
   assert meta['subname']==day and meta['name']=='交易特别提示'
   if not meta['recordcount']:break
