#!/usr/bin/env python3
"""Bind existing cache/lifecycle CI and fixed Git sources; no business execution."""
from pathlib import Path
import json,hashlib,subprocess,sys,re
H=Path(__file__).resolve().parent;R=H.parents[3];OUT=H/'cache-lifecycle-inherited.json';BASE='e10ffff165ddfa5db4e9c57930ea8613c149f957'
sha=lambda b:hashlib.sha256(b).hexdigest()
def git(*args):return subprocess.check_output(['git',*args],cwd=R)
def check(x):
 assert x['frozenCommit']==BASE and x['newBusinessOrTestRuns']==0
 for f in x['files']:
  raw=git('show',BASE+':'+f['path']);assert sha(raw)==f['sha256'];assert git('rev-parse',BASE+':'+f['path']).decode().strip()==f['gitBlob']
 for c in x['controls']:
  text=git('show',BASE+':'+c['testPath']).decode();assert c['title'] in text;assert re.fullmatch(r'ok \d+ - '+re.escape(c['title']),c['oldCiLiteral'])
 print(json.dumps({'status':'fixed-Git-and-saved-CI-literal-integrity','oldCiLiteralControls':len(x['controls']),'sourceFiles':len(x['files']),'newBusinessOrTestRuns':0}))
if '--check' in sys.argv:
 check(json.loads(OUT.read_text()));raise SystemExit
passed=Path('/workspace/scratch/e10-main-passed-lines.txt').read_bytes();assert sha(passed)=='912448cf68e2f03721083524a0aa89f815178d67b94b4683f506989bd8bd4d13'
groups=[('V6_BO/tests/research-governance-cache.test.js',['过期、未来、乱序与修改返回对象不能刷新或篡改原证据','same-time governance conflicts remain unavailable until a newer receipt','impossible governance dates and invalidation cannot resurrect older evidence']),('V6_BO/tests/lifecycle-continuity-integrity.test.js',['disjoint rule matches must restart observation instead of confirming a different hypothesis','bridge rule cannot keep a streak alive after the first continuous rule disappeared','omitted security keeps an unavailable historical row and cannot appear as current focus','same rule across sessions still confirms, repeated or stale observations cannot advance'])]
controls=[]
for test,titles in groups:
 raw=git('show',BASE+':'+test).decode()
 for title in titles:
  assert title in raw;matches=[(i,line) for i,line in enumerate(passed.decode().splitlines(),1) if re.fullmatch(r'ok \d+ - '+re.escape(title),line)];assert len(matches)==1
  i,line=matches[0];controls.append({'testPath':test,'title':title,'oldCiLiteral':line,'extractLine':i})
extra='V6_BO/tests/research-cache-audit.test.js';raw=git('show',BASE+':'+extra).decode();line=next(v for v in passed.decode().splitlines() if re.fullmatch(r'ok \d+ - tests/research-cache-audit.test.js',v))
files=[p for p,_ in groups]+[extra,'V6_BO/src/core/research-governance-cache.js','V6_BO/src/core/research-risk-center.js','V6_BO/src/strategy/cached-kline-adapter.js','V6_BO/src/strategy/signal-pool-lifecycle.js']
x={'classification':'existing-local-cache-and-signal-lifecycle-controls-not-new-replay','originalItems':[37,38,53,64,69,72,73],'frozenCommit':BASE,'originalCiJob':'https://github.com/solviq87-cpu/v6-stock-system/actions/runs/48746821447/job/149852928363','oldCiTotal':15331,'passedExtractSha256':sha(passed),'controls':controls,'scriptStyleTest':{'path':extra,'oldFileWrapperPassLine':line,'sourceAssertionEvidence':['cachedAt0/older-than-86400000/future cache rejected','duplicate and future bar dates rejected','cache result verifiedLive false'],'individualAssertionPassLinesCaptured':False},'files':[{'path':p,'gitBlob':git('rev-parse',BASE+':'+p).decode().strip(),'sha256':sha(git('show',BASE+':'+p))} for p in files],'newBusinessOrTestRuns':0,'newMarketStatistics':0,'wholeClausesAccepted':False,'limits':['Seven literal node:test pass lines and one script-wrapper pass are inherited, not eight new tests or independent market samples.','Immutable original e10 CI total is not a current candidate gate.','Governance TTL/order/invalidation and technical observation lifecycle are local consumers, not every formal signal or notification path.','cacheAudit wrapper source contains multiple assertions but individual CI assertion lines were not captured.','No exchange calendar/source authentication, formal strategy decay or real notification delivery is established.']}
with OUT.open('x') as f:json.dump(x,f,ensure_ascii=False,indent=2);f.write('\n')
check(x)
