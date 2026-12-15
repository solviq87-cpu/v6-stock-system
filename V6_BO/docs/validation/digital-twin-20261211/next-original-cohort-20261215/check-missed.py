"""Independent row arithmetic for the retained public receipts. Print aggregates only."""
import hashlib
import json
import sys
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from statistics import median

base = Path(__file__).resolve().parent
out = json.loads((base / 'missed-study.json').read_bytes())
files = {}
for name, expected in out['inputs'].items():
    raw = (Path(sys.argv[1]) / name).read_bytes()
    assert hashlib.sha256(raw).hexdigest() == expected
    files[name] = json.loads(raw)
calendar = (base.parents[3] / 'config/research-calendar-2026.json').read_bytes()
assert hashlib.sha256(calendar).hexdigest() == out['calendar']
sessions = sorted(s['date'] for s in json.loads(calendar)['sessions'] if s['open'])
history = files['learn-missed-seals.json']['days']
auction = files['auction-log.json']
assert len(auction) == len(set((r['date'],r['code']) for r in auction)) == 743
assert not any('auctionSignalEvidence' in r for r in auction)
assert sum(d['rows'] for d in out['days']) == len(history) == 45
assert Counter(r['day'] for r in history) == {d['day'].replace('-',''): d['rows'] for d in out['days']}
for d in out['days']:
    rows = [r for r in history if r['day'] == d['day'].replace('-','')]
    assert d['open'] == (d['day'] in sessions)
    assert d['sharedMisses'] == len(set.intersection(*(set(r['missList']) for r in rows)))
    assert d['distinctBodies'] == len({json.dumps(r, sort_keys=True) for r in rows})
    assert all(r['missed']==len(set(r['missList']))==len(r['missList']) and
               r['missed']+r['discovered']==r['sealed'] for r in rows)
    assert sorted((v['copies'],v['sealed'],v['discovered'],v['missed']) for v in d['versions']) == sorted(
        (n,t,k,len(m)) for (t,k,m),n in Counter((r['sealed'],r['discovered'],frozenset(r['missList'])) for r in rows).items())
store = files['close-review-limit-pools.json']
assert not store['rejected']
limits = {p['tradeDate']: {r['symbol']:r['consecutiveLimits'] for r in p['records']} for p in store['pools']}
for d in out['dates']:
    s = files['close-review-'+d['day']+'.json']['sealed']
    mapped = {r['symbol']:r['consecutiveLimits'] for r in s['records']}
    assert limits.setdefault(d['day'],mapped)==mapped
misses, strong_codes = Counter(),Counter()
pairs,matched,promotions = Counter(),Counter(),0
for d in out['dates']:
    day = d['day']
    short = day.replace('-','')
    report = files['close-review-'+day+'.json']
    assert report['day']==day and day in sessions
    assert datetime.fromtimestamp(report['receivedAt']/1000, timezone.utc).isoformat(timespec='milliseconds').replace('+00:00','Z')==d['reportReceivedAt']
    sealed,broken=[{r['symbol'] for r in report[k]['records']} for k in ['sealed','broken']]
    assert not sealed & broken
    for kind,codes in [('sealed',sealed),('broken',broken)]:
        pool=report[kind]
        assert pool['complete'] and not pool['partial'] and not pool['invalidCount']
        assert pool['dateMatched'] and pool['tradeDate']==day and pool['source']=='eastmoney'
        assert len(codes)==len(pool['records'])==pool['totalCount']==pool['fetchedCount']==d['closePools'][kind]
    versions = {frozenset(r['missList']) for r in history if r['day']==short}
    assert len(versions)==1
    m = versions.pop()
    def match(codes):
        return dict(total=len(codes),sealed=len(codes & sealed),broken=len(codes & broken),
                    unmatched=len(codes-sealed-broken))
    assert d['matchedMisses']==match(m)
    assert d['firstSealBefore093600']==sum(int(r['firstSealTime'])<93600 for r in report['sealed']['records'] if r['symbol'] in m)
    assert d['multipleBoards']==sum(limits[day][c]>=2 for c in m & sealed)
    if day.startswith('2026-11'):
        scores = {r['code']: r['score'] for r in auction if r['date']==short and 'tier' not in r}
        sub={r['code'] for r in auction if r['date']==short and r.get('tier')=='sub'}
        strong_codes.update(scores.keys())
        a=d['auction']
        assert a['strong']==match(set(scores)) and a['sub']==match(sub)
        assert a['strongInMissList']==len(m & scores.keys()) and a['subInMissList']==len(m & sub)
        good=[scores[c] for c in sealed & scores.keys()]
        bad=[scores[c] for c in broken & scores.keys()]
        assert a['scoreMedianSealed']==median(good) and a['scoreMedianBroken']==median(bad)
        ranks=Counter((x>y)-(x<y) for x in good for y in bad)
        comp=a['matchedScoreComparison']
        for direction,name in [(1,'higherSealed'),(0,'tied'),(-1,'higherBroken')]:
            assert ranks[direction]==comp[name]
        pairs.update(ranks)
    else:
        misses.update(m)
        matched.update(match(m))
        nxt=sessions[sessions.index(day)+1]
        p=d['nextSession']
        assert p['day']==nxt and p['eligible']==len(m & sealed)
        assert p['promoted']==sum(limits[nxt].get(c)==limits[day][c]+1 for c in m & sealed)
        promotions+=p['promoted']
assert out['matchedDaysStrongRows']==sum(strong_codes.values()) and out['matchedDaysStrongSymbols']==len(strong_codes)
assert out['decemberRecurrence']==dict(securityDays=sum(misses.values()),symbols=len(misses),
                                     countsByAppearances=[list(misses.values()).count(i) for i in [1,2,3]])
print('Verified',len(files),'private file commitments,',len(history),'records,',len(auction),'auction rows.')
print('Same-day paired ranks (sealed higher / broken higher / tied):',pairs[1],pairs[-1],pairs[0])
print('December reported misses / sealed / broken / next-day promotions:',matched['total'],matched['sealed'],matched['broken'],promotions)
