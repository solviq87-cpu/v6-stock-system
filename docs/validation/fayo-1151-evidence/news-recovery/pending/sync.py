import contextlib, io, os, sys, json
from pathlib import Path
sys.path.insert(0,str(Path.cwd()))
import _fetch_online_data as restore, _sync_local_after_publish as sync
folder=Path(sys.argv[1]).resolve()
assert folder.parent==Path(os.environ['TMPDIR']).resolve() and folder.name.startswith(('v6-studio-','fresh-source-'))
payload=json.load(sys.stdin)
assert list(payload['files'])==['news.json']
with contextlib.redirect_stdout(io.StringIO()):
 if sys.argv[2]=='sync':
  sync.ROOT=str(folder)
  sync.read_sync_export=lambda *args:payload
  assert sync.cover_local('temporary')==1
 else:
  assert sys.argv[2]=='restore'
  restore.read_sync_export=lambda *args:payload
  os.environ.clear()
  os.environ['QD_RESTORE_TOKEN']='temporary'
  sys.argv=['_fetch_online_data.py','--out',str(folder)]
  assert restore.main()==0
print('imported')
