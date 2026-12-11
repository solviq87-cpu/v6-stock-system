#!/usr/bin/env python3
"""Private, SHA-bound offline Git objects for original DTL evidence reads.

This is not fetch/history completion: only the committed explicit sparse object
set is imported. Parent links and unrelated trees remain unavailable.
"""
from contextlib import contextmanager
import hashlib,json,os,socket,stat,subprocess,sys,tempfile
from pathlib import Path

ROOT=Path(__file__).resolve().parents[3]
DATA=ROOT/'V6_BO/docs/validation/digital-twin-20261211'
MANIFEST=DATA/'ci-evidence-history.json';PACK=DATA/'ci-evidence-history.pack'
MANIFEST_SHA256='dcb8f7653bd5afdef8dca35a487123f30b6f8b91120d7e20955d962393a24681'

def bounded_regular(path,limit):
    fd=os.open(path,os.O_RDONLY|os.O_NOFOLLOW)
    try:
        st=os.fstat(fd)
        if not stat.S_ISREG(st.st_mode) or st.st_size>limit:raise ValueError('evidence object asset is not a bounded regular file')
        raw=os.read(fd,limit+1)
        after=os.fstat(fd)
        if len(raw)!=st.st_size or (st.st_size,st.st_mtime_ns,st.st_ctime_ns)!=(after.st_size,after.st_mtime_ns,after.st_ctime_ns):raise ValueError('evidence object asset changed during read')
        return raw
    finally:os.close(fd)

def git(root,args,env,input=None):
    p=subprocess.run(['git',*args],cwd=root,env=env,input=input,capture_output=True)
    if p.returncode:raise RuntimeError('offline evidence Git failed: '+p.stderr.decode('utf8','replace').strip())
    return p.stdout

@contextmanager
def evidence_environment(root=ROOT,manifest_path=MANIFEST,pack_path=PACK):
    metadata=bounded_regular(manifest_path,2*1024**2)
    if hashlib.sha256(metadata).hexdigest()!=MANIFEST_SHA256:raise ValueError('evidence object manifest SHA256 mismatch')
    manifest=json.loads(metadata)
    raw=bounded_regular(pack_path,16*1024**2)
    if len(raw)!=manifest['packBytes'] or hashlib.sha256(raw).hexdigest()!=manifest['packSha256']:raise ValueError('evidence object pack SHA256 mismatch')
    if not raw.startswith(b'PACK') or int.from_bytes(raw[4:8],'big') not in [2,3] or int.from_bytes(raw[8:12],'big')!=len(manifest['packedObjectIds']):raise ValueError('evidence object pack header mismatch')
    rows=manifest['requiredObjects'];expected={r['oid']:r for r in rows};packed=set(manifest['packedObjectIds'])
    if len(expected)!=len(rows) or len(packed)!=len(manifest['packedObjectIds']) or packed!=expected.keys():raise ValueError('evidence object inventory is inconsistent')
    for row in rows:
        if len(row['oid'])!=40 or any(c not in '0123456789abcdef' for c in row['oid']) or row['type'] not in ['commit','tree','blob'] or not isinstance(row['bytes'],int) or row['bytes']<0:raise ValueError('invalid fixed Git object identity')
    env=dict(os.environ,GIT_NO_LAZY_FETCH='1',GIT_TERMINAL_PROMPT='0')
    env.pop('GIT_OBJECT_DIRECTORY',None);env.pop('GIT_ALTERNATE_OBJECT_DIRECTORIES',None);env.pop('V6_OPTIONAL_RESEARCH_FILE',None)
    with tempfile.TemporaryDirectory(prefix='fayo-dtl-evidence-objects-') as directory:
        private=Path(directory);private.chmod(0o700);objects=private/'objects';objects.mkdir(mode=0o700)
        isolated=dict(env,GIT_OBJECT_DIRECTORY=str(objects),GIT_ALTERNATE_OBJECT_DIRECTORIES='')
        git(root,['index-pack','--stdin'],isolated,raw)
        indexes=list((objects/'pack').glob('*.idx'))
        if len(indexes)!=1:raise ValueError('unexpected imported pack index count')
        listing=git(root,['verify-pack','-v',str(indexes[0])],isolated).decode().splitlines()
        actual={line.split()[0] for line in listing if len(line.split()[0])==40 and all(c in '0123456789abcdef' for c in line.split()[0])}
        if actual!=packed:raise ValueError('imported pack object inventory differs from manifest')
        # Check packed objects with NO fallback to the checkout or user alternates.
        payload=('\n'.join(sorted(packed))+'\n').encode()
        info=git(root,['cat-file','--batch-check'],isolated,payload).decode().splitlines()
        for oid,line in zip(sorted(packed),info):
            if line!=f"{oid} {expected[oid]['type']} {expected[oid]['bytes']}":raise ValueError('imported Git object type/size mismatch')
        if len(info)!=len(packed):raise ValueError('imported object check incomplete')
        # An empty private primary plus this single verified alternate ensures
        # even a complete local checkout cannot mask a missing evidence object.
        primary=private/'empty-primary';primary.mkdir(mode=0o700)
        ready=dict(env,GIT_OBJECT_DIRECTORY=str(primary),GIT_ALTERNATE_OBJECT_DIRECTORIES=str(objects))
        info=git(root,['cat-file','--batch-check'],ready,('\n'.join(sorted(expected))+'\n').encode()).decode().splitlines()
        if len(info)!=len(expected):raise ValueError('required object check incomplete')
        for oid,line in zip(sorted(expected),info):
            if line!=f"{oid} {expected[oid]['type']} {expected[oid]['bytes']}":raise ValueError('required fixed Git object unavailable: '+oid)
        yield ready

def main():
    # Standalone use cannot accidentally remove the existing network gate.
    with socket.socket() as probe:
        if probe.connect_ex(('127.0.0.1',1))!=101:raise RuntimeError('original kernel network denial is required')
    with evidence_environment() as env:
        p=subprocess.run([sys.executable,str(DATA/'check_acceptance_80.py'),'--check'],cwd=ROOT,env=env)
        return p.returncode
if __name__=='__main__':
    try:raise SystemExit(main())
    except Exception as error:
        print(type(error).__name__+': '+str(error),file=sys.stderr);raise SystemExit(1)
