from pathlib import Path
from playwright.sync_api import sync_playwright
import os,secrets,sys,json,hashlib,time
D=Path(sys.argv[1])
host=Path.home()/'.tian-shu-local'
public=host/'app/public'
assert host.is_dir() and public.is_dir()
setup=(host/'run/owner-setup-token').read_text().strip()
pwd=secrets.token_hex(18)
base='http://127.0.0.1:8787'
src=Path(os.environ['SHELL_SOURCE'])
files=['sw.js','nova/tianshu.html']
rows=[];errors=[]
sha=lambda b:hashlib.sha256(b).hexdigest()
def log(kind,**kwargs):
 rows.append(dict(kind=kind,**kwargs))
 (D/'results.json').write_text(json.dumps(rows,ensure_ascii=False,indent=2)+'\n')
def capture(r):
 if r.url.startswith(base+'/') and not r.url.startswith(base+'/api/') and r.status>=400:
  errors.append([r.url.split('?')[0].removeprefix(base),r.status])
def inspect(p):
 return p.evaluate("""async()=>{
 const r=await navigator.serviceWorker.getRegistration();
 const keys=await caches.keys(),list=[];
 for(let name of keys){
  const c=await caches.open(name),urls=(await c.keys()).map(r=>new URL(r.url).pathname);
  const shell=await c.match('/nova/tianshu.html');
  const digest=shell?Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await shell.arrayBuffer()))).map(b=>b.toString(16).padStart(2,'0')).join(''):null;
  list.push({name,total:urls.length,api:urls.filter(p=>p.startsWith('/api/')).length,digest});
 }
 return {scope:r?.scope,active:r?.active?.state,waiting:r?.waiting?.state,controlled:!!navigator.serviceWorker.controller,caches:list}
}""")
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium')
 ctx=b.new_context(viewport={'width':1440,'height':920})
 p=ctx.new_page();p.on('response',capture)
 p.goto(base+'/')
 p.locator('input[name=password]').fill(pwd)
 p.locator('input[name=setupToken]').fill(setup)
 p.get_by_role('button',name='创建口令并进入绯曜').click()
 p.wait_for_url('**/nova/tianshu.html**')
 p.locator('#refreshCapsule').wait_for(state='visible')
 try:p.wait_for_function('()=>!!navigator.serviceWorker.controller',timeout=8000)
 except: pass
 log('initial',observed=inspect(p),expected=sha((public/files[1]).read_bytes()),httpErrors=errors[:12])
 for name in reversed(files):
  assert (public/name).is_file() and not (public/name).is_symlink()
  (public/name).write_bytes((src/name).read_bytes())
 status=p.evaluate("""async()=>{const r=await navigator.serviceWorker.getRegistration();if(!r)return 'unregistered';await r.update();return 'requested'}""")
 target=sha((src/files[1]).read_bytes())
 for i in range(32):
  s=inspect(p)
  if len(s['caches'])==1 and s['caches'][0]['digest']==target and s['active']=='activated':break
  p.wait_for_timeout(250)
 log('after',status=status,observed=s,expected=target,httpErrors=errors[:12])
 p.set_viewport_size({'width':390,'height':844})
 page=p.reload(wait_until='domcontentloaded')
 p.locator('#refreshCapsule').wait_for(state='visible')
 actual=sha(page.body())
 log('reload',http=page.status,worker=page.from_service_worker,digest=actual,observed=inspect(p),expected=target,viewport=p.viewport_size)
 ctx.set_offline(True)
 offline=p.evaluate("""async()=>{try{const r=await fetch('/api/state',{cache:'no-store'});return {status:r.status,private:!!(await r.json())?.stocks}}catch{return {networkFail:true}}}""")
 log('offline',result=offline,observed=inspect(p))
 ctx.set_offline(False)
 b.close()
 assert actual==target and page.status==200 and page.from_service_worker
 assert offline.get('status')==503 and not offline.get('private')
 assert all(not x['api'] for r in rows for x in r['observed']['caches'])
 assert rows[0]['observed']['caches'][0]['name']!=rows[1]['observed']['caches'][0]['name']
 assert rows[1]['observed']['caches'][0]['digest']==target
