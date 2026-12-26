import sys,json,time
from pathlib import Path
from urllib.parse import urlsplit
sys.path.insert(0,str(Path.cwd()/'scripts'))
from verify_brief58 import main,local_pair,expect
from phoenix_pool_dom import pool_tab
def verify(browser,base,password,root):
 editor,viewer,key,visitor,*_=local_pair(browser,base,password);out={}
 (root/'wash-events').write_text('')
 for page,role,tok in [(editor,'edit',key),(viewer,'view',visitor)]:
  calls=[];errors=[];posts=[]
  def guard(r):
   if not r.request.url.startswith(base+'/'):return r.abort()
   if r.request.method!='GET':
    posts.append(urlsplit(r.request.url).path);return r.abort()
   r.fallback()
  page.route('**/*',guard)
  page.on('pageerror',lambda e:errors.append(e.name))
  page.on('response',lambda r:calls.append([urlsplit(r.url).path,r.status]) if '/api/' in r.url else None)
  page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(tok)+");localStorage.setItem('qd_role','"+role+"')")
  page.goto(base+('/m' if role=='view' else '/'),wait_until='domcontentloaded')
  expect(page.locator('#bootStatus')).to_have_count(0,timeout=35000)
  page.locator('[data-go=opp]:visible').first.click()
  keys=page.locator('#poolTabs [data-pool-key]').evaluate_all('ns=>ns.map(n=>n.dataset.poolKey)')
  assert len(keys)==len(set(keys))==22
  rows={}
  for k in keys:
   turn=len(calls);st=time.monotonic();tab=pool_tab(page,k)
   tab.tap() if role=='view' else tab.click()
   expect(page.locator('#poolSrc')).to_contain_text("opportunities('"+k+"')",timeout=23000)
   expect(page.locator('#poolStamp')).not_to_have_text('读取中',timeout=23000)
   rows[k]=dict(ms=round((time.monotonic()-st)*1000),stamp=page.locator('#poolStamp').inner_text(),summary=page.locator('#poolSrc').text_content()[:260],body=page.locator('#poolList').inner_text()[:130],responses=calls[turn:])
  print(role,[r['stamp'] for r in rows.values()],errors,posts,flush=True)
  out[role]=dict(rows=rows,errors=errors,blockedWrites=posts);page.close()
 assert not (root/'wash-events').read_text()
 return out
main(verify)
