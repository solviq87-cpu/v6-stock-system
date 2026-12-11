#!/usr/bin/env python3
"""Read-only saved evidence and fixed Git verification; never calls Node."""
from pathlib import Path
import json,gzip,hashlib,subprocess
H=Path(__file__).resolve().parent;R=H.parents[3];sha=lambda b:hashlib.sha256(b).hexdigest()
pub=json.loads((H/'native-positive-pressure-publication.json').read_text())
for name,expected in pub['files'].items():assert sha((H/name).read_bytes())==expected,name
for prefix,tool,exitcode in [('native-positive-pressure','native-positive-pressure.cjs',1),('native-positive-pressure-fixed','native-positive-pressure-fixed.cjs',0)]:
 p=json.loads((H/(prefix+'-plan.json')).read_text());r=json.loads((H/(prefix+'-run-receipt.json')).read_text())
 assert sha((H/tool).read_bytes())==p['toolSha256'];assert r['exitCode']==exitcode and r['timeout'] is False and r['sourceFilesUnchanged'] is True
 for f in p['sourceFiles']:
  raw=subprocess.check_output(['git','show',p['sourceGitCommit']+':'+f['path']],cwd=R);assert sha(raw)==f['sha256']
 for stream in ['stdout','stderr']:
  raw=gzip.decompress((H/(prefix+'-'+stream+'.log.gz')).read_bytes());assert sha(raw)==r[stream+'Sha256']
 if exitcode==1:assert not gzip.decompress((H/(prefix+'-stdout.log.gz')).read_bytes())
x=json.loads(gzip.decompress((H/'native-positive-pressure-fixed-stdout.log.gz').read_bytes()))
assert x['stocks']==sum(x['counts'].values())==5000
assert x['counts']['pass']==5000 and x['counts']['fail']==x['counts']['unknown']==0
assert len(x['conditions'])==14 and all(sum(c[k] for k in ['pass','fail','unknown'])==5000 for c in x['conditions'])
assert x['defaults']['minHits']==6 and not x['thresholdsChanged'] and not x['canTrade'] and not x['canNotify']
a=(H/'native-positive-pressure.cjs').read_text();b=(H/'native-positive-pressure-fixed.cjs').read_text();start='const dates=plan.dates,list=[]';end='const cpu=process.cpuUsage()';assert a[a.index(start):a.index(end)]==b[b.index(start):b.index(end)]
print(json.dumps({'status':'saved-source-and-failed-fixed-evidence-integrity-only','originalExit':1,'fixedExit':0,'fixedSyntheticNativePass':5000,'newNativeScans':0,'productionAdmissionCertified':False}))
