"""Compare both original export paths on the same tracked files, without extracting any data."""
import pathlib,subprocess,sys,json,hashlib
def git(*args):return subprocess.check_output(['git',*args])
head=sys.argv[1]; old='476bc0aec95baccd202f23624f0ee89bc76d7ffd'
def get(sha,name):
 p='V6_BO/scripts/build-'+name+'-bundle.py'
 ns={'__name__':'qa','__file__':p}
 src=git('show',sha+':'+p) if sha else pathlib.Path(p).read_bytes()
 exec(compile(src,p,'exec'),ns)
 return ns
names=git('ls-tree','--full-tree','-rz','--name-only',head).decode('utf-8').strip('\0').split('\0')
def result(sha):
 checked=get(sha,'complete-engineering')['check_path']; selected=get(sha,'windows-host')['selected']
 full=[checked(x) for x in names]
 host=[x for x in names if x.startswith('V6_BO/') and selected(x.split('/',1)[1])]
 def meta(rows):return dict(count=len(rows),sha256=hashlib.sha256(json.dumps(rows,ensure_ascii=False).encode()).hexdigest())
 return dict(full=meta(full),host=meta(host))
out=dict(sha=head,old=old,before=result(old),after=result(head if len(sys.argv)>2 else None))
print(json.dumps(out))
assert out['before']==out['after']
