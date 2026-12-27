"""Three isolated parameter gates from the already proposed six-file difference. No writes to the candidate."""
from pathlib import Path
import hashlib,sys,subprocess,tempfile,json,socket,shutil,re
repo,market,local,raw,out=map(lambda x:Path(x).resolve(),sys.argv[1:6])
assert not {n for i,n in socket.if_nameindex()}-{'lo'}
assert subprocess.check_output(['git','-C',repo,'rev-parse','HEAD']).decode().strip()=='aa526144453b477752f72deb06c00f3418e3e3d7'
assert not out.is_relative_to(repo)
out.mkdir(exist_ok=True)
me=Path(__file__).resolve().parent
sys.path.insert(0,str(market))
from exchange import table
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def one(g):w=list(g);assert len(w)==1;return w[0]
base=repo/'docs/validation'
first=base/'fayo-product-closure-20261202/exchange-members-20261202.tsv'
x=first.read_text().splitlines()[2905].split('\t')
assert x[:4]==['302132','创业板','中航成飞','2010-08-27']
d=base/'fayo-data-capability-20261211/real-intake-20261212/sources/szse-xlsx.raw.gz'
q=raw/'quotes2026-12-212026-12-25.xlsx'
r=one(t for t in table(d)if t['A股代码']==x[0]);assert r['板块']==x[1] and r['A股简称']==x[2]
a=one(t for t in table(raw/'szroster.xlsx')if t['A股代码']==x[0]);assert a['板块']==x[1] and a['A股简称']==x[2]
bar=one(t for t in table(q)if t['证券代码']==x[0] and t['交易日期']=='2026-12-25')
assert bar['前收']=='52.80' and bar['今收']=='54.10'
docs={f.name:{'hash':sha(f),'row':line}for f,line in [(first,2906),(d,r['line']),(raw/'szroster.xlsx',a['line']),(q,bar['line'])]}
original=market/'fixes/302132.diff'
parts=re.split(r'(?=^--- a/)',original.read_text(),flags=re.M)
names=['public-stock-history.js','public-stock-status-evidence.js','stock-observation-research.js']
chosen=''.join(one(h for h in parts if h.startswith('--- a/V6_BO/src/core/'+f+'\n'))for f in names)
(out/'302132-observation.diff').write_text(chosen)
def check(where):
 return json.loads(subprocess.check_output(['node',me/'observation.cjs',where,local]))
before=check(repo)
with tempfile.TemporaryDirectory() as scratch:
 s=Path(scratch);v=s/'V6_BO';source=repo/'V6_BO'
 for folder in ['src','scripts','config','strategies','public']:shutil.copytree(source/folder,v/folder)
 for pattern in ['*.js','*.cjs','package.json']:
  for f in source.glob(pattern):shutil.copy2(f,v/f.name)
 subprocess.run(['patch','--batch','-p1','-F0','-s'],cwd=s,input=chosen.encode(),check=True)
 after=check(s)
 assert before['actualPacket']==after['actualPacket'] and before['negative']==after['negative']
 assert before['validate']!='accepted' and after['validate']=='accepted'
 assert not before['historyID'] and after['historyID'] and after['history']=={'status':'unknown','rows':0,'targets':['sz302132']}
 assert after['empty']=='empty' and set(after['2026-12-25'])!={'rejected'}
 assert before['2026-12-25']=={'rejected':'A股代码无效'}
 outp=dict(oldPatchHash=sha(original),extractedSubsetSha256=sha(out/'302132-observation.diff'),venue=docs,identity=x[:4],before=before,after=after)
 (out/'302132-observation.json').write_text(json.dumps(outp,ensure_ascii=False,indent=2)+'\n')
