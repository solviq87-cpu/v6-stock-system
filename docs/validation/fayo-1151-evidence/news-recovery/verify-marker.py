"""Compare the one-line refill correction and the two distinct intake histories."""
from pathlib import Path
import json
base=Path(__file__).resolve().parent
def read(s):
    rows=list(map(json.loads,(base/(s+'.jsonl')).read_text().splitlines()))
    for r in rows:
        assert r['unexpected']==0 and r['quoteValid'] is True
        if 'priorTerminated' in r:assert r['priorTerminated'] and r['authenticated'] and r['newPID']
    return rows
a,b=[{r['step']:r for r in read('news-marker-'+side)} for side in ('red','green')]
assert a.keys()==b.keys() and len(a)==9
for d in (a,b):
    assert d['verified-first-write']['matchesArchive']
    assert d['read-only-after-delete']['marker'] is None
    assert d['cold-intact-before-poll']['marker'] is None
    assert d['cold-intact-after-poll']['matchesArchive']
p='same-chain-empty-poll'
assert a[p]['marker'] is None and b[p]['matchesArchive'] and b[p]['archiveCount']==1
assert a[p]['digest']==b[p]['digest'] and a[p]['diagnostics']==b[p]['diagnostics']
p='cold-after-empty-refill-without-journal'
assert '加仓' in a[p]['acts'] and a[p]['news']=='available'
assert '加仓' not in b[p]['acts'] and b[p]['news']=='unknown' and b[p]['marker']==1
assert b['same-chain-repair-write-failed']['diskTipFailures']==1
assert b['same-chain-repair-retried']['matchesArchive']
ok,no=[read('news-projection-'+variant) for variant in ('accepted','rejected')]
assert len(ok)==len(no)==2 and ok[0]['accepted']==1 and no[0]['rejected']==1
assert ok[0]['archiveCount']==1 and ok[0]['diskTipFailures']==1
assert no[0]['archiveCount'] is None and no[0]['diskTipFailures']==0
for i in range(2):
    assert ok[i]['digest']==no[i]['digest']
    assert ok[i]['diagnostics']==no[i]['diagnostics'] and not ok[i]['projected'] and not no[i]['projected']
assert ok[1]['acts']==no[1]['acts']==['加仓'] and ok[1]['news']==no[1]['news']=='available'
print(json.dumps({'refill_base_steps':len(a),'refill_patched_steps':len(b),'matched_first_projection_sha256':ok[0]['digest'],
    'both_restored_without_original_or_marker':ok[1]['acts'],'accepted_vs_rejected_distinguishable_from_projection':False},ensure_ascii=False))
