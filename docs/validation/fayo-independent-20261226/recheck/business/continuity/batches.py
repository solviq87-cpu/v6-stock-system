"""Purely local release mailbox. No executable publisher, real user or external service."""
from pathlib import Path
import json,sys,os,hashlib,shutil,tempfile,secrets
assert __debug__
sys.path.insert(0,str(Path.cwd()/'scripts'))
import verify_external50 as fixed
source=os.getenv('AUDIT_SHA')
assert source=='649386b78cd12f41f0698da6368d01a2973d6f23'
assert 'Outbound sockets disabled' in fixed.TRANSPORT
def H(f):return hashlib.sha256(f.read_bytes()).hexdigest()
with tempfile.TemporaryDirectory() as directory:
 root=Path(directory)
 for n in ('public','src','config','scripts','strategies','server'):shutil.copytree(n,root/n)
 for f in (*Path.cwd().glob('*.js'),Path('package.json')):
  if f.name not in ('_release_publish.js','_post_publish_check.js'):shutil.copyfile(f,root/f.name)
 (root/'fixture.cjs').write_text(fixed.TRANSPORT);(root/'fixture-mode').write_text('reject')
 box=root/'release-box';box.mkdir()
 files=['control-'+x+'.md' for x in 'abc']
 for n in files:(box/n).write_text('- 状态：pending\n')
 key,pwd,fp=[secrets.token_hex(18) for _ in range(3)]
 out=dict(sha=source,serverSHA256=H(root/'server.js'),scope='Disposable mixed selection and independent pending item. No worker.',steps=[])
 with fixed.server(root,key)as port:
  assert fixed.request(port,fixed.LOCK+'setup','POST',dict(password=pwd,role='edit',setupToken=key))[1]['ok']
  t=fixed.request(port,fixed.LOCK+'unlock','POST',dict(role='edit',password=pwd,fp=fp))[1]['deviceToken']
  def call(k,b=None):
   assert k in ('sync-box','command','publish')
   status,body,_=fixed.request(port,'/api/release/'+k,'GET' if b is None else 'POST',b,t)
   assert status==200
   return body
  def sync(*verified):
   rows=[dict(file=n,status='verified' if n in verified else 'pending') for n in files]
   assert call('sync-box',{'requests':rows})['ok']
  sync()
  for part in [files[:2],files[2:]]:assert call('publish',dict(files=part))['queued']
  def saved():return sorted(H(f) for f in (root/'release_command.d').glob('*.json'))
  before=saved();assert len(before)==2
  for label,reviewed in [('both-pending',[]),('first-mixed',[files[0]]),('both-stale',[files[0],files[2]])]:
   sync(*reviewed);c=call('command')
   assert c.get('files') in (files[:2],files[2:],None) and not (root/'release_last.json').exists()
   assert saved()==before
   out['steps'].append(dict(label=label,status=c.get('status'),eligible=c.get('queue'),pending=c.get('pending'),
     offered='pair' if c.get('files')==files[:2] else 'single' if c.get('files')==files[2:] else None))
  assert not fixed.inbox(root)
 out.update(executions=0,externalMessages=0,fileCount=2,unchanged=True)
 print(json.dumps(out,indent=2))
