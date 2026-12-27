"""A disposable request, queue and service. No executor. No official request, deployment or transport."""
import json,sys,secrets,tempfile,os,shutil,hashlib,subprocess
from pathlib import Path
from urllib.parse import urlsplit
assert __debug__
sys.path.insert(0,str(Path.cwd()/'scripts'))
import verify_external50 as fixed
from playwright.sync_api import sync_playwright,expect
sha=os.getenv('AUDIT_SHA')
assert sha=='649386b78cd12f41f0698da6368d01a2973d6f23'
def H(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def run(root):
 assert not any(root.iterdir())
 for n in ('public','src','config','scripts','strategies','server'):shutil.copytree(n,root/n)
 for f in (*Path.cwd().glob('*.js'),Path('package.json')):
  if f.name in ('_release_publish.js','_post_publish_check.js'):continue
  shutil.copyfile(f,root/f.name)
 assert 'Outbound sockets disabled' in fixed.TRANSPORT
 (root/'fixture.cjs').write_text(fixed.TRANSPORT)
 (root/'fixture-mode').write_text('reject')
 setup,password,fp=[secrets.token_hex(18) for _ in range(3)]
 name='offline-review-only.md';detail='隔离试验复核'
 box=root/'release-box';box.mkdir()
 md=box/name;md.write_text('- 状态：pending\n')
 reviewed=dict(file=name,stage='verified',detail=detail)
 out=dict(sha=sha,node=subprocess.check_output(['node','--version']).decode().strip(),sources={n:H(root/n) for n in [
  'server.js','_release_api.js','scripts/verify_external50.py','public/nova/operations.js','public/nova/client.js']},
  scope='One temporary local request and one temporary owner, four service starts. Only scheduled local HTTP reads and test-box writes. Executor and post-publish modules absent. No external service, production credentials, real release or message.',
  epochs=4,acceptedUI=[],suppressed=0,otherPOST=0,external=0,observations=[],authorizedExternal=False)
 def commands():return list((root/'release_command.d').glob('*.json'))
 tracked=None
 with sync_playwright() as pw:
  browser=pw.chromium.launch(executable_path=shutil.which('chromium'),args=['--disable-background-networking','--disable-sync'])
  out['browser']=browser.version
  for boot in range(1,5):
   with fixed.server(root,setup) as port:
    base='http://127.0.0.1:'+str(port)
    if boot==1:assert fixed.request(port,fixed.LOCK+'setup','POST',dict(password=password,role='edit',setupToken=setup))[1]['ok']
    token=fixed.request(port,fixed.LOCK+'unlock','POST',dict(role='edit',password=password,fp=fp))[1]['deviceToken']
    def call(action,body=None):
     assert action in ('sync-box','requests','command','publish')
     if action=='sync-box':assert body in [dict(requests=[dict(file=name,status=s)]) for s in ['pending','verified']]
     if action=='publish':assert body==dict(files=[name])
     status,d,_=fixed.request(port,'/api/release/'+action,'GET' if body is None else 'POST',body,token)
     assert status==200
     return d
    def observe(stage):
     nonlocal tracked
     requests=call('requests');assert requests['ok'] and requests['count']==1 and requests['requests'][0]['file']==name
     row=requests['requests'][0]
     command=call('command');q=commands()
     if q:
      assert len(q)==1
      c=json.loads(q[0].read_bytes())
      assert c['files']==[name] and c['status']=='pending' and c['force'] is False
      now=(c['id'],H(q[0]));tracked=tracked or now
      assert now==tracked
     if command.get('pending'):
      assert command['id']==tracked[0] and command['files']==[name] and command['queue']==1
     x=dict(boot=boot,stage=stage,file=md.read_text().split('：')[-1].split('（')[0].strip(),inbox=row['status'],
      conflict=row.get('statusConflict',False),queueFiles=len(q),unchanged=True if q else None,
      commandOK=command.get('ok'),commandPending=command.get('pending'),commandState=command.get('status'),
      commandQueue=command.get('queue'),idAndFileMatch=bool(q) if command.get('pending') else None)
     out['observations'].append(x)
     return x
    def sync(status):
     assert call('sync-box',dict(requests=[dict(file=name,status=status)]))['ok']
    def ui(width,action=None):
     p=browser.new_page(service_workers='block',viewport={'width':width,'height':900},is_mobile=width==390,has_touch=width==390)
     p.set_default_timeout(23000)
     p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
     calls=[]
     def routes(r):
      u=r.request;target=urlsplit(u.url)
      if not u.url.startswith(base+'/'):out['external']+=1;return r.abort()
      if u.method=='GET':return r.continue_()
      if u.method=='POST' and action and target.path=='/api/release/'+action and not calls:
       req=u.post_data_json
       if (action=='publish' and req==dict(files=[name],force=False)) or (action=='update' and req==reviewed):
        calls.append(action);return r.continue_()
      out['otherPOST']+=1;return r.abort()
     p.route('**/*',routes)
     p.goto(base+'/nova/index.html#/settings/release',wait_until='domcontentloaded')
     tab=p.locator('tr').filter(has_text=name).first;expect(tab).to_be_visible()
     state=observe('beforeUI-'+str(width));assert state['inbox'] in tab.inner_text()
     pick=tab.locator('input[type=checkbox]')
     item=dict(boot=boot,width=width,read=state['inbox'],chosen=action,disabled=pick.is_disabled())
     out['acceptedUI'].append(item)
     if action:
      pick.check()
      label='发布所选请求' if action=='publish' else '更新所选处理阶段'
      if action=='update':
       p.get_by_placeholder('处理说明或发布版本').fill(detail)
       p.locator('select').filter(has=p.locator('option[value=verified]')).select_option('verified')
      button=p.get_by_role('button',name=label,exact=True)
      button.click();review=p.locator('[data-operation-review]');expect(review).to_be_visible()
      assert name in review.inner_text() and not calls
      review.get_by_role('button',name='取消',exact=True).click()
      expect(review).not_to_be_attached();assert not calls
      item['cancelledWithoutSubmission']=True
      button.click()
      with p.expect_response(lambda r:urlsplit(r.url).path=='/api/release/'+action) as sent:
       review.get_by_role('button',name='确认执行',exact=True).click()
      reply=sent.value.json()
      assert calls==[action] and reply['ok']
      item['submittedOnce']=True
      if action=='publish':assert reply.get('queued') and reply.get('count')==1
      if action=='update':assert reply.get('stage')=='verified' and detail in md.read_text()
     p.close()
    if boot==1:
     sync('pending')
     assert not observe('initialized')['commandPending']
     ui(1440,'publish')
     assert observe('queued')['commandPending']
     assert call('publish',dict(files=[name])).get('dedup') is True
     assert observe('same-selection')['queueFiles']==1
    if boot==2:
     assert observe('post-restart')['commandPending']
     ui(390,'update')
     first=observe('reviewed')
     assert first['file']=='verified' and first['conflict'] and '本地已复核' in first['inbox']
     assert not call('publish',dict(files=[name]))['ok']
    if boot==3:
     assert observe('conflict-post-restart')['conflict']
     sync('pending');assert observe('old-resync')['conflict']
     ui(390);ui(1440)
     sync('verified');assert observe('aligned')['inbox']=='verified'
    if boot==4:
     latest=observe('aligned-post-restart')
     assert latest['file']==latest['inbox']=='verified' and not latest['conflict']
     ui(390);ui(1440)
     assert not call('publish',dict(files=[name]))['ok']
     observe('rejected-requeue')
    assert not fixed.inbox(root) and not (root/'release_last.json').exists()
    assert not (root/'_release_publish.js').exists() and not (root/'_post_publish_check.js').exists()
  browser.close()
 assert not out['external'] and not out['otherPOST']
 out.update(executions=0,externalMessages=0,consumerStarted=False,commandIdentityReused=True,ok=True)
 return out
with tempfile.TemporaryDirectory() as d:print(json.dumps(run(Path(d)),ensure_ascii=False,indent=2))
