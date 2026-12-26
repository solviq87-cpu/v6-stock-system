"""Offline checks. Optional positional argument is the immutable 3e29ad44 source tree.
This script reads evidence and tracked files only. No browser, credentials or transport.
"""
from pathlib import Path
from collections import Counter
import csv, json, hashlib, os, re, subprocess, sys
assert __debug__
here=Path(__file__).resolve().parents[1]
raw=here/'raw'
def J(name):return json.loads((raw/(name+'.json')).read_bytes())
def H(path):return hashlib.sha256(path.read_bytes()).hexdigest()
def C(path):
 with path.open(encoding='utf-8-sig') as f:return list(csv.DictReader(f))
def isfile(key):return (here/key).is_file()
def check(x,**kv):
 for k,v in kv.items():assert x[k]==v,(k,x[k],v)
rows=C(here/'rows.csv');scope=C(here/'scope.csv')
assert list(rows[0])==['id','decision','evidence','next']
assert list(scope[0])==['id','impact','previous','new_scope','next']
for records,n in ((rows,73),(scope,484)):
 assert len(records)==len({r['id'] for r in records})==n
 assert all(v and v.strip() for r in records for v in r.values())
for r in rows:
 for fn in re.findall(r'\b(?:raw|patches)/[\w./-]+(?:\.jsonl?|\.tap|\.patch)',r['evidence']+' '+r['next'],flags=re.ASCII):assert isfile(fn),fn
assert Counter(r['decision'] for r in rows)=={'建议通过':14,'保留':59}
assert {r['id'] for r in scope if r['impact']=='取消原查看专用能力'}=={'FN060','FD050','FD084'}
assert sum(r['previous'].startswith('已签历史保留') for r in scope)==388
versions=J('versions')['versions']
assert [v['sha'][:8]for v in versions]==['40186199','7e33433a','362a0802','b530f8bf','3e29ad44']
if len(sys.argv)>1:
 repo=Path(sys.argv[1]).resolve()
 latest=versions[-1]
 for f,digest in latest['files'].items():assert H(repo/f)==digest,f
 p=repo/'docs/validation/fayo-unified-20261226'
 opened=C(p/'open.csv');items=C(p/'ids.csv')
 assert len(opened)==276 and sum(r['互斥结论']=='正式签收' for r in items)==953
 required={r['编号'] for r in opened if r['工作包'].split()[0] in ('14','16','18','21','22','29','31') or r['编号'] in ('FN043','STR06','ACT14','SITE01')}
 assert required=={r['id'] for r in rows}
 assert len({r['id']for r in scope}&{r['编号']for r in opened})==96
 subprocess.run(['git','apply','--check',*map(str,sorted((here/'patches').glob('*.patch')))],cwd=repo,check=True,
  env={**{k:v for k,v in os.environ.items() if not k.startswith('GIT_')},'GIT_OPTIONAL_LOCKS':'0'})
for p in raw.rglob('*.json'):
 obj=json.loads(p.read_bytes())
 assert not re.search(r'https?://(?:localhost|127[.]0[.]0[.]1)|/workspace/|open[.]feishu[.]cn/open-apis/bot/v2/hook/|github_pat_',p.read_text())
for p in raw.rglob('*.jsonl'):
 for line in p.read_text().splitlines():assert isinstance(json.loads(line),dict)
taps={}
for p in raw.rglob('*.tap'):
 s=p.read_text(); rec={k:int(v)for k,v in re.findall(r'^# (pass|fail|cancelled|skipped|todo) (\d+)$',s,re.M)}
 assert rec.pop('pass')>0 and not any(rec.values()),p
 taps[p.name]=int(re.search(r'^# pass (\d+)$',s,re.M)[1])
assert len(taps)==12 and taps['manual-patch.tap']==56 and taps['updater.tap']==50
check(J('7e33433a/release'),boots=3,executions=0,externalMessages=0,ok=True)
check(J('paper'),realTrades=0,realExternalMessages=0,externalRequests=[])
check(J('archive'),externalDispatches=0)
check(J('runtime-plan'),transportCalls=0)
for k in ('devices','notifications'):check(J('recovery/'+k),encrypted=True,verified=True,overwriteRefused=True,archiveHeadMatched=True)
check(J('recovery/notifications'),recoveryCalls=0,originalEvents=4)
for k in ('readout','7e33433a/readout'):
 o=J(k);assert o['ok'] and not o['externalRequests'] and not o['serverWrites']
