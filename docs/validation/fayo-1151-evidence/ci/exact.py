import sys,zipfile,json,hashlib,csv,re,collections
from pathlib import Path
z=Path(sys.argv[1])
p=Path('docs/validation/fayo-1151-evidence/ci')
def digest(f):return hashlib.sha256(f.read_bytes()).hexdigest()
comp=json.loads((z/'comparison.json').read_text())
meta=json.loads(zipfile.ZipFile(z/'backend.zip').read('full.tap.failure.json'))
log=zipfile.ZipFile(z/'logs.zip')
src=[i for i in log.namelist() if i.startswith('verify/') and i.endswith('Verify source and run tests.txt')]
assert len(src)==1
s=log.read(src[0]).decode('utf-8')
manifest=json.loads((z/'manifests.json').read_text())
prior=list(csv.DictReader(open(p/'cases-7b30.csv',encoding='utf-8-sig')))
key=lambda f,t:(f.split('/')[-1].split(':')[0],t)
prior={key(r['原文件及行号'],r['原题']):r for r in prior}
out=[]
for v in meta['failures']:
 num=str(v['number'])
 start=s.index('not ok '+num+' - '+v['title'])
 block=s[s.rindex('\n',0,start)+1:s.index('\n',s.index('   ...',start))]
 ref=prior.get(key(v['location'],v['title']),{})
 actual=re.search(r'Z +actual: (.+)',block);expected=re.search(r'Z +expected: (.+)',block)
 def clean(k):return k.group(1).strip("'") if k else None
 a,e=clean(actual),clean(expected)
 condition=ref.get('首失败')
 if condition in ['诊断依赖摘要','信号源摘要','服务文件摘要','诊断依赖数量']:
  def val(m):return {'诊断依赖摘要':m['dm']['fingerprint'],'信号源摘要':m['sm']['fingerprint'],'服务文件摘要':m['server'],'诊断依赖数量':str(len(m['dm']['files']))}[condition]
  assert (e,a)==(val(manifest['original']),val(manifest['candidate'])),(num,e,a,condition)
 out.append({'number':v['number'],'file':v['location'].split('/')[-1],'title':v['title'],'contract':condition,'expected':e,'observed':a,'captured':hashlib.sha256(block.encode()).hexdigest(),'wb129':ref.get('WB129'),'orig64':ref.get('原64')})
counts={k:int(v) for k,v in re.findall(r'Z # (tests|pass|fail|cancelled|skipped|todo) (\d+)\s*$',s,re.M)}
assert counts['fail']==len(out)==comp['backend']['failed']
hits=re.findall(r'^(\S+Z ok \d+ - G01/G02 actual HTTP.*)$',s,re.M)
print(counts,len(hits),collections.Counter(x['contract'] for x in out))
summary=dict(sha=comp['candidate'],tree=comp['tree'],logsZipSha=digest(z/'logs.zip'),entry=src[0],TAP=counts,orderToLedger=hits,
 classification=dict(collections.Counter(v['contract'] for v in out)),failures=out,
 reference='181e14e3e1db80d2a77c1abe603303ed328f5272',diagnosticChanges=manifest['dmDiff'],signalsChanges=manifest['smDiff'])
(z/'exact.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2)+'\n')
