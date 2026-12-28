"""Check the original and final sector probes without rerunning the server."""
from pathlib import Path
import json
root=Path(__file__).resolve().parent
def cases(*labels):
    return {r['case']:r for label in labels for r in map(json.loads,(root/(label+'.jsonl')).read_text().splitlines())}
before=cases('sector-red','sector-extra-red','sector-cross-red')
after=cases('sector-green')
assert set(before)==set(after)==set((root/'full-conditions').read_text().split()) and len(after)==27
learned=set('warn exit exact dayStart absentName blankName standalone memberExit'.split())
cooling={'memberST','memberBothST','memberNoRoster','default'}
controls=set('plain late unverified missing yesterday priorDay'.split())
for name,b in before.items():
    a=after[name]
    assert a['reads']==b['reads'] and len(a['reads'])==1 and a['selectionQuoteUnchanged']
    for r in (b,a):
        assert r['http']==200 and not r['external'] and r['tickError'] is None and r['sectorErrors']==[]
        assert r['pushMinProb']==(52 if name=='default' else 15)
    assert b['allocated']==(name in learned|controls) and b['cooling']==(name in learned|controls|cooling)
    assert a['allocated']==a['cooling']==(name in controls)
    assert len(a['journal'])==int(name in controls) and len(b['journal'])==int(name in learned|controls)
    if name in learned:
        assert b['journal'][0]['invalid'] is False and b['journal'][0]['evidenceArchiveStatus']=='archived'
        assert not b['admissions'][0]['canRecommend']
    if name in controls:
        assert b['journal']==a['journal'] and b['admissions']==a['admissions']
    else:
        assert not a['admissions'] and not a['gates']
assert after['late']['rosterTime']==after['late']['receivedAt']+1
assert after['exact']['rosterTime']==after['exact']['receivedAt']
assert after['dayStart']['rosterTime']==after['yesterday']['rosterTime']+1
assert not before['vendor']['sourceReview'] and not after['vendor']['sourceReview']
print(json.dumps({'unique_conditions':len(after),'original_invalid_archived':len(learned),'original_cooldown_only':len(cooling),'positive_controls':len(controls),'external_sends':0}))
