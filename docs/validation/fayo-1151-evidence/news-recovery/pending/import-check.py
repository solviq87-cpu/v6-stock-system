"""Isolated importer fault injection. Never starts publish/restart functions."""
import contextlib,io,json,os,sys,tempfile
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path.cwd()))
import _fetch_online_data as restore, _sync_local_after_publish as sync
assert os.environ['TMPDIR'] and str(Path.cwd()).startswith(os.environ['TMPDIR'])
pending='pendingLocalJournalTip'
hint={'sequence':4,'eventHash':'a'*64}
foreign={'sequence':999,'eventHash':'b'*64}
remote={'goodPushed':['imported'],pending:foreign}
payload={'ok':True,'files':{'news.json':remote,'access.json':{'rejected':1},'config.json':{'rejected':1}}}
for module in (sync,restore):
 for fault in ('none','fsync-failed','publish-failed','backup-failed','changed-before-publish','symlink','hardlink'):
  with tempfile.TemporaryDirectory() as directory:
   directory=Path(directory)
   path=directory/'news.json'
   original=json.dumps({'goodPushed':['original'],pending:hint}).encode()
   newer=json.dumps({'goodPushed':['newer'],pending:{'sequence':5,'eventHash':'e'*64}}).encode()
   beforeConfig=b'{"config":"untouched"}'
   (directory/'config.json').write_bytes(beforeConfig)
   if fault in ('symlink','hardlink'):
    (directory/'foreign').write_bytes(original)
    if fault=='symlink':path.symlink_to(directory/'foreign')
    else:os.link(directory/'foreign',path)
   else:path.write_bytes(original)
   real_fsync=os.fsync
   def sync_data(fd):
    if fault=='fsync-failed':raise OSError('test-only staged fsync failed')
    real_fsync(fd)
   real_replace=os.replace
   def replace(src,target):
    assert Path(src).name.startswith('.news.json-') and Path(src).name.endswith('.tmp')
    assert Path(src).stat().st_mode&0o077==0
    if fault=='backup-failed' and target==str(path)+'.bak':raise OSError('test-only backup write failure')
    if fault=='publish-failed' and target==str(path):raise OSError('test-only projection publish failure')
    real_replace(src,target)
    if fault=='changed-before-publish' and target==str(path)+'.bak':
     fresh=directory/'uptodate'
     fresh.write_bytes(newer)
     real_replace(fresh,path)
   with contextlib.redirect_stdout(io.StringIO()),patch.object(module,'read_sync_export',return_value=payload),patch.object(os,'replace',replace),patch.object(os,'fsync',sync_data):
    if module==sync:
     sync.ROOT=str(directory)
     ok=sync.cover_local('local')==1
    else:
     with patch.dict(os.environ,{'QD_RESTORE_TOKEN':'local'},clear=True),patch.object(sys,'argv',['_fetch_online_data.py','--out',str(directory)]):
      try:ok=restore.main()==0
      except (ValueError,RuntimeError,OSError):ok=False
   assert not (directory/'access.json').exists()
   assert (directory/'config.json').read_bytes()==beforeConfig
   assert ok==(fault=='none')
   if ok:
    assert json.loads(path.read_bytes())=={'goodPushed':['imported'],pending:hint}
    assert (directory/'news.json.bak').read_bytes()==original
   elif fault=='changed-before-publish':assert path.read_bytes()==newer
   else:assert path.read_bytes()==original
   if fault in ('symlink','hardlink'):assert (directory/'foreign').read_bytes()==original
   assert not list(directory.glob('.news.json-*.tmp'))
   print(json.dumps(dict(mode=module.__name__,fault=fault,imported=ok,originalPendingOrNewerRetained=True,noPrivateConfigUpdate=True,temporaryRemoved=True)))