assert {e['mode'] for e in J('7e33433a/crash')['stages'] if e['signal']=='SIGKILL'}=={'before-write', 'after-commit', 'during-write'}
for k in ('b530f8bf/upgrade','b530f8bf/upgrade-patch'):
 o=J(k);assert o['deployments']==0 and len(o['guard'])==8
 assert all('packaging-blocked' not in x['calls'] for x in o['guard'][:-1])
 assert o['guard'][-1]['calls'][-1]=='packaging-blocked'
 assert [(r['name'],r['exit'])for r in o['tests']]==[('normal',0),('scan',1),('strategy',1),('restored',0),('scoring',0)]
ad=J('adjacent');assert len(ad['observations'])==8 and len(ad['ci'])==4 and set(ad['comparison'].values())=={1}
for r in ad['observations']:
 f=raw/r['version']/('operator'+str(r['width'])+'.json');assert H(f)==r['receipt']
 assert list(json.loads(f.read_bytes())['roles'])==['edit']
for r in ad['ci']:check(r['totals'],**{'tests':203,'pass':203,'fail':0})
check(J('3e29ad44/state')['matrix'],pathCount=66,affectedFields=205,cardsWithAffectedFields=18,notifications=0,writes=0)
check(J('362a0802/review456')['ledger'],perSignalWindows=2280,due=2064,notDue=216,independent=0,weightsChanged=False)
check(J('362a0802/late456')['summary'],due=2064,notDue=216,withSupportedEvent=63,otherwiseUnknown=2001,affectedResearchIds=33)
check(J('362a0802/matches109'),n=109,reportRows=2616,hits=476,storePages=275,closePages=275,storeStaleRejected=74,sameDay=75,fullStrategyEngineCases=0)
check(J('362a0802/daily')['checks'],barCount=1620,ohlcSohu=40,ohlcSzse=15,rootSymbolsAvailable=7)
check(J('venue')['summary'],pairs=11622,changed=13,matchedEx=13,szseCloseAndPctAgreed=32)
check(J('limit'),completeMatches=66,openPositive=39,openTotal=223,explicitCauseUnknown=True)
faults={'dayOrder','expired','auction','lunch','subCent','subCentPriceOnly'}
before,after=[{r['id']:r for r in J(k)['cases']} for k in ('orders','orders-patch')]
assert before.keys()==after.keys() and len(before)==13
assert {k for k,a in before.items() if a['filled']!=after[k]['filled']}==faults
for k in faults:
 a=after[k];assert before[k]['filled'] and not a['filled'] and a['priorCash']==a['cash'] and a['priorRevision']==a['revision']
e=J('3e29ad44/execution')
assert len(e['workbooks'])==23 and sum(w['matched'] for w in e['workbooks'])==654
check(e['checks'],ohlcWithSohu=2616,ohlcWithSzse=654,referenceMatchedSzse=654)
check(e['arms']['candidate'],buys=135,sells=132,TPlusOne=132,openPriceMatched=267,alignsLotAndBoardMinimum=267,exDateReferenceChanged=2,limitGateChanged=0)
for name,closed,early in (('limitfix',132,4),('combined',128,0)):
 t=J('3e29ad44/'+name);assert t['overlaidRows']==654 and len(t['negativeRejected'])==12
 x=t['arms']['candidate'];check(x,closedTrades=closed,early=early,proxyVsReferenceSameExceptDiagnostics=True)
 assert {r['code'] for r in x['withReferences']['corrected']}=={'002594','300750'}
 assert not x['withReferences']['verifiedAtOpen']
print(json.dumps(dict(rows=73,recommend=14,retain=59,scope=484,signedReopened=0,versionedSourceCheck=len(sys.argv)>1,
 importedTAPFiles=len(taps),externalSends=0,officialSignoffs=0),ensure_ascii=False))
