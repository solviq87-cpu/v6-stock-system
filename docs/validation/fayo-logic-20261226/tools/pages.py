"""Two real disclosures in an isolated copy of V6_BO. Only the URL page size is overridden."""
from pathlib import Path
import json,sys,subprocess
from urllib.parse import urlsplit,parse_qs,urlencode,urlunsplit
sys.path.insert(0,str(Path.cwd()/'scripts'))
from verify_brief58 import main,local_pair,expect
D=Path(__file__).resolve().parents[1]/'proof'
def verify(browser,base,password,root):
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
 result={'engine':browser.version,'first':a,'second':b,'views':[]}
 for width,role,tok in [(390,'edit',key),(1440,'edit',key),(390,'view',visitor)]:
  p=browser.new_page(service_workers='block',viewport={'width':width,'height':910},has_touch=width<500)
  p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(tok)+");localStorage.setItem('qd_role','"+role+"')")
  seen=[];err=[]
  def guard(r):
   u=urlsplit(r.request.url)
   if not r.request.url.startswith(base+'/') or r.request.method!='GET':return r.abort()
   if u.path!=path:return r.fallback()
   q=parse_qs(u.query);q['limit']=['1']
   row={k:q[k][0] for k in ('offset','asOf','limit') if k in q}
   seen.append(row)
   if row.get('offset')=='1' and not any(x.get('abort') for x in seen):
    row['abort']=True
    return r.abort()
   return r.continue_(url=urlunsplit(u._replace(query=urlencode(q,doseq=True))))
  p.route('**/*',guard)
  p.on('pageerror',lambda e:err.append(e.name))
  p.goto(base+('/m' if width<500 else '/'),wait_until='domcontentloaded')
  expect(p.locator('#bootStatus')).to_have_count(0,timeout=35000)
  p.locator('[data-go=opp]:visible').first.click();card=p.locator('#card-C19')
  expect(card).to_be_visible()
  row={'width':width,'role':role,'requests':seen,'errors':err}
  if role=='view':
   expect(card).to_contain_text('仅编辑身份可见');assert not seen and '思进智能' not in p.locator('body').inner_text()
  else:
   d=card.locator('#newsDigest');expect(d).to_contain_text('已读 1/2',timeout=12000)
   d.get_by_text('筛选公告',exact=False).first.click();code=d.get_by_label('证券代码',exact=True)
   code.fill('003025');expect(d).to_contain_text('匹配当前事件 0')
   row['before']=d.inner_text()
   button=d.get_by_role('button',name='继续读取更早公告')
   button.click();expect(d).to_contain_text('保留已读记录',timeout=12000)
   expect(d).to_contain_text('已读 1/2');row['aborted']=d.inner_text()
   button.click();expect(d).to_contain_text('已读 2/2',timeout=12000)
   expect(button).to_be_hidden();expect(d).to_contain_text('匹配当前事件 1');expect(code).to_have_value('003025')
   d.locator('div > details > summary').filter(has_not_text='筛选公告').first.click()
   expect(d).to_contain_text('262 万股');assert d.locator('a').first.get_attribute('href').endswith('1225664838.PDF')
   expect(d.get_by_label('全部来源').locator('option')).to_have_count(3)
   row['after']=d.inner_text();row['overflow']=d.evaluate('n=>n.scrollWidth-n.clientWidth')
   assert row['overflow']==0 and seen[-1]['asOf']==seen[-2]['asOf'] and len(seen)==3 and seen[1]['abort']
   card.screenshot(path=D/('pages-'+str(width)+'.png'))
  print(width,role,seen,err,flush=True)
  result['views'].append(row);p.close()
 result['dispatch']=(root/'wash-events').read_text();assert not result['dispatch']
 return result
main(verify)
