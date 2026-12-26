"""Run inside V6_BO. Temporary isolated inbox, no commands, no publish endpoint."""
import json,sys,secrets,tempfile,os,shutil,hashlib
from pathlib import Path
sys.path.insert(0,str(Path.cwd()/'scripts'))
import verify_external50 as fixed
from verify_brief58 import local_pair,expect
from playwright.sync_api import sync_playwright
def run(root):
 for n in ('public','src','config','scripts','strategies','server'):shutil.copytree(n,root/n)
 for f in (*Path.cwd().glob('*.js'),Path('package.json')):shutil.copyfile(f,root/f.name)
 assert 'Outbound sockets disabled' in fixed.TRANSPORT
 (root/'fixture.cjs').write_text(fixed.TRANSPORT)
 (root/'fixture-mode').write_text('reject')
 setup,password=[secrets.token_hex(24) for _ in range(2)]
 name='local-review.md';box=root/'release-box';box.mkdir(exist_ok=True)
 md=box/name;md.write_text('- 状态：pending\n')
 items=[dict(file=name,status='pending'),dict(file='remote-only.md',status='pending')]
 out={'calls':[],'ui':[]}
 with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path=shutil.which('chromium'),args=['--disable-background-networking'])
  with fixed.server(root,setup) as port:
   base='http://127.0.0.1:'+str(port)
   assert fixed.request(port,fixed.LOCK+'setup','POST',dict(password=password,role='edit',setupToken=setup))[1]['ok']
   _,_,token,guest,*_=local_pair(b,base,password)
   def call(action,body=None,viewer=False):
    assert action in ('sync-box','requests','update')
    if action=='update':assert body=={'file':name,'stage':'verified','detail':'隔离核对'}
    s,v,_=fixed.request(port,'/api/release/'+action,'GET' if body is None else 'POST',body,guest if viewer else token)
    row=dict(action=action,http=s,viewer=viewer,ok=v.get('ok'),statuses=[(r['file'],r['status']) for r in v.get('requests',[])],local=md.read_text().split('：')[-1].split('（')[0].strip());out['calls'].append(row)
    return row
   assert call('sync-box',dict(requests=items))['ok']
   assert call('requests')['statuses'][0][1]=='pending'
   payload=dict(file=name,stage='verified',detail='隔离核对')
   assert not call('update',payload,True)['ok']
   assert call('update',payload)['ok']
   state=call('requests');assert state['local']=='verified'
   assert state['statuses'][1][1]=='pending'
   for w in (390,1440):
    p=b.new_page(service_workers='block',viewport={'width':w,'height':900})
    p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
    p.route('**/*',lambda r:r.fallback() if r.request.url.startswith(base+'/') and r.request.method=='GET' else r.abort())
    p.goto(base+'/nova/index.html#/settings/release',wait_until='domcontentloaded')
    tab=p.locator('tr').filter(has_text=name).first
    expect(tab).to_be_visible(timeout=17000)
    out['ui'].append({'width':w,'row':tab.inner_text()[:150]});p.close()
   assert call('sync-box',dict(requests=items))['ok']
   old=call('requests')
   items[0]['status']='verified'
   assert call('sync-box',dict(requests=items))['ok']
   assert call('requests')['statuses'][0][1]=='verified'
   assert call('sync-box',dict(requests=[]))['ok']
   assert call('requests')['statuses']==[]
   assert not fixed.inbox(root) and not list((root/'release_command.d').glob('*.json')) and not (root/'release_last.json').exists()
   out['ok']=state['statuses'][0][1]!='pending' and old['statuses'][0][1]!='pending'
   out['messages']=out['commands']=0
  b.close()
 return out
with tempfile.TemporaryDirectory() as d:
 r=run(Path(d));print(r['ui'],r['ok']);Path(sys.argv[1]).write_text(json.dumps(r,ensure_ascii=False,indent=2))
