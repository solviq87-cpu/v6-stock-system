"""Single disposable operator. No publisher, no deployments, no production directory or credentials."""
import json,sys,secrets,tempfile,os,shutil,hashlib
from pathlib import Path
sys.path.insert(0,str(Path.cwd()/'scripts'))
import verify_external50 as fixed
from playwright.sync_api import sync_playwright,expect
def run(root):
 for n in ('public','src','config','scripts','strategies','server'):shutil.copytree(n,root/n)
 for f in (*Path.cwd().glob('*.js'),Path('package.json')):shutil.copyfile(f,root/f.name)
 assert 'Outbound sockets disabled' in fixed.TRANSPORT
 (root/'fixture.cjs').write_text(fixed.TRANSPORT)
 (root/'fixture-mode').write_text('reject')
 setup,password,fp=[secrets.token_hex(18) for _ in range(3)]
 name='isolated-review.md';control='isolated-pending.md'
 box=root/'release-box';box.mkdir()
 for n in (name,control):(box/n).write_text('- 状态：pending\n')
 md=box/name;items=[dict(file=n,status='pending') for n in [name,control]]
 out=dict(sha=os.getenv('AUDIT_SHA'),serverSHA=hashlib.sha256((root/'server.js').read_bytes()).hexdigest(),scope='Temporary release box without consumer. Simulated queue only, no live deployment, publish worker, external transport, or identity changes.',steps=[],ui=[],boots=3)
 def commands():return sorted((root/'release_command.d').glob('*.json'))
 with sync_playwright() as pw:
  browser=pw.chromium.launch(executable_path=shutil.which('chromium'),args=['--disable-background-networking'])
  for boot in range(1,4):
   with fixed.server(root,setup) as port:
    base='http://127.0.0.1:'+str(port)
    if boot==1:assert fixed.request(port,fixed.LOCK+'setup','POST',dict(password=password,role='edit',setupToken=setup))[1]['ok']
    token=fixed.request(port,fixed.LOCK+'unlock','POST',dict(role='edit',password=password,fp=fp))[1]['deviceToken']
    def call(action,body=None,ok=True):
     assert action in ('sync-box','requests','update','publish')
     if action=='update':assert body==dict(file=name,stage='verified',detail='本地隔离复核')
     if action=='publish':assert body in (dict(files=[name]),dict(files=[control]),dict(files=[]))
     status,d,_=fixed.request(port,'/api/release/'+action,'GET' if body is None else 'POST',body,token)
     row=dict(boot=boot,action=action,http=status,ok=d.get('ok'),local=md.read_text().split('：')[-1].split('（')[0].strip(),count=len(commands()))
     if action=='requests':row['sync']={r['file']:r['status'] for r in d['requests']}
     if action=='publish':row.update(target=body['files'],queued=d.get('queued'),dedup=d.get('dedup'),error=d.get('error'))
     out['steps'].append(row);assert row['ok']==ok,row
     return row
    if boot==1:
     call('sync-box',dict(requests=items))
     assert call('requests')['sync'][name]=='pending'
     call('publish',dict(files=[]),False)
     assert call('update',dict(file=name,stage='verified',detail='本地隔离复核'))['local']=='verified'
    if boot<=2:
     r=call('requests')
     assert r['local']=='verified' and r['sync'][name]=='本地已复核 · 同步仍待处理' and r['sync'][control]=='pending'
     call('publish',dict(files=[name]),False)
     assert not commands()
     for w in (390,1440):
      p=browser.new_page(service_workers='block',viewport={'width':w,'height':900})
      p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
      p.route('**/*',lambda r:r.fallback() if r.request.url.startswith(base+'/') and r.request.method=='GET' else r.abort())
      p.goto(base+'/nova/index.html#/settings/release',wait_until='domcontentloaded')
      tab=p.locator('tr').filter(has_text=name).first
      expect(tab).to_be_visible(timeout=17000)
      assert r['sync'][name] in tab.inner_text()
      out['ui'].append(dict(boot=boot,width=w,status=r['sync'][name]));p.close()
     if boot==2:
      call('sync-box',dict(requests=items));assert call('requests')['sync'][name]==r['sync'][name]
      items[0]['status']='verified'
      call('sync-box',dict(requests=items));assert call('requests')['sync'][name]=='verified'
      assert call('publish',dict(files=[control]))['queued']
      assert call('publish',dict(files=[control]))['dedup']
    else:
     r=call('requests');assert r['sync'][name]==r['local']=='verified'
     call('publish',dict(files=[name]),False)
     assert call('publish',dict(files=[control]))['dedup']
     assert len(commands())==1 and json.loads(commands()[0].read_text())['files']==[control]
    assert not fixed.inbox(root) and not (root/'release_last.json').exists()
  browser.close()
 out.update(executions=0,externalMessages=0,ok=True)
 return out
with tempfile.TemporaryDirectory() as d:print(json.dumps(run(Path(d)),ensure_ascii=False,indent=2))
