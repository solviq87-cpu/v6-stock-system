"""Bind earlier checks to exact prior bytes. Any difference explicitly remains unverified by this command."""
from pathlib import Path
import json,hashlib,sys
if not __debug__:raise RuntimeError('Assertions required')
O=Path(__file__).parent
R=Path(sys.argv[1]).resolve()
H=lambda f:hashlib.sha256(f.read_bytes()).hexdigest()
out=dict(pin='aa526144453b477752f72deb06c00f3418e3e3d7',inputs=[],checked=0,equal=0,changes=[],scope='Source-hash continuity only. No browser or original trial registry re-execution.')
for file,key,pattern in [('rollback-before','filesSha','V6_BO/{}'),('r1973/restore','sourceFiles','{}'),('r1973/financial-reader','sourceHashes','V6_BO/src/core/{}.js'),('r1973/flow-before','sourceHashes','V6_BO/{}'),('r1973/fn093','sourceHashes','V6_BO/{}')]:
 s=O.parent/(file+'.json');obj=json.loads(s.read_bytes());e=dict(name=file+'.json',sha256=H(s),group=key,original=obj.get('pin',obj.get('candidate',obj.get('head'))),files={})
 for p,h in obj[key].items():
  f=pattern.format(p);current=H(R/f);out['checked']+=1;e['files'][f]=current
  if h==current:out['equal']+=1
  else:out['changes'].append(dict(file=f,current=current,old=h))
 out['inputs'].append(e)
bound=R/'docs/validation/fayo-1151-browser/learning-restore.json'
out['boundReceipt']=H(bound)
assert out['boundReceipt']==json.loads((O.parent/'r1973/restore.json').read_bytes())['boundReceipt']
print(out['checked'],out['equal'],[x['file'] for x in out['changes']])
(O/'inherit.json').write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n')
