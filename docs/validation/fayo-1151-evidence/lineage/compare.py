from pathlib import Path
import json,hashlib,subprocess,sys,csv,io
d=Path(__file__).resolve().parent
check=lambda *args:subprocess.check_output(['git',*args],text=True).rstrip()
cand=check('rev-parse',sys.argv[1])
merge='6ceda93d0739f6c7fca5789bb3528a0d6af97ae9'
y=json.loads(check('show',cand+':docs/validation/fayo-1149-integration211.json'))
o=y['secondParent']
assert check('rev-parse',merge+'^2')==o and check('rev-parse',merge+'^1')==y['firstParent']
assert check('merge-base','--is-ancestor',merge,cand)==''
frozen='docs/validation/fayo-168-20261217/items.csv'
def orig(ref):
 b=check('show',ref+':'+frozen).lstrip('\ufeff')
 x={r['编号']:r['独立验收对象']for r in csv.DictReader(io.StringIO(b))if r['编号'].startswith('FN')}
 assert len(x)==117
 return x
rows=orig(cand)
targets=[o,merge,cand]
p=sorted(sum(y['actions'].values(),[]));assert len(p)==len(set(p))==141
trees={r:{q.split('\t')[1]:q.split(' ')[2].split('\t')[0]for q in check('ls-tree','-r',r).splitlines()}for r in targets}
diff=[]
mapping=[]
for f in p:
 b=[trees[r][f]for r in targets]
 x=dict(path=f,original=b[0],integrated=b[1],actual=b[2],identicalOriginal=b[0]==b[2])
 if f.startswith('V6_BO/tests/') and b[0]!=b[2]:
  n=check('diff','--numstat',o,cand,'--',f).split()
  x.update(additions=int(n[0]),deletions=int(n[1]))
  if x['deletions'] and '.test.' in f:diff.append(f)
 mapping.append(x)
def routes(ref):
 import re
 return set(re.findall(r"""\bp\s*===\s*['"](/api/[^'"]+)['"]""",check('show',ref+':V6_BO/server.js')))
r0,r1=routes(o),routes(cand)
result=json.load(open(d/'result.json'));assert result['original']==o and result['current']==cand and result['merger']==merge
meta={'refs':targets,'source':frozen,'original':o,'integrated':merge,'verifiedTree':check('rev-parse',cand+'^{tree}'),'mergedAncestry':int(check('rev-list','--count',merge+'..'+cand)),'fileChanges':mapping,'origTestsWithDeletions':diff,'identicalOriginalFiles':sum(r['identicalOriginal'] for r in mapping),'retentionExit':int((d/'exit').read_text()),'routesAbsent':sorted(r0-r1),'routesAdded':sorted(r1-r0),'diagnostic':'Strict path retention and equality, not full product signoff.'}
print('original',len(p),'identical',meta['identicalOriginalFiles'],'tests with deletions',len(diff),'routes(-,+)',meta['routesAbsent'],meta['routesAdded'])
assert sorted(r0-r1)==sorted(result['removedComparisons'])
(d/'removed-tests.txt').write_text('\n'.join(diff)+'\n')
(d/'details.json').write_text(json.dumps(meta,ensure_ascii=False,indent=2)+'\n')
