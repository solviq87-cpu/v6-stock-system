import io,hashlib,csv,json,subprocess
from pathlib import Path
d=Path(__file__).parent
orig,merge,head=json.loads((d/'details.json').read_text())['refs']
filename='docs/validation/fayo-168-20261217/items.csv'
def roster(ref):
 x=subprocess.check_output(['git','show',ref+':'+filename])
 declared=[r for r in csv.DictReader(io.StringIO(x.decode('utf-8-sig'))) if r['编号'].startswith('FN')]
 assert len(declared)==len(set(r['编号']for r in declared))==117
 return dict(sha=ref,file=filename,blob=hashlib.sha256(x).hexdigest(),fn={r['编号']:r['独立验收对象'] for r in declared})
a,b=roster(orig),roster(head)
assert a['fn']==b['fn']
x={'reference':a,'current':b,'issuedAt':int(subprocess.check_output(['git','log','-1','--format=%ct',head,'--',filename]))*1000}
(d/'features.json').write_text(json.dumps(x,indent=2,ensure_ascii=False)+'\n')
