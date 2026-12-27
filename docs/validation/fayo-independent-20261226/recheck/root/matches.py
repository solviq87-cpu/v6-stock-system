"""Owner-style session on disposable servers. Real first pages and clean/missing stores. Page-2 refusal replay is labeled. No external network.
From V6_BO run PYTHONPATH=scripts python /path/matches.py <result-dir>/missing.json missing, then damaged and published.
"""
from owner import login
from sweep import main,prepare as offline,expect
from phoenix_pool_dom import pool_tab
from pathlib import Path
import re,json,sys,subprocess,hashlib,datetime
from urllib.parse import urlsplit
phase=sys.argv[2]; dest=Path(sys.argv[1]); assert phase in ['missing','damaged','published']
script=Path('../docs/validation/fayo-unified-20261226/proof/matches/make.cjs')
def digest(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def prepare(launch):
 def go(root,*a,**kw):
  if phase=='published':subprocess.run(['node',str(script),str(root)],check=True)
  else:
   where=root/'data';where.mkdir(exist_ok=True)
   if phase=='damaged':(where/'v6-matches-display-snapshot.json').write_text('{')
  return offline(launch)(root,*a,**kw)
 return go
def verify(browser,base,password,root):
 key=login(browser,base,password)
 out=dict(sha=subprocess.check_output(['git','rev-parse','HEAD'],text=True).strip(),html=digest(Path('public/nova/tianshu.html')),setup=digest(script),phase=phase,
          at=datetime.datetime.now(datetime.timezone.utc).isoformat(),browser=browser.version,onlyLocalGets=True,tests=[])
 path='/api/v6/matches'
 body={}
 if phase=='published':
  for s in ['missing','damaged']:
   saved=json.loads((dest.parent/(s+'.json')).read_bytes())
   assert saved['sha']==out['sha'] and saved['phase']==s
   for r in saved['tests']:body[(s,r['width'])]=r['receipt']
 for width in (390,1440):
  mobile=width<600
  page=browser.new_page(viewport={'width':width,'height':900},is_mobile=mobile,has_touch=mobile,service_workers='block')
  page.set_default_timeout(12000)
  errors=[];calls=[];mode=None
  def guard(route):
   req=route.request;u=urlsplit(req.url)
   if req.method!='GET' or not req.url.startswith(base+'/'):return route.abort()
   if u.path==path and 'cursor=' in u.query:
    calls.append(mode)
    if (mode,width) in body:return route.fulfill(status=200,json=body[mode,width])
    if mode=='offline':return route.abort()
    if mode=='changed':return route.fulfill(status=409,json={'ok':False,'status':'snapshot-changed'})
    if mode=='contradiction':return route.fulfill(status=200,json=dict(body['missing',width],count=0))
   return route.fallback()
  page.route('**/*',guard)
  page.on('pageerror',lambda e:errors.append(e.name))
  page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','edit')")
  page.goto(base+('/m' if mobile else '/'),wait_until='domcontentloaded')
  expect(page.locator('#identityName')).to_contain_text('当前会话',timeout=18000)
  page.locator('[data-go="opp"]:visible').first.click()
  page.wait_for_timeout(240)
  box=page.locator('#poolList');stamp=page.locator('#poolStamp')
  def snap():
   t=box.inner_text()
   cells=box.locator('.face-quote .cd:visible').all_inner_texts()
   assert len(cells)==len(set(cells)) and all(re.fullmatch(r'6000\d\d',s) for s in cells),cells[:3]
   return dict(stamp=stamp.inner_text(),visibleStocks=len(cells),codesSHA256=hashlib.sha256(','.join(sorted(cells)).encode()).hexdigest(),
     firstKept='600001' in t or '隔离标的' in t,more=box.get_by_role('button',name=re.compile('继续加载')).count(),hint=t[:108] if '隔离标的' not in t else None)
  def isPage1(resp):return urlsplit(resp.url).path==path and 'cursor=' not in resp.url
  def read1():
   with page.expect_response(isPage1) as rsp:pool_tab(page,'matches').click()
   response=rsp.value;data=response.json()
   assert response.status==200
   expect(page.locator('#poolSrc')).to_contain_text("opportunities('matches')",timeout=15000)
   expect(stamp).not_to_have_text('读取中')
   page.wait_for_timeout(250)
   return data
  data=read1()
  w=dict(width=width,screen=snap(),errors=errors)
  out['tests'].append(w)
  if phase!='published':
   assert data['ok'] is False and data['status']=='not-ready' and 'items' not in data and 'count' not in data
   w['receipt']=data
   assert w['screen']['stamp']==('原档异常' if phase=='damaged' else '未发布')
   assert not w['screen']['firstKept'] and not w['screen']['more'] and '零命中' not in w['screen']['hint']
  else:
   w['receipt']={k:data.get(k) for k in ('totalStocks','totalSignals','snapshotDay','snapshotId','offset','hasMore','archiveStatus','liveCertified','completeForScope')}
   assert data['totalStocks']==51 and data['totalSignals']==102 and data['offset']==0 and data['hasMore'] and len(data['items'])==50
   assert data['liveCertified'] is False
   ordered=lambda rows:hashlib.sha256(','.join(sorted(x['code'] for x in rows)).encode()).hexdigest()
   assert w['screen']['visibleStocks']==50 and w['screen']['codesSHA256']==ordered(data['items']),w['screen']
   w['page2']=[]
   for j,mode in enumerate(['native','missing','damaged','contradiction','offline','changed']):
    if j:
     pool_tab(page,'quant').click();page.wait_for_timeout(250)
     assert read1()['snapshotId']==data['snapshotId']
    more=box.get_by_role('button',name='继续加载 50 / 51')
    expect(more).to_have_count(1)
    k=len(calls)
    if mode in ['native','changed']:
     with page.expect_response(isPage1 if mode=='changed' else lambda r:urlsplit(r.url).path==path and 'cursor=' in r.url)as rsp:more.click()
     r=rsp.value.json()
     assert r['snapshotId']==data['snapshotId'] and r['offset']==(0 if mode=='changed' else 50)
     if mode=='native':
      assert len(r['items'])==1 and len(set(x['code'] for x in r['items']+data['items']))==51 and not r['hasMore']
      expect(more).to_have_count(0)
     else:expect(more).to_have_count(1)
    else:
     more.click()
     expect(stamp).to_have_text(re.compile('读取失败|未发布|原档异常'),timeout=6500)
    page.wait_for_timeout(330)
    second=snap()
    second.update(mode=mode,requests=len(calls)-k,realSecondPage=mode=='native',dataInjected=mode not in ['native','offline'])
    assert second['requests'] and all(x==mode for x in calls[k:])
    assert second['visibleStocks']==(51 if mode=='native' else 50 if mode in ['offline','changed'] else 0),second
    if mode=='native':assert second['codesSHA256']==ordered(data['items']+r['items'])
    assert second['firstKept']==(mode in ['native','offline','changed']),second
    assert second['more']==int(mode in ['offline','changed']),second
    if mode=='offline':
     mode='native'
     with page.expect_response(lambda r:urlsplit(r.url).path==path and 'cursor=' in r.url)as rsp:more.click()
     r=rsp.value.json();assert r['snapshotId']==data['snapshotId'] and r['offset']==50
     expect(more).to_have_count(0)
     second['afterManualRetry']=snap()
     assert second['afterManualRetry']['codesSHA256']==ordered(data['items']+r['items'])
    w['page2'].append(second)
    print(width,second,flush=True)
  assert not errors
  page.close()
 return out
if __name__=='__main__':main(verify,prepare)
