#!/usr/bin/env python3
"""Checked public recovery entry: exact original bytes and a brand-new non-symlink private target."""
from pathlib import Path
import argparse,gzip,hashlib,json,os,runpy,stat,sys
HERE=Path(__file__).resolve().parent;ROOT=HERE.parents[3]
PUBLICATION=HERE/'knowledge-archive-baseline-publication.json'
SOURCE=ROOT/'docs/validation/fayo-intelligence-quality-20261130/live-intake/archive/000001.json.gz'
def sha(b):return hashlib.sha256(b).hexdigest()
p=argparse.ArgumentParser(description=__doc__);g=p.add_mutually_exclusive_group(required=True);g.add_argument('--restore-dir',type=Path);g.add_argument('--check',action='store_true');p.add_argument('--run-id',default='baseline');a=p.parse_args()
d=json.loads(PUBLICATION.read_text());b=SOURCE.read_bytes()
assert sha(b)==d['originalArchive']['sha256']=='5466fe090d9829b892fc4a9078f7d003e50319618133cce2bfdebd0187a243f8'
assert sha(gzip.decompress(b))=='2ce5cfad9814314fd90645e54a722dc262308bfabff2c734720a6702b1e40d67'
assert d['rawBytesModified'] is False and len(d['events'])==2
for e in d['events']:
 b=(ROOT/e['compressed']['path']).read_bytes()
 assert sha(b)==e['compressed']['sha256'] and sha(gzip.decompress(b))==e['originalByteSha256']
assert sha((HERE/'knowledge-archive-restore.py').read_bytes())==d['tool']['sha256']
if a.restore_dir:
 t=a.restore_dir
 assert t.is_absolute() and t!=Path(t.anchor) and '\0' not in str(t) and 'public' not in [x.lower() for x in t.parts]
 assert not os.path.lexists(t),'target must be entirely new'
 assert t.parent.is_dir(),'existing parent required; never recursively create or overwrite'
 for parent in [*reversed(t.parent.parents),t.parent]:
  s=parent.lstat();assert stat.S_ISDIR(s.st_mode) and not stat.S_ISLNK(s.st_mode),'symlink/invalid ancestor rejected'
 sys.argv=[str(HERE/'knowledge-archive-restore.py'),'--restore-dir',str(t),'--run-id',a.run_id]
else:sys.argv=[str(HERE/'knowledge-archive-restore.py'),'--check','--run-id',a.run_id]
runpy.run_path(str(HERE/'knowledge-archive-restore.py'),run_name='__main__')
