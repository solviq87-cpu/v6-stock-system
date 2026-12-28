"""Cross-check the redacted records only. This verifier cannot open or modify installations."""
from pathlib import Path
import json,re
p=Path(__file__).resolve().parent
read=lambda n:(p/n).read_text()
load=lambda n:json.loads(read(n+'.json'))
rows=lambda n:[json.loads(x) for x in read(n+'.jsonl').splitlines()]
source=read('baseline').strip()
first=rows('initial-probe')
run=rows('offline')
def one(event,items=run):
 [item]=[x for x in items if x.get('event')==event]
 return item
assert load('bundle')['sourceSha']==source==first[0]['sourceSha']==run[-1]['sourceSha']
assert one('isolated')['onlyLoopback'] and one('isolated',first)['onlyLoopback']
assert one('failed',first)['reason']=='TypeError' and run[-1]['code']=='already-stopped'
created=one('test-only-link-witness')['witness'];lost=one('cut')['witness']
assert created['pid']==lost['pid']==one('interrupted',first)['pid']
assert created['at']<=lost['at']<=one('interrupted',first)['at']
assert created['before']['nlink']==1 and created['guard']['nlink']==2
for field in ('dev','ino','mode','size'):assert created['before'][field]==created['guard'][field]
assert one('manual-witness-review')['proof']==created['guard']
assert re.fullmatch(r'access\.json\.init-[a-f0-9-]{36}\.guard',created['generated'])
assert created['generated']==load('review-before')['onlyTemporaryName']==one('manual-witness-review')['temporaryName']
assert load('review-before')['actualIno']==int(created['guard']['ino'])
assert one('manual-witness-review')['at']<=load('review-before')['at']<=one('manual-offline')['at']
ex=one('exclusive')
assert ex['updater']=='updater-busy' and ex['host']=='host-busy' and ex['account']=='ACCOUNT_BUSY'
assert ex['noTransaction'] and ex['stopped'] and ex['paused'] and ex['ready']
neg=one('counterexample')
assert neg['real']==neg['lookalike'] and neg['ordinaryOpenAndFlockBothAccepted'] and neg['identicalName']
assert neg['unrelatedBackupBlocked']==neg['originalBackupBlocked']=='unsafe-backup-entry'
assert not neg['foreignMatchesTestWitness'] and neg['foreignStillPresent']
preserved=one('preserved');offline=one('manual-offline');back=one('unchanged-updater-routines')
assert preserved['entries']==offline['preservedOthers']+1
assert offline['guardInodeUnchanged'] and offline['guardLinks']==1 and offline['unrelatedLinks']==2
assert one('offline-entry')['accountDigest']==offline['accountSha256'] and one('restart')['accountBytesUnchangedBeforeAuth']
assert back['copyTree'] and back['sameTree'] and back['privateManifestsEqual'] and back['accountPresent']
assert not back['installed'] and not back['networkUsed']
ind=load('independent')
assert ind['files']==back['files'] and ind['backupAndRestoreEveryFileMatchedPreservedArchive']
assert ind['storedArchiveDigest']==preserved['archiveSha256'] and ind['onlyOmittedName']=='app/'+created['generated']
assert ind['foreignUntouched'] and ind['sameLogicalAccountAfterNormalAuth'] and ind['originalInodeAfter']==int(created['guard']['ino'])
assert max(ind['observedBytes'],back['occupiedBytes'],preserved['occupiedBytes'])<240000000
inst=[json.loads(l) for l in read('installed-source.json').splitlines()]
assert len(inst)==3 and all(x['installedSha']==source and x['validatedCode'] for x in inst)
assert inst[1]['tree']==inst[2]['tree']==back['treeSha256']
auth=[x for x in run if x.get('event')=='access-check']
assert [i['phase'] for i in auth]==['before-offline','after-offline']
assert all(i['roleAndPrivateHttp']==[['edit',200],[None,403]] and i['deviceCount']==1 for i in auth)
assert [x['paused'] for x in run if x.get('action')=='status']==[False,True,True,True,False]
activity=load('normal-activity')
assert activity['credentialFields']==['devices'] and activity['activeDeviceFields']==['at','ts']
assert sorted(activity['changedPaths'])==sorted(['app/access.json','app/external_data.json','app/news.json','app/ztPool_snapshot.json','run/server.log'])
done=one('completed')
assert done['preservedPrincipalSecretsAndRevocations'] and not any(done[k] for k in ['realUserData','physicalWindows','installedUpgrade','externalDelivery'])
print(json.dumps(dict(source=source,blockedLookalikes=True,operatorObservedFixtureOnly=True,backupAndRestoreFiles=back['files'],privateFiles=back['privateFiles'],preservedDataEntries=offline['preservedOthers'],ownerHttp=200,revokedHttp=403,automatedCleanup=False,upgradeInstalled=False,realMachine=False)))
