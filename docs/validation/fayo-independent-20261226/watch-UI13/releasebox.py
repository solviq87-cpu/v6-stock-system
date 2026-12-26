"""C35 FN065/066. Non-production file in a fresh isolated temp volume, no release worker or internet. Only synthetic queue and verified review, no publishing."""
from localcontrols import *
out=reporting()|dict(views=[],records=[],queue=[],historicalHarness=dict(script='V6_BO/scripts/verify_external50.py',line=236,observed='AssertionError',failed='queued[ok] and queued[queued] and queued[count]==1',before='Manual sync sample omits at. Checked with native sync-box in this probe. Original script unchanged.'))
path='/api/release/'
def snapshot(stage):
 cmds=[];files={}
 for f in (root/'release_command.d').glob('*.json'):
  d=json.loads(f.read_bytes());cmds.append(dict(files=d['files'],status=d['status'],force=d.get('force'),digest=sha(f.read_bytes()),validName=f.stem==d['id']))
 for f in (root/'release-box').glob('*.md'):
  v=f.read_text().splitlines();files[f.name]=dict(digest=sha(f.read_bytes()),status=[k.split('：')[1].split('（')[0] for k in v if k.startswith('- 状态：')])
 snap=dict(at=now(),stage=stage,commands=sorted(cmds,key=lambda z:z['files']),files=files,delivery=len(fixed.inbox(root)),releaseLast=(root/'release_last.json').exists())
 out['queue'].append(snap)
 assert not snap['delivery']and not snap['releaseLast'] and all(z['validName']and z['status']=='pending' and not z['force'] for z in cmds)
 return snap
def linked(method,role='edit',body=None,stage=''):
 v,m,h=call(port,path+method,dev[role],body)
 r=m|dict(stage=stage,role=role,value={k:v[k] for k in ['error','source','queued','count','dedup','queue','syncedAt','at','stage','file','pending'] if k in v})
 if v.get('requests'):r['statuses']=[(i['file'],i['status'])for i in v['requests']]
 out['records'].append(r);return v
def action(method,w,file):
 r=dict(at=now(),case=method);out['views'].append(r)
 p=page_make(b,base,dev['edit'],w,'edit',r,entry='/nova/index.html#/settings/release')
 title='发布所选请求' if method=='publish' else '更新所选处理阶段'
 def guard(q):
  req=q.request
  if req.method=='POST' and req.url==base+path+method:
   z=req.post_data_json
   if (method=='publish' and z.get('files')==[file]and z.get('force')is False)or(method=='update'and z.get('file')==file and z.get('stage')=='verified'):return q.continue_()
  q.fallback()
 p.route('**/api/release/**',guard)
 try:
  box=p.get_by_role('checkbox',name='选择发布请求 '+file,exact=True);expect(box).to_be_visible(timeout=15000);box.check()
  bt=p.get_by_role('button',name=title,exact=True)
  if method=='update':p.get_by_placeholder('处理说明或发布版本').fill('独立隔离测试')
  confirm=p.locator('[data-operation-review]')
  bt.click();expect(confirm).to_be_visible();r['review']=confirm.inner_text()[:185]
  confirm.get_by_role('button',name='取消',exact=True).click()
  expect(confirm).not_to_be_visible()
  r['afterCancel']=len([i for i in r['read'] if i['path']==path+method])
  assert not r['afterCancel']
  bt.click();expect(confirm).to_be_visible()
  with p.expect_response(lambda q:urlsplit(q.url).path==path+method and q.request.method=='POST') as wait:
   confirm.get_by_role('button',name='确认执行',exact=True).dblclick()
  q=wait.value;v=q.json();r['result']=dict(status=q.status,digest=sha(q.body()),fields=sorted(v),values={k:v[k]for k in ['ok','queued','count','dedup','file','stage','error']if k in v})
  if v.get('ok'):expect(confirm).not_to_be_visible()
  r['posts']=len([i for i in r['read'] if i['method']=='POST'and i['path']==path+method])
  r['renderRows']=[s[:102]for s in p.locator('tr').all_inner_texts() if file in s]
  r['overflow']=p.evaluate('document.documentElement.scrollWidth-innerWidth')
  assert not r['blocked']and r['posts']==1
  print(w,method,r['result']['values'],r['renderRows'])
  return v
 finally:p.close()
with tempfile.TemporaryDirectory(dir=TMP)as t,sync_playwright()as pw:
 b=pw.chromium.launch(executable_path=shutil.which('chromium'),args=['--disable-background-networking'])
 try:
  root,setup,password=prepare(t);dev=init(root,setup,password,b)
  name={w:'disposable-'+str(w)+'.md' for w in [1440,390]};box=root/'release-box';box.mkdir(exist_ok=True)
  for file in name.values():(box/file).write_text('- 状态：pending\n')
  items=[dict(file=file,status='pending')for file in name.values()]
  (root/'release_box_sync.json').write_text(json.dumps(dict(requests=items)))
  with fixed.server(root,setup)as port:
   base='http://127.0.0.1:'+str(port)
   assert not linked('requests',stage='missing at')['ok']
   assert not linked('publish',body={'files':[name[1440]]},stage='missing at')['ok']
   assert not snapshot('rejected')['commands']
   ack=linked('sync-box',body=dict(requests=items),stage='original sync');assert ack['ok']
   assert linked('requests',stage='synced')['syncedAt']==ack['at']
   for method,body in [('requests',None),('command',None),('publish',dict(files=[name[1440]])),('update',dict(file=name[1440],stage='verified',detail='独立隔离测试'))]:
    v=linked(method,'view',body,'role');assert not v.get('ok')and not v.get('requests')
   for w in [1440,390]:
    file=name[w];assert action('publish',w,file)['queued']
    assert linked('publish',body=dict(files=[file]),stage='repeat')['dedup']
    snapshot(str(w)+' submitted')
    assert action('update',w,file)['stage']=='verified'
    linked('requests',stage=str(w)+' reviewed before new sync')
    assert snapshot(str(w)+' reviewed')['files'][file]['status']==['verified']
   pending=snapshot('before restart')
  with fixed.server(root,setup)as port:
   base='http://127.0.0.1:'+str(port)
   assert snapshot('restart')['commands']==pending['commands']and len(pending['commands'])==2
   linked('command',stage='restart');linked('requests',stage='restart')
   for w in [1440,390]:assert linked('publish',body=dict(files=[name[w]]),stage='after restart replay')['dedup']
   linked('sync-box',body=dict(requests=[dict(file=z['file'],status='verified')for z in items]),stage='reviewed status sync')
   assert all(z['status']=='verified'for z in linked('requests',stage='after sync')['requests'])
   for w in [1440,390]:assert not linked('publish',body=dict(files=[name[w]]),stage='not pending')['ok']
   assert snapshot('complete')['commands']==pending['commands'];out['done']=True
 finally:b.close();out['end']=now();save('local.json',out)
