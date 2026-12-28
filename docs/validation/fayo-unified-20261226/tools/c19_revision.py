"""C19 temporary journal and real GET, across the 50-record page boundary. All rows are isolation controls."""
from pathlib import Path
from datetime import datetime,timedelta,timezone
import json,sys,subprocess
from urllib.parse import urlsplit,parse_qs
sys.path.insert(0,str(Path.cwd()/'scripts'))
from verify_brief58 import main,local_pair,expect
if not __debug__:raise RuntimeError('assertions required')
def verify(browser,base,password,root):
 editor,viewer,key,visitor,origin,headers=local_pair(browser,base,password)
 (root/'wash-events').write_text('')
 seed="""
 const j=require('./src/core/news-evidence-journal'),at=Date.now()-3600000;
 const control={schemaVersion:1,source:'fixture-source',kind:'original',supersedes:null,sourceRevisionId:'v1',
   url:'https://example.test/fixture',bodyScope:'provider-summary',body:'仅隔离合同检查',
   publishedAt:null,receivedAt:at,revisedAt:null,securities:['003025'],eventId:'revision',title:'隔离检查首版'};
 const original=j.appendBatch(j.ROOT,[control],{now:at}).results[0];
 const blank=Array.from({length:49},(_,i)=>({...control,eventId:'row-'+i,title:'隔离占位 '+i,securities:[]}));
 j.appendBatch(j.ROOT,blank,{now:at+5000});
 j.appendBatch(j.ROOT,[{...control,kind:'revised',sourceRevisionId:'v2',supersedes:original.eventHash,
   receivedAt:at+120000,revisedAt:at+110000,securities:['600000'],title:'隔离检查修订版'}],{now:at+130000});
 console.log(at)
 """
 at=int(subprocess.check_output(['node','-e',seed],cwd=root))
 def bj(ms):return datetime.fromtimestamp(ms/1000,timezone(timedelta(hours=8))).strftime('%Y-%m-%d %H:%M:%S')
 rows=[]
 for width in (375,1280):
  p=browser.new_page(service_workers='block',viewport={'width':width,'height':900},has_touch=width<500,is_mobile=width<500,timezone_id='UTC')
  p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','edit')")
  p.set_default_timeout(15000)
  calls=[];errors=[]
  def watch(route):
   req=route.request
   if not req.url.startswith(base+'/') or req.method!='GET':return route.abort()
   if urlsplit(req.url).path=='/api/research/news-evidence':
    calls.append(parse_qs(urlsplit(req.url).query))
   return route.fallback()
  p.route('**/*',watch)
  p.on('pageerror',lambda e:errors.append(e.name))
  p.goto(base+('/m' if width<500 else '/'),wait_until='domcontentloaded')
  expect(p.locator('#bootStatus')).to_have_count(0,timeout=35000)
  p.locator('[data-go=opp]:visible').first.click()
  d=p.locator('#newsDigest')
  expect(d).to_contain_text('已读 50/51',timeout=15000)
  event=d.locator('details').filter(has_text='隔离检查修订版').last
  expect(event).to_contain_text('首次接收 需查首版')
  d.get_by_role('button',name='继续读取更早公告').click()
  expect(d).to_contain_text('已读 51/51')
  expect(event).to_contain_text('首次接收 '+bj(at))
  expect(event).to_contain_text('本版接收 '+bj(at+120000))
  expect(event).to_contain_text('修订 '+bj(at+110000))
  assert '003025' not in d.text_content() and '隔离检查首版' not in d.text_content()
  event.locator('summary').first.click()
  expect(event.get_by_role('button',name='查看个股 600000')).to_be_visible()
  assert not errors and len(calls)==2 and calls[1]['offset']==['50'] and calls[1]['asOf']
  overflow=d.evaluate('n=>n.scrollWidth-n.clientWidth')
  assert overflow<=1
  rows.append(dict(width=width,originMs=at,after=event.inner_text(),calls=calls,overflow=overflow,errors=errors))
  p.close()
 assert not (root/'wash-events').read_text()
 return dict(fixture=True,dispatch=0,views=rows)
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
