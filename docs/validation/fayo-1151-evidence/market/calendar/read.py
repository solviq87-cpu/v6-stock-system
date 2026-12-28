"""One original SDK calendar request for private research. No quotes or order/notification interfaces."""
from pathlib import Path
from datetime import datetime
from zoneinfo import ZoneInfo
import json,sys,hashlib,contextlib,io,os,time,fcntl,socket
here=Path(__file__).resolve().parent
root=Path('V6_BO')
catalog=root/'config/data-source-catalog.json'
def now():return datetime.now(ZoneInfo('Asia/Shanghai')).isoformat(timespec='milliseconds')
def sha(b):return hashlib.sha256(b).hexdigest()
os.umask(0o077)
c=next(s for s in json.loads(catalog.read_text())['sources'] if s['id']=='baostock')
assert c['access']=='enabled-private-research'
lock=(here/'calendar.lock').open('a')
fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
assert not (here/'check.json').exists()
target=here/'private/calendar.json'
assert not target.exists()
v={'source':'baostock','use':c['access'],'clock':now(),'localCatalogHash':sha(catalog.read_bytes()),'symbols':0,'calendarRequests':0,'fullScans':0,'wireAttempts':0,'connected':False,'login':False,'quoteCertified':False}
def observe(event,args):
 if event=='socket.connect' and isinstance(args[1],tuple):
  v['wireAttempts']+=1
  assert args[1][1]==10030
  v['connectedAt']=now()
sys.addaudithook(observe)
def main():
 sys.path.insert(0,str(root/'scripts'))
 import baostock as bs
 from baostock_transport import install_baostock_transport
 v['transport']=dict(install_baostock_transport())
 v['version']=getattr(bs,'__version__','0.9.4')
 v['phase']='anonymous-sdk'
 lg=bs.login()
 v['responseAt']=now()
 v['login']=lg.error_code=='0'
 v['loginCode']=str(lg.error_code) if str(lg.error_code).isdigit() else 'unavailable'
 if not v['login']:return
 v['connected']=True
 try:
  v['phase']='trade-dates';v['calendarRequests']+=1
  result=bs.query_trade_dates(start_date='2026-12-28',end_date='2026-12-29')
  rows=[]
  while result.error_code=='0' and result.next():
   rows.append(result.get_row_data())
   if len(rows)>2:raise ValueError('too many calendar days')
  assert result.error_code=='0' and len(rows)>0
  raw=json.dumps(rows,ensure_ascii=False).encode()
  with target.open('xb') as f:f.write(raw)
  v['rawHash']=sha(raw);v['rows']=len(rows);v['phase']='received'
 finally:bs.logout()
try:
 with contextlib.redirect_stdout(io.StringIO()),contextlib.redirect_stderr(io.StringIO()):main()
except Exception as e:
 v['error']=type(e).__name__;v['errno']=getattr(e,'errno',None)
v['finishedAt']=now()
(here/'check.json').write_text(json.dumps(v,indent=2,ensure_ascii=False)+'\n')
print(v)
