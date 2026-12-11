#!/usr/bin/env python3
"""Verify fixed DTL artifact/source identities locally; never run market computations."""
from pathlib import Path
import subprocess,tarfile,io,json,hashlib,datetime
root=Path(__file__).resolve().parents[4];out=Path(__file__).resolve().parent
sha=lambda b:hashlib.sha256(b).hexdigest();base='b25a68e0dd2882d09f3578d4953d33763a7d935d'
raw=subprocess.check_output(['git','archive',base,'V6_BO/src','V6_BO/strategies','V6_BO/myrules.js','V6_BO/bazi.js'],cwd=root)
with tarfile.open(fileobj=io.BytesIO(raw)) as tar:
 files={m.name:tar.extractfile(m).read() for m in tar.getmembers() if m.isfile() and (m.name.endswith(('.js','.cjs','.mjs','.json')))}
rows=[{'path':p,'sha256':sha(b)} for p,b in sorted(files.items())];fingerprint=sha(json.dumps(rows,separators=(',',':'),ensure_ascii=False).encode())
pressure=json.loads((out/'scan-pressure-baseline-summary.json').read_text());assert fingerprint==pressure['plan']['implementation']['fingerprint'];assert len(rows)==pressure['plan']['implementation']['fileCount'];assert sum(map(len,files.values()))==pressure['plan']['implementation']['totalBytes']
capacity=json.loads((out/'capacity-result.json').read_text());contam=json.loads((out/'data-contamination-guarded-result.json').read_text())
for row in contam['implementationFiles']:assert sha(files[row['path']])==row['sha256']
assert sha(files['V6_BO/src/core/execution-risk.js'])==capacity['method']['implementationSha256']
for r in pressure['records']:assert sha((out/r['path']).read_bytes())==r['sha256']
capreceipt=json.loads((out/'capacity-run-receipt.json').read_text())
for p,h in capreceipt['files'].items():assert sha((out/p).read_bytes())==h
for commit,path,expected in [('38b8ec13883fd9f8df035f564a47698254d2c050','capacity-study.cjs',capreceipt['files']['capacity-study.cjs']),('38b8ec13883fd9f8df035f564a47698254d2c050','verify-capacity.py',capreceipt['files']['verify-capacity.py']),('1a72915445ab84f59efc350c660be91cc7c42543','scan-pressure.cjs',pressure['plan']['driverSha256'])]:
 b=subprocess.check_output(['git','show',commit+':V6_BO/docs/validation/digital-twin-20261211/'+path],cwd=root);assert sha(b)==expected
receipt={'schemaVersion':'dtl-version-reconstruction-v1','originalItems':[8,76,77,78],'verifiedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'kind':'source-and-artifact-identity-verification-not-market-computation','sourceBaseCommit':base,'sourceBaseTree':subprocess.check_output(['git','rev-parse',base+'^{tree}'],cwd=root,text=True).strip(),'sourceFiles':len(rows),'sourceBytes':sum(map(len,files.values())),'sourceFingerprint':fingerprint,'sourceList':rows,'checks':{'pressureFullImplementationFingerprintMatches':True,'pressureEightStoredCaseFilesMatch':True,'capacityFiveArtifactHashesMatch':True,'capacityOriginalModelMatches':True,'contaminationFourOriginalImplementationsMatch':True,'capacityStudyAndIndependentVerifierRecoverableFromCommit':'38b8ec13883fd9f8df035f564a47698254d2c050','pressureDriverRecoverableFromCommit':'1a72915445ab84f59efc350c660be91cc7c42543'},'scopeLimits':['source identity, not source factual certification or a rerun','sourceBaseCommit is independently reconstructed; it is not invented as a captured execution HEAD for pressure/contamination','timing and RSS cannot be reproduced exactly across machines','no AI membership required by these local scripts; continued hardware/source/data availability not guaranteed'],'canTrade':False,'canNotify':False,'productionChanged':False}
stored=json.loads((out/'execution-version-receipt.json').read_text())
for key,value in receipt.items():
 if key!='verifiedAt':assert stored[key]==value, 'Stored version evidence differs: '+key
print(json.dumps({'verified':True,'marketComputationsExecuted':0,'sourceFiles':len(rows),'sourceFingerprint':fingerprint,'storedVerificationAt':stored['verifiedAt']},ensure_ascii=False))
