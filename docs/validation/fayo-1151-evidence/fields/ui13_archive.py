"""Verify UI13 historic coverage, owner-only CI and reproduced device receipts; no market collection."""
import csv,hashlib,json,os,subprocess,sys,zipfile
from pathlib import Path
out=Path(__file__).parent/'evidence'
sha=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest()
read=lambda p:json.loads(Path(p).read_text())
D=Path('docs/validation/fayo-1151-browser/review-4d7a387a/ui13')
h=read(D/'checks.json')
ledger=Path('docs/validation/fayo-168-20261217/items.csv')
assert h['id']=='UI13' and sha(ledger)=='bd68728d1c8e5417399e399955f858cfad07fa5e4f37f2b07c5bd954fc130472'
idx={r['编号']:r['独立验收对象'] for r in csv.DictReader(ledger.open(encoding='utf-8-sig'))}
n=0;ks=set()
for cell in h['positions']:
 for k,v in cell['positions']:
  t=idx[k];assert cell['card'] in t and cell['path'] in t and v in t
  n+=1;ks.add(k)
assert (n,len(ks),len(h['positions']))==(118,87,27)
available={k:s for k,s in h['source'].items() if (D/k).exists()}
assert set(available)=={'templates.json','watch.json'}
for k,s in available.items():assert sha(D/k)==s
archive={}
for f,s in h['evidence'].items():
 assert sha(f)==s
 archive[Path(f).stem.removeprefix('fayo-1149-')]=read(f)
def both(rows,*flags):
 assert {r['width'] for r in rows}=={1440,390} and all(all(r[f] for f in flags) for r in rows)
assert len(archive)==17
both(archive['checks']['checks'],'channelInterruption','holdingVersions')
p=archive['pool-actions'];assert p['viewDenied']==['GET','POST'] and p['editorRecomputeDisabled'] and p['badSelectors']==p['readsAfterRejection']==4 and p['archivePostRejected'] and p['publishedPostRejected'] and not p['pushAllCalls']
for name in ('pool-reconnect','wash-reconnect'):
 r=archive[name];assert r['archivesUnchanged'] and not r['pushCalls']
 rows=[x for x in r['rows'] if x['role']=='edit'];assert rows and all(x['offline'] and x['sameQuery'] and x['noStore'] and x['post']=='rejected-5-and-recovered' for x in rows)
p=archive['password236'];assert p['viewerDisabled'];both(p['views'],'editorUnchanged','navigationCleared')
p=archive['recovery-ui'];both(p['recovery']['pages'],'wrongRejected','ticketMatched','resetMatched','replayRejected','masked','privateFieldsAbsent','localOnly');both(p['bind']['pages'],'changed','wrongRejected','cancelled','masked')
p=archive['recovery-fields'];both(p['views'],'privateFieldsAbsent');assert all(len(x['rejected'])==10 and not x['resetRequests'] for x in p['views'])
p=archive['bind-recovery'];assert not p['ownershipVerified'] and all(p[x] for x in 'localOnly revokedDenied wrongSessionDenied originalPreserved failedCodeDenied rotatedCodeDenied confirmedOnce restarted'.split())
p=archive['pending-permissions'];assert len(p['denied'])==4 and p['unchanged'] and len(p['invalid'])==3 and not p['notifications']
p=archive['pending-fields'];assert p['staleApplicationRejected'] and p['anonymousAndViewerDenied']
both(archive['device251']['views'],'cancelNoWrite','readBack','pendingRecovered','staleActionsCleared')
both(archive['grant238']['views'],'secondRejected')
p=[x for x in archive['template-entry']['results'] if x['role']=='edit'];assert p and all(x['save']==x['read']==1 and x['delete']==2 and not x['activeAfter'] for x in p)
p=archive['session226']['views'];both(p,'saved','duplicate','expired','manualReread');assert all(x['calls']==['POST','GET'] for x in p)
assert [x['items'] for x in archive['watch-recovery']['checks']]==[20,19,18]
p=[x for x in archive['radar-receiver-recovery']['receiver']['rows'] if x['role']=='edit'];assert p and all(x['staleStatus']==409 and x['malformedAckRejected'] and x['lateArchiveIgnored'] for x in p)
assert archive['receiver-fields']['recovered']
assert sha(sys.argv[1])=='857dbe5fbf56c0c296fd816e77437fa37a871e35d0227b1923e081ece14554f6'
candidate='7b30a02ad046ec3361b21680e548c22ad793abe3'
with zipfile.ZipFile(sys.argv[1]) as z:
 identity=json.loads(z.read('identity-browser.json'))
 tree=subprocess.check_output(['git','rev-parse',candidate+'^{tree}'],text=True).strip()
 assert identity['sourceTree']==tree
 item,=[r for r in json.loads(z.read('executions-browser.json')) if 'scripts/fayo-owner-private-browser-check.js' in r['args']]
 assert item['exitCode']==0 and not item['failure']
 log=z.read(item['log'])
 assert log.count(b'PASS')==12
 (out/'ui13-owner.log').write_bytes(log)
a=read(out/'ui13-current.json');b=read(out/'ui13-watch.json');assert a['base']==b['source']
both(a['views'],'replayedSaveDidNotRestore');both(b['views'],'crossDeviceEqual','fileEqual')
assert all(x['changedContent']==422 and len(x['writes'])==2 and all(w['oldRole']==403 and w['replyDropped'] and w['serverResponse']==200 and w['otherDeviceEqual'] and w['replayRevision']==w['actual']==w['expectedRevision']+1 and w['doubleActivationRequests']==1 for w in x['writes']) for x in a['views'])
assert all(len(x['writes'])==3 and all(w['oldRole']==403 and w['status']==200 and w['receiptDropped'] and w['doubleActivationPOST']==1 and w['replayStatus']==(409 if 'receiver' in w['path'] else 200) for w in x['writes']) for x in b['views'])
both(a['restart'],'removed');both(b['afterRestart'],'watch')
assert all(not x['active'] and len(x['removed'])==2 for x in a['restart']) and all(len(x['watch'])==x['receiverRevision']==2 for x in b['afterRestart'])
result=dict(id='UI13',condition=h['condition'],ledgerSha256=sha(ledger),positions=n,uniqueFields=len(ks),cardPathGroups=len(h['positions']),historicScope='Field map includes shared, read and denied positions. Superseded access roles not re-enabled. No real delivery.',historicRawFiles=available,ledger='fayo-168-20261217 items.csv, independent of historic export',historicReceipts=h['evidence'],reviewFile=str(D/'checks.json'),ownerCI=dict(artifact=18019385516,run=52214672074,artifactSha256=sha(sys.argv[1]),candidate=candidate,tree=tree,execution=item,passChecks=12),current=dict(sha=a['base'],widths=[1440,390],templatePosts=4,watchAndReceiverPosts=6,droppedAcknowledgements=10,retriesWithNoExtraMutation=10,retiredRole403=10,postRestartVerified=True))
(out/'ui13-archive.json').write_text(json.dumps(result,indent=2,ensure_ascii=False)+'\n')
