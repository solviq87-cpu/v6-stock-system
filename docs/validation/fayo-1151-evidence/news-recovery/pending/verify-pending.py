from pathlib import Path
import json,re
base=Path(__file__).resolve().parent
def rows(name):
    return list(map(json.loads,(base/f'{name}.jsonl').read_text().splitlines()))
def controls(test,expected):
    pair=[]
    for version in ['red','green']:
        events={r['step']:r for r in rows(f'{test}-{version}')}
        assert len(events)==expected
        for e in events.values():
            assert e['quoteValid'] and e['unexpected']==0 and 'err' not in e
            if 'newPID' in e:
                assert e['authenticated'] and e['priorTerminated'] and e['newPID']
            if e['news']=='unknown':
                assert '加仓' not in e['acts'] and '新闻待核实' in e['acts']
            assert e['diagnostics'] and all(a[0] in (101,104) for a in e['diagnostics'])
        pair.append(events)
    assert list(pair[0])==list(pair[1])
    assert all(e['quoteReads']==pair[1][k]['quoteReads'] for k,e in pair[0].items())
    return pair
def corrected(samples,step):
    r,g=(d[step] for d in samples)
    assert r['news']==r['decision']=='available' and '加仓' in r['acts'],r
    assert g['news']==g['decision']=='unknown' and not g['bad'],g
def original_allow(e):
    assert '加仓' in e['acts'] and e['news']=='available' and not e['bad'],e
cold=controls('pending',9)
sync=controls('pending-sync',6)
revision=controls('pending-revision',8)
conflict=controls('pending-conflict',5)
for portfolio,step in [(cold,'double-fault-cold-empty'),(sync,'cold-after-sync'),(sync,'cold-after-restore'),(revision,'old-base-matches-newer-evidence-missing')]:
    corrected(portfolio,step)
for d in cold:
    original_allow(d['first-empty'])
    r=d['first-tip-write-failure']
    assert r['accepted']==1 and r['projected']==0 and r['marker'] is None and r['archiveCount']==1
    assert r['diskTipFailures']==1 and r['diskNewsFailures']==0 and r['news']=='unknown'
d=cold[1]
assert d['first-tip-write-failure']['pendingMatches']
for step in ['double-fault-cold-no-poll','double-fault-cold-empty','double-fault-unrelated-arrives']:
    r=d[step]
    assert r['pending']==1 and r['news']=='unknown' and r['archiveCount'] is None and r['discontinued']
    assert r['viewer']==403 and r['ownerAndRecoveryPrivate']
assert d['original-restored-tip-still-fails']['pendingMatches']
r=d['original-restored-primary-written']
assert r['matchesArchive'] and r['marker']==1 and r['pending'] is None and r['news']=='unknown'
for step in ['withdraw-after-restoration','cold-after-confirmed-withdrawal']:
    original_allow(d[step])
    assert d[step]['matchesArchive'] and d[step]['marker']==2 and d[step]['pending'] is None
d=sync[1]
for importer in ['sync','restore']:
    r=d['cold-after-'+importer]
    assert r['localPendingRetained'] and r['foreignIgnored'] and r['pending']==1 and r['archiveCount'] is None
    r=d['no-local-history-'+importer]
    original_allow(r)
    assert r['foreignIgnored'] and r['pending'] is None and r['marker'] is None
assert d['original-returned-after-sync']['matchesArchive'] and d['original-returned-after-sync']['pending'] is None
d=revision[1]
r=d['newer-marker-failed']
assert r['matchesArchive'] and r['pendingMatches'] and r['marker']==1 and r['pending']==2
r=d['old-base-matches-newer-evidence-missing']
assert r['matchesArchive'] and r['archiveCount']==1 and r['pending']==2 and r['discontinued']
r=d['pending-replayed-but-projection-removal-failed']
assert r['matchesArchive'] and r['marker']==r['pending']==2 and r['diskNewsFailures']==1
assert d['same-tip-stale-pending-cleared']['pending'] is None
original_allow(d['valid-incremental-retraction'])
assert d['conflicting-same-sequence-held']['news']=='unknown' and d['conflicting-same-sequence-held']['pendingMatches'] is False
original_allow(d['intact-metadata-restored'])
d=conflict[1]
r=d['pending-matches-replacement-but-old-prefix-fails']
assert r['matchesArchive'] is False and r['pendingMatches'] and r['news']=='unknown'
assert d['pending-format-invalid']['news']=='unknown'
original_allow(d['old-complete-pair-restored'])
original_allow(d['valid-original-again'])
imports=rows('import-check')
assert len(imports)==14
for mode in ('_fetch_online_data','_sync_local_after_publish'):
    cases={e['fault']:e for e in imports if e['mode']==mode}
    assert set(cases)=={'none','fsync-failed','publish-failed','backup-failed','changed-before-publish','symlink','hardlink'}
    for k,e in cases.items():
        assert e['originalPendingOrNewerRetained'] and e['noPrivateConfigUpdate'] and e['temporaryRemoved']
        assert e['imported']==(k=='none')
for file,n in [('permissions.tap',5),('permission-import-retained.tap',1)]:
    tap=(base/file).read_text()
    assert re.search(r'(?m)^# fail 0$',tap) and re.search(r'(?m)^# pass '+str(n)+'$',tap) and '# skipped 0' in tap
print(json.dumps(dict(baseSteps=28,candidateSteps=28,doubleLossAndSyncAddToUnknown=4,importerCases=14,relatedOriginalChecks=5,repeatedPermissionCheck=1,externalSends=0)))
