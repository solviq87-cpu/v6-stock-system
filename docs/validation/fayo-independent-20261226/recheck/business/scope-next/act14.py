"""Verify the immutable ACT14 provenance and the 10 inherited controls. No service startup."""
from pathlib import Path
from datetime import date, datetime
import hashlib, json, re, subprocess, sys
assert __debug__
root=Path(sys.argv[1]).resolve()
here=Path(__file__).resolve().parent
def git(*args):return subprocess.check_output(['git','-C',str(root),*args])
def H(b):return hashlib.sha256(b).hexdigest()
def get(key):return json.loads((root/'docs/validation'/key).read_bytes())
def row(key,section):return next(r for r in get(key)[section] if r['id']=='ACT14')
head='3e29ad446a3b3f053d8090ed46a85015617723fe'
assert git('rev-parse','HEAD').decode().strip()==head
dev=row('fayo-1149-development.json','tasks')
ext=row('fayo-1149-external-review.json','rows')
wb=row('fayo-wb129-remaining-106-corrected-20261226.json','items')
assert dev['basis']==ext['action']==wb['existingAchievement'] and '豁免实机' in dev['basis']
assert wb['newClassification']['categories']==['autonomous','naturalWindow'] and wb['newClassification']['ownerOnlyReason'].startswith('无')
assert '仅按真实跨日、休市或周末窗口' in wb['liftMethod']
origin='docs/validation/fayo-1151-browser/weekend-57721583.json'
raw=(root/origin).read_bytes()
recorded='12dc1a96d7c8bb3ac9d13c4a4dea72049991df31'
assert git('show',recorded+':'+origin)==raw
registered=git('show','-s','--format=%cI',recorded).decode().strip()
proof=json.loads(raw)['sat']
prior=proof['sha']
assert prior=='5772158356d591292396e4a06db95ac7338f9374'
s=get('fayo-1151-browser/10584ca5/system-checks.json')
idx=s['weekend']
assert [v for k,v in s['files'].items() if k.endswith('/weekend-57721583.json')]==[H(raw)]
assert idx['inherited']==prior and idx['rawIndex']==proof['indexSha256']
assert proof['records']==idx['originals']==439 and proof['phoneEmulated'] is True and not proof['continuousFridaySession'] and proof['pushCalls']==0
assert row('fayo-1151-browser/10584ca5/per-item.json','items')['proof']==['weekend-57721583.json']
assert date.fromisoformat('2026-12-26').weekday()==5 and date.fromisoformat('2026-12-25').weekday()==4
assert [r['width'] for r in proof['paths']]==[1440,390]
entries=[]
for p in proof['paths']:
 assert p['http']==200 and p['archive']=='2026-12-25' and p['archivedVisible']==len(set(p['codes']))==len(p['codes'])==19
 assert p['livePrices']==0
 for x in [p['before'],p['after']]:
  assert x['day']=='2026-12-26' and x['archiveDay']==p['archive'] and x['trading'] is False
  assert x['active']==0 and x['archived']==19 and x['at'].startswith(x['day']+'T') and x['at'].endswith('+08:00')
 assert datetime.fromisoformat(p['before']['at'])<=datetime.fromisoformat(p['returned'])<=datetime.fromisoformat(p['after']['at'])<=datetime.fromisoformat(registered)
 entries.append({**{k:v for k,v in p.items() if k not in ['role','codes']},'historicalOnly':True,'codesSHA256':H('\n'.join(sorted(p['codes'])).encode())})
assert entries[0]['codesSHA256']==entries[1]['codesSHA256']
sources=['public/nova/app.js','public/nova/client.js','public/nova/pool-receipt.mjs','src/core/market-response-snapshot.js','tests/fayo-client.test.js','tests/market-display-session-evidence.test.js','tests/market-response-snapshot.test.js']
same={}
for file in sources:
 f='V6_BO/'+file
 current=(root/f).read_bytes()
 assert current==git('show',prior+':'+f)==git('show',head+':'+f)
 same[f]=H(current)
m='V6_BO/public/nova/market.js'
def slices(b):
 txt=b.decode()
 return {'historicalPoolStockCard':H(txt[txt.index('function historicalPoolStockCard('):txt.index('function compareReviewThemes(')].encode()),
 'archiveDay':H(txt[txt.index('// Only an explicit server closeSession declares'):txt.index('const outsideSession=')].encode())}
parts=slices((root/m).read_bytes())
assert parts==slices(git('show',prior+':'+m))==slices(git('show',head+':'+m))
changed='V6_BO/src/core/market-display-snapshot.js'
diff=git('diff','-U0',prior,head,'--',changed).decode()
assert 'if(trading&&publication?.published>0)livePool=displayCandidateCaps(state,now)' in diff and 'if(!retained&&livePool' in diff
controls=(here/'controls.txt').read_text().splitlines()
nums=[5424,5425,5426,5427,5431,5432,10156,10159,10398,10399]
assert len(controls)==len(nums)
for n,line in zip(nums,controls):
 pre=f'ok {n} - '
 assert line.startswith(pre) and '#' not in line
 title=line[len(pre):]
 assert sum(title in (root/'V6_BO'/x).read_text() for x in sources[-3:])==1,title
result=dict(id='ACT14',decision='建议通过',formalDelta=0,head=head,source=origin,receiptSHA256=H(raw),
 capturedCommit=recorded,committedAt=registered,executionSHA=prior,indexedBy=s['commit'],rawIndexSHA256=proof['indexSha256'],
 originalsReported=439,rawRowsReconstructed=False,scope=dev['basis'],nextCondition=wb['liftMethod'],
 rawPhoneEmulated=True,continuousFridaySession=False,livePushCalls=0,oldIdentitiesReplayed=False,paths=entries,
 identicalSHA256=same,identicalMarketSlices=parts,otherChanges=['market.js','market-display-snapshot.js'],
 controls=dict(sourceSHA=head,startedAt='2026-12-26T14:14:14Z',file='controls.txt',sha256=H((here/'controls.txt').read_bytes()),selected=len(nums),allPassedClaimed=False))
out=here/'act14.json'
if '--build' in sys.argv:out.write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n')
assert json.loads(out.read_bytes())==result
print('ACT14, 2 archival browser paths, 19 identical Friday codes, zero live, 10 original controls, no physical device, no continuous-session claim')
