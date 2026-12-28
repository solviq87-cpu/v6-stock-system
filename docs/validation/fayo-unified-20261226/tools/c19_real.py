"""Run the existing C19 archive on a disposable local server, and the original single-stock API over simulated daily bars."""
from pathlib import Path
import json,sys,subprocess,hashlib
from urllib.parse import urlsplit,parse_qs
sys.path.insert(0,str(Path.cwd()/'scripts'))
from verify_brief58 import main,local_pair,expect
D=Path.cwd().parent/'docs/validation/fayo-logic-20261226/proof'
def verify(browser,base,password,root):
 import datetime,time
 # Synthetic, zero external data. Simulated history confined to the temp K-line cache.
 d=datetime.date(2026,12,25);bars=[]
 while len(bars)<65:
  if d.weekday()<5 and not (datetime.date(2026,10,1)<=d<=datetime.date(2026,10,7)) and d!=datetime.date(2026,9,25):
   bars.insert(0,dict(date=str(d),open=10,low=9.9,high=10.1,close=10,volume=100000,amount=1000000,turnover=1,pct=0))
  d-=datetime.timedelta(days=1)
 cache=root/'.kline_cache'/'003025.json'
 cache.write_text(json.dumps(dict(code='003025',rows=bars,adjust='qfq',frequency='day',receivedAt=int(time.time()*1000)-50,src='fixture',synthetic=True)))

 editor,viewer,key,visitor,origin,headers=local_pair(browser,base,password)
 (root/'wash-events').write_text('')
 (root/'two.json').write_text(json.dumps(json.loads((D/'public-events.json').read_text())[::-1],ensure_ascii=False))
 subprocess.check_output(['node','scripts/news-evidence.js','import',root/'two.json'],cwd=root)
 path='/api/research/news-evidence'
 def read(q):
  r=editor.request.get(base+path+q,headers=dict(origin,Authorization='Bearer '+key))
  assert r.status==200 and r.headers['cache-control']=='no-store'
  return r.json()
 a=read('?offset=0&limit=1')
 b=read('?offset=1&limit=1&asOf='+str(a['result']['asOf']))
 deny=viewer.request.get(base+path+'?offset=0&limit=50',headers=dict(origin,Authorization='Bearer '+visitor))
 assert deny.json().get('ok') is not True and '思进智能' not in deny.text() and 'rows' not in deny.json().get('result',{})
 result={'engine':browser.version,'scope':'Real local archive and /api/analyze reading synthetic K-lines. Wrong-code response deliberately injected. No live market data.','first':a,'second':b,'views':[],'viewerDenied':{'http':deny.status,'ok':deny.json().get('ok'),'locked':deny.json().get('locked')},'analysisResponse':[]}
 print('journal',a['result']['asOf'],deny.status,flush=True)
 for width,role,tok in [(390,'edit',key),(1440,'edit',key),(390,'view',visitor)]:
  p=browser.new_page(service_workers='block',viewport={'width':width,'height':910},has_touch=width<500,is_mobile=width<500)
  p.set_default_timeout(12000)
  p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(tok)+");localStorage.setItem('qd_role','"+role+"')")
  seen=[];err=[];analysis=[];pending=[];wrong=False
  def guard(r):
   u=urlsplit(r.request.url)
   if not r.request.url.startswith(base+'/') or r.request.method!='GET':return r.abort()
   if u.path==path:seen.append(parse_qs(u.query));return r.fallback()
   if u.path=='/api/analyze':
    assert parse_qs(u.query)['code']==['003025']
    analysis.append('wrong' if wrong else 'synthetic')
    if not wrong:return r.fallback()
    wrong_code='000001'
    return r.fulfill(json={'ok':True,'code':wrong_code,'name':'隔离行情样本','currentQuote':None})
   if u.path in ('/api/kline','/api/kline-marks','/api/stock-news-risk'):return r.abort()
   return r.fallback()
  p.route('**/*',guard)
  p.on('pageerror',lambda e:err.append(e.name+': '+e.message[:96]))
  p.goto(base+('/m' if width<500 else '/'),wait_until='domcontentloaded')
  expect(p.locator('#bootStatus')).to_have_count(0,timeout=35000)
  p.locator('[data-go=opp]:visible').first.click();card=p.locator('#card-C19')
  expect(card).to_be_visible()
  row={'width':width,'role':role,'archiveQueries':seen,'errors':err,'analyze':analysis}
  if role=='view':
   expect(card).to_contain_text('仅编辑身份可见');assert not seen and '思进智能' not in p.locator('body').text_content() and not p.locator('#stockNewsDigest').count()
  else:
   d=card.locator('#newsDigest');expect(d).to_contain_text('已读 2/2',timeout=12000)
   d.locator('details > summary').filter(has_text='思进智能').first.click()
   expect(d).to_contain_text('262 万股');assert d.get_by_role('button',name='查看个股 003025').count()==1
   wrong=True
   with p.expect_response(base+'/api/analyze?code=003025'):d.get_by_role('button',name='查看个股 003025').click()
   p.wait_for_timeout(200)
   assert not p.locator('#stockNewsDigest').count() and p.locator('#stockCode').text_content()!='003025'
   wrong=False
   with p.expect_response(base+'/api/analyze?code=003025') as resp:d.get_by_role('button',name='查看个股 003025').click()
   a=resp.value.json()
   result['analysisResponse'].append(dict(http=resp.value.status,**{k:a.get(k) for k in ['ok','code','asOf','historyThrough','historySource','historyStatus','historyReason','flowWhy']}))
   print(result['analysisResponse'][-1],flush=True)
   assert a.get('ok') is True and a.get('code')=='003025' and a.get('historyThrough')=='2026-12-25',a.get('error')

   print(width,role,seen,analysis,err,flush=True)
   stock=p.locator('#stockNewsDigest');expect(stock).to_be_visible(timeout=12000)
   expect(stock).to_contain_text('003025 · 关联公告 1 条')
   stock.locator(':scope > summary').click();stock.locator('details > summary').filter(has_text='思进智能').first.click()
   expect(stock).to_contain_text('262 万股')
   assert '休市安排' not in stock.text_content() and stock.locator('a').get_attribute('href').endswith('1225664838.PDF')
   assert '不足' in p.locator('#stockRiskLine').inner_text()
   row['stock']=stock.inner_text();row['overflow']=stock.evaluate('n=>n.scrollWidth-n.clientWidth');assert row['overflow']<=1 and len(seen)==1
   stock.screenshot(path=Path(sys.argv[1]).with_name('stock-'+str(width)+'.png'))
   stock.get_by_role('button',name='在公告档案核对 003025').click()
   expect(d.get_by_label('证券代码',exact=True)).to_have_value('003025');expect(d).to_contain_text('匹配当前事件 1')
   assert '休市安排' not in d.inner_text()
   row['filtered']=d.inner_text()
   p.evaluate("""()=>{const now=Date.now()+86400000;Date.now=()=>now;document.dispatchEvent(new Event("visibilitychange"))}""")
   expect(stock).to_have_count(0);assert len(seen)==1
   row['staleCleared']=True
   d.locator('details > summary').filter(has_text='思进智能').first.click()
   d.get_by_role('button',name='查看个股 003025').click()
   p.wait_for_timeout(150)
   assert analysis==['wrong','synthetic']
  assert not err,err
  print(width,role,seen,err,flush=True)
  result['views'].append(row);p.close()
 result['dispatch']=(root/'wash-events').read_text();assert not result['dispatch']
 return result
# The test server can listen locally, but has no outbound network path.
orig=subprocess.Popen
def launch(*args,**kw):
 if args and args[0]==['node','server.js']:
  block=kw['cwd']/'no-external.cjs'
  block.write_text("const net=require('node:net');net.Socket.prototype.connect=function(){throw Error('Isolated C19 test')}")
  kw['env']['NODE_OPTIONS']='--require='+str(block)
 return orig(*args,**kw)
subprocess.Popen=launch
main(verify)
