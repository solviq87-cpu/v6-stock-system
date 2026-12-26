"""Check the original read errors on both layouts with one operator.
In the current candidate this is still the edit account. The check has
no legacy viewing session and cannot certify an owner-only candidate.
Run from a clean V6_BO. Argument is an empty output folder.
"""
from pathlib import Path
import os,sys,subprocess,tempfile,json,hashlib
p=Path('../docs/validation/fayo-unified-20261226/proof/read-errors')
o=Path(sys.argv[1]);o.mkdir(exist_ok=True)
a=(p/'service.cjs').read_text()
b=(p/'probe.py').read_text()
def rep(src,old,new):
 assert src.count(old)==1,old
 return src.replace(old,new)
a=rep(a,',view:f.viewerToken','')
b=rep(b," mobile=role=='view'"," mobile=target=='operator390'")
b=rep(b,"for role in ['edit','view']:check(browser,role)","check(browser,'edit')")
b=b.replace("'只读' if mobile else '编辑'","'编辑'")
with tempfile.TemporaryDirectory() as td:
 d=Path(td);(d/'service.cjs').write_text(a);(d/'probe.py').write_text(b)
 for width in [390,1440]:
  target='operator'+str(width)
  subprocess.run(['node',str(d/'service.cjs'),target],check=True,timeout=180)
  data=json.loads((d/(target+'.json')).read_bytes())
  r=data['roles']['edit']
  assert list(data['roles'])==['edit'] and r['width']==width and len(r['directory'])==40
  assert data['pageSHA']==hashlib.sha256(Path('public/nova/tianshu.html').read_bytes()).hexdigest()
  assert not r['requestsPrevented'] or '/api/test-push' not in str(r['requestsPrevented'])
  data['scope']='Single temporary operator, both original layouts, market errors and reads only. No candidate owner-only guarantee.'
  (o/(target+'.json')).write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n')
