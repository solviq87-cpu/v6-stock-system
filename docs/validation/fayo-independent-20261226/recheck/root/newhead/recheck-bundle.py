"""Run the pinned packager on 522f98ce, then on a disposable report-only rename. No upstream writes."""
from pathlib import Path
import hashlib,json,subprocess as sp,sys,os,runpy,tempfile
head='522f98cebfd7adff52c422fb73255dfe01823e55'
merge='1981076654a1992f390caa404c51e8d94d6540ef'
parent='3e29ad446a3b3f053d8090ed46a85015617723fe'
def call(cwd,*argv,stdin=None,check=True):
    return sp.run(list(map(str,argv)),input=stdin,cwd=cwd,capture_output=True,check=check)
def git(cwd,*args,stdin=None):
    return call(cwd,'git',*args,stdin=stdin).stdout.strip().decode()
def sha(b):
    return hashlib.sha256(b).hexdigest()
repo=Path(sys.argv[1]).resolve()
assert git(repo,'rev-parse','HEAD')==head and not git(repo,'status','--porcelain')
script='V6_BO/scripts/build-complete-engineering-bundle.py'
assert (repo/script).read_bytes()==call(repo,'git','show',merge+':'+script).stdout
c=runpy.run_path(str(repo/script))['check_path']
base='docs/validation/fayo-unified-20261226/proof/risk-radar/'
old=base+'risk/paper.json'
new=base+'risk/paper-ui-receipt.json'
note=base+'README.md'
assert (repo/old).is_file() and not (repo/new).exists()
raw=(repo/old).read_bytes()
assert sha(raw)=='1beb4c30453ca2eeb73bc17f202b17eaeba73ec8383ce44cdfa9bebb5a9578bb'
j=json.loads(raw)
assert j['isolated'] and j['noBroker'] and j['push']==0 and set(j)=={'views','isolated','noBroker','push','replayedClock'}
assert all(not v['errors'] and not v['prevented'] for v in j['views'])
assert [(v['role'],v['width'],v['calls']) for v in j['views']]==[('edit',390,[200,200]),('edit',1280,[200,200]),('view',390,[])]
blob=git(repo,'rev-parse',head+':'+old)
def inspect(src,rev):
    files=call(src,'git','ls-tree','-zr','--name-only',rev).stdout.decode().rstrip('\0').split('\0')
    seen=[]
    for p in files:
        try:c(p)
        except ValueError as e:
            assert p==old and str(e)=='private-path-tracked'
            seen.append(p)
    return dict(tree=git(src,'rev-parse',rev+'^{tree}'),tracked=len(files),refused=seen)
meta={r:inspect(repo,r) for r in (parent,head,merge)}
assert meta[head]==meta[merge] and meta[head]['refused']==[old] and not meta[parent]['refused']
def bundle(root,rev,dest,op):
    return call(repo,sys.executable,'-B',repo/script,op,'--repo',root,'--sha',rev,'--output',dest,check=False)
with tempfile.TemporaryDirectory() as tmp:
    t=Path(tmp)/'isolated'
    t.mkdir()
    dest=Path(tmp)/'full.zip'
    for r in (merge,head):
        fail=bundle(repo,r,dest,'build')
        assert fail.returncode==1 and fail.stderr.strip()==b'complete-engineering-bundle-failed: private-path-tracked'
        assert not dest.exists()
        meta[r]['rejection']=fail.stderr.decode().strip()
    git(t,'init','--quiet')
    objects=Path(git(repo,'rev-parse','--path-format=absolute','--git-common-dir'))/'objects'
    (t/'.git/objects/info/alternates').write_text(str(objects)+'\n')
    assert not git(t,'remote')
    git(t,'read-tree',head)
    git(t,'update-index','--force-remove','--',old)
    git(t,'update-index','--add','--cacheinfo','100644,'+blob+','+new)
    prose=(repo/note).read_bytes()
    assert prose.count(b'paper.json')==1
    edit=prose.replace(b'paper.json',b'paper-ui-receipt.json')
    ref=git(t,'hash-object','-w','--stdin',stdin=edit)
    git(t,'update-index','--cacheinfo','100644,'+ref+','+note)
    tree=git(t,'write-tree')
    rev=git(t,'-c','user.name=Local isolated validation','-c','user.email=validation@example.invalid',
            'commit-tree',tree,'-p',head,'-m','Verify the two-path report-only correction in a disposable repository')
    assert set(git(t,'diff','--no-renames','--name-only',head,rev).splitlines())=={old,new,note}
    assert git(t,'rev-parse',rev+':'+new)==blob
    assert git(t,'rev-parse',rev+':V6_BO')==git(repo,'rev-parse',head+':V6_BO')
    check=inspect(t,rev)
    assert not check['refused'] and check['tracked']==meta[head]['tracked']
    build=bundle(t,rev,dest,'build')
    if build.returncode:raise RuntimeError(build.stderr.decode()[:168])
    verify=bundle(t,rev,dest,'verify')
    assert verify.returncode==0 and build.stdout==verify.stdout
    report=json.loads(verify.stdout)
    del report['output']
    assert report['gitTrackedFiles']==check['tracked'] and report['productionDeployed'] is False
    print(json.dumps(dict(original=meta,guard=sha((repo/script).read_bytes()),originalBlob=blob,
                          beforeAndAfterSHA256=sha(raw),renameTo=new,reference=note,sourceIdentical=True,
                          isolatedCommitNotPushed=rev,localOnly=check,buildMatchesVerify=report,
                          scope="Full source only. Temporary local Git object, no remote, no production or credential data used. Repeating this run creates a new local commit and archive."),ensure_ascii=False,indent=2))
