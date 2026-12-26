"""Run from V6_BO. Real local chart API on temporary bars, then single-field response faults."""
from pathlib import Path
import json,sys,subprocess,time,datetime,copy
from urllib.parse import urlsplit,parse_qs
sys.path.insert(0,str(Path.cwd()/'scripts'))
from verify_brief58 import main,local_pair,expect
def verify(browser,base,password,root):
 d=datetime.date(2026,12,25);bars=[]
 while len(bars)<65:
  if d.weekday()<5 and not (datetime.date(2026,10,1)<=d<=datetime.date(2026,10,7)) and d!=datetime.date(2026,9,25):
   bars.insert(0,dict(date=str(d),open=10,low=9.9,high=10.1,close=10,volume=100000,amount=1000000,turnover=1,pct=0))
  d-=datetime.timedelta(days=1)
 (root/'.kline_cache'/'003025.json').write_text(json.dumps(dict(code='003025',rows=bars,adjust='qfq',frequency='day',receivedAt=int(time.time()*1000)-50,src='fixture',synthetic=True)))
 editor,viewer,key,visitor,origin,headers=local_pair(browser,base,password)
 (root/'wash-events').write_text('')
 path='/api/kline'
 r=editor.request.get(base+path+'?code=003025&n=600',headers=dict(origin,Authorization='Bearer '+key))
 packet=r.json()
 assert r.status==200 and packet.get('ok') is False and 'K线身份、日期或复权口径不符' in packet['error']
 refusal=packet
 # Keep the service refusal. Exercise only the display adapter via a controlled browser response.
 packet=dict(ok=True,code='003025',rows=bars,dataQuality=dict(priceBasis='qfq',securityIdentity='matched',source='isolated-fixture',receivedAt=int(time.time()*1000)-50,tradeDate=bars[-1]['date']))
 out={'browser':browser.version,'input':'real GET /api/kline refused synthetic bars. All browser responses below are injected display fixtures.', 'serverRefusal':refusal, 'endpoint':path,'quality':packet['dataQuality'],'last':packet['rows'][-1],'cases':[]}
 p=browser.new_page(service_workers='block',viewport={'width':390,'height':844},has_touch=True,is_mobile=True)
 p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','edit')")
 payload=packet
 def guard(route):
  u=urlsplit(route.request.url)
  if not route.request.url.startswith(base+'/') or route.request.method!='GET':return route.abort()
  if u.path==path and payload is not None:
   assert parse_qs(u.query)['code']==['003025']
   return route.fulfill(json=payload)
  return route.fallback()
 p.route('**/*',guard)
 p.goto(base+'/m',wait_until='domcontentloaded')
 expect(p.locator('#bootStatus')).to_have_count(0,timeout=35000)
 def read(case,period='week'):
  result=p.evaluate("""async period=>{const x=await TianShuAPI.kline('003025',period,null,null);
     return {status:x.status,error:x.error?.message,count:x.data?.candles.length,last:x.data?.candles.at(-1)}}""",period)
  out['cases'].append(dict(name=case,**result))
 for period in ['day','week','month','year']:read(period,period)
 for case in ['wrong-code','duplicate','impossible','reverse','future','mixed-basis','future-clock','identity']:
  payload=copy.deepcopy(packet); rows=payload['rows'];q=payload['dataQuality']
  if case=='wrong-code': rows[-2]['code']='600000'
  elif case=='duplicate':rows.append(dict(rows[-1],high=99))
  elif case=='impossible':rows[-1]['high']=8
  elif case=='reverse':rows[-2:]=rows[-2:][::-1]
  elif case=='future':rows[-1]['date']='2099-01-02'
  elif case=='mixed-basis':rows[-2]['priceBasis']='hfq'
  elif case=='future-clock':q['receivedAt']=int(time.time()*1000)+86400000
  elif case=='identity':q['securityIdentity']='conflict'
  read(case)
 print([(x['name'],x['status']) for x in out['cases']])
 assert all(x['status']=='ok' and x['count']>0 for x in out['cases'][:4])
 assert all(x['status']=='error' and not x.get('count') for x in out['cases'][4:])
 return out
orig=subprocess.Popen
def launch(*args,**kw):
 if args and args[0]==['node','server.js']:
  block=kw['cwd']/'no-external.cjs'
  block.write_text("const net=require('node:net');net.Socket.prototype.connect=function(){throw Error('Isolated chart test')}")
  kw['env']['NODE_OPTIONS']='--require='+str(block)
 return orig(*args,**kw)
subprocess.Popen=launch
main(verify)
