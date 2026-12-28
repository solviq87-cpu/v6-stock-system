"""Map observed failures of historical fixtures against the original and current runs. Never reruns or replaces either suite."""
from pathlib import Path
import json,zipfile,sys,hashlib,re,collections
from view import errs
d=Path(__file__).parent
logs=Path(sys.argv[1])
with zipfile.ZipFile(logs) as z:
 f=next(n for n in z.namelist() if n.startswith('verify/20'))
 b=z.read(f)
 rows=re.findall(r'(?m)^\S+Z (not )?ok (\d+) - (.*)$',b.decode('utf-8-sig'))
names=collections.defaultdict(list)
for fail,i,t in rows:names[t.strip()].append((int(i),bool(fail)))
def text(p):return (d/p).read_text()
def sha(f):return hashlib.file_digest(f.open('rb'),'sha256').hexdigest()
def counts(p):
 return {k:int(n)for k,n in re.findall(r'(?m)^# (tests|pass|fail|skipped|cancelled) (\d+)$',text(p))}
result={'tested':json.loads(text('details.json'))['refs'],'job':'https://github.com/solviq87-cpu/v6-stock-system/actions/runs/52254453469','path':f,'memberSha256':hashlib.sha256(b).hexdigest(),'logSha256':sha(logs),'sourceFiles':text('removed-tests.txt').splitlines(),'rounds':{p:dict(hash=sha(d/p),**counts(p)) for p in ('src.tap','replay-src.tap','changed.tap')},'note':'The original historical suite initially lacked the repository root package.json. Preserve the failure and a separate replay with the original package manifest. No title match is equivalent to a passed historical fixture. No change to the 44 failures in the current suite.','rows':[]}
original=[*errs('src.tap')];assert len(original)==1 and counts('replay-src.tap')['fail']==0
result['replayedOriginal']={'file':original[0][0],'title':original[0][2]}
for file,i,title,err in errs('changed.tap'):
 assert len(names[title])==1,(i,title)
 n,bad=names[title][0]
 assert not bad
 result['rows'].append(dict(file=file,original=int(i),title=title,current=n,oldFixtureOnCandidate='not ok',currentFixture='ok'))
assert len(result['rows'])==83
(d/'crosscompare.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n')
print(result['rounds'],len(result['rows']))
