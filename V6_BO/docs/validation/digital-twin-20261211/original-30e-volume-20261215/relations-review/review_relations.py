import hashlib
import json
import subprocess
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path

REPO = Path('/workspace/original-30e-volume')
OUT = Path(__file__).parent
FROZEN = '0d13825bce361bd7d774f917a9b461e65d0de02f'
BASE = 'V6_BO/docs/validation/digital-twin-20261211/'
CHRONIC = BASE + 'chronic-underwater-20261213/'

def git(*args):
    return subprocess.check_output(['git', '-C', REPO, *args])

def stored(commit, relative):
    return git('show', f'{commit}:{relative}')

def identify(bytes_):
    return hashlib.sha256(bytes_).hexdigest()

def assess_volume_order(dates, relations):
    start = next((i for i, state in enumerate(relations) if state == 'below'), None)
    if start is None:
        return dict(status='unknown-no-below-anchor', anchor=None, date=None, confirmation=None,
                    sessionsFromAnchor=None, crossings=[])
    crossings = []
    for i in range(start + 1, len(dates)):
        if relations[i] == 'below' or relations[i - 1] != 'below':
            continue
        detail = ('unconfirmed-last' if i + 1 == len(dates) else
                  'isolated-then-below' if relations[i + 1] == 'below' else 'confirmed')
        crossings.append(dict(date=dates[i], nextDate=dates[i + 1] if i + 1 < len(dates) else None,
                              outcome=detail, distance=i - start))
    confirmed = next((entry for entry in crossings if entry['outcome'] == 'confirmed'), None)
    if confirmed:
        return dict(status='recovered-observed', anchor=dates[start], date=confirmed['date'],
                    confirmation=confirmed['nextDate'], sessionsFromAnchor=confirmed['distance'], crossings=crossings)
    status = 'crossing-unconfirmed' if relations[-1] != 'below' else 'not-recovered-in-window'
    return dict(status=status, anchor=dates[start], date=None, confirmation=None, sessionsFromAnchor=None,
                crossings=crossings)

plan_path = BASE + 'original-30e-volume-20261215/PLAN.json'
plan_bytes = stored(FROZEN, plan_path)
plan = json.loads(plan_bytes)
for ref in plan['sources']:
    assert identify(stored(FROZEN, 'V6_BO/' + ref['path'])) == ref['sha256'], ref['path']
readout_bytes = stored(FROZEN, CHRONIC + 'readout.json')
assert readout_bytes == stored(plan['sourceReadoutCommit'], CHRONIC + 'readout.json')
assert git('show', '-s', '--format=%cI', plan['sourceReadoutCommit']).decode().strip() == plan['sourceReadoutRecordedByUtc']
readout = json.loads(readout_bytes)
volume_bytes = stored(FROZEN, BASE + 'volume-observation-20261212.json')
volume = json.loads(volume_bytes)
prior_review = json.loads(stored(FROZEN, BASE + 'volume-observation-20261212-review.json'))
older_plan = json.loads(stored(FROZEN, CHRONIC + 'plan.json'))
assert prior_review['projectionSha256'] == identify(volume_bytes) and prior_review['checkedRows'] == 5
assert plan['scope'] == volume['scope']['securities'] == [r['symbol'] for r in volume['rows']]
assert plan['derivedCoverage'] == older_plan['symbols'] == [r['symbol'] for r in readout['cases']]
assert set(plan['scope']) - set(plan['derivedCoverage']) == {'600000'}
assert readout['calculationPlanSha256'] == identify(stored(FROZEN, CHRONIC + 'plan.json'))
execution, independent = readout['execution'], readout['independent']
assert execution['sourceCommit'] == independent['sourceCommit'] == readout['calculationSourceCommit']
assert independent['planSha256'] == readout['calculationPlanSha256']
assert independent['status'] == 'verified' and independent['comparisonCount'] == 37296
assert independent['differences'] == independent['sourceChanges'] == execution['sourceOrInputChanges'] == []
assert execution['finishedAt'] == plan['derivedRunFinishedUtc']
assert execution['effectiveExit'] == 0 and execution['attempts'] == 1 and execution['automaticRetries'] == 0
assert [run['exit'] for run in execution['runs']] == [0, 0]
assert execution['newMarketRequests'] == execution['newPriceLabels'] == execution['old600000Calls'] == 0

days = plan['window']
assert days == sorted(set(days)) and len(days) == 9
known_day = datetime.fromisoformat(execution['finishedAt']).astimezone(timezone(timedelta(hours=8))).date().isoformat()
assert known_day == '2026-12-13'
cases, by_recovery = [], defaultdict(list)
for case in readout['cases']:
    symbol, source = case['symbol'], case['source']
    row = next(row for row in volume['rows'] if row['symbol'] == symbol)
    pin = next(pin for pin in older_plan['inputs'] if pin['symbol'] == symbol)
    assert source['firstKnownAt'] == pin['firstKnownAt'] == row['timeIdentity']['originalIntakeRetrievedAt']
    assert source['rawSha256'] == pin['rawSha256'] == row['identity']['providerRawSha256']
    assert source['inputSha256'] == pin['input']['sha256'] == row['identity']['intakeReceiptFileSha256']
    assert source['labelsSha256'] == pin['labels']['sha256']
    assert source['provider'] == 'tencent' and source['priceBasis'] == 'unadjusted'
    assert source['usagePermission'] == 'private-research permission-pending'
    assert row['units']['volume'] == 'shares' and row['units']['volumeMultiplier'] == 100
    assert row['linkage']['analysisSourceRefs'] == [] and not row['linkage']['directAnalysisToProviderRawHashChainCertified']
    assert row['recentVolumeFieldPresence']['providedDates'] == days
    assert row['recentVolumeFieldPresence']['numericPositiveFieldPresentAtEachProvidedDate']
    rows = case['recentRows']
    assert [r['date'] for r in rows] == days
    assert [r['index'] for r in rows] == list(range(491,500))
    for r in rows:
        assert 'volumeReference' not in r and r['volumeRelation'] in ('below','equal','above')
        assert r['group'].endswith('-volume-' + r['volumeRelation'])
    assert Counter(r['group'] for r in rows) == Counter({k:v for k,v in case['recentSlice']['groupCounts'].items() if v})
    assert case['recentSlice']['terminalState'] == rows[-1]
    labels = [r['volumeRelation'] for r in rows]
    result = assess_volume_order(days, labels)
    if result['date']:
        by_recovery[result['date']].append(symbol)
    cases.append(dict(symbol=symbol, relations=labels, binding=source,
                      counts=dict(Counter(labels)), derivedKnownDay=known_day, **result))

missing = next(row for row in volume['rows'] if row['symbol'] == '600000')
assert missing['savedVolumeShares'] > 0 and missing['absoluteV20Shares'] is None
assert missing['recentVolumeFieldPresence']['numericPositiveFieldPresentAtEachProvidedDate']
review = dict(planCommit=FROZEN, planSha256=identify(plan_bytes), readoutSha256=identify(readout_bytes),
              readoutCommit=plan['sourceReadoutCommit'], reviewedKnownDay=known_day, window=days,
              cases=cases, scope=list(plan['scope']), unknown=[dict(symbol='600000', status='unknown-no-comparable-relation-series',
                 marketDate=missing['marketDate'], originalLastVolumeShares=missing['savedVolumeShares'])],
              order=[dict(date=day, symbols=sorted(symbols)) for day,symbols in sorted(by_recovery.items())],
              counts=dict(knownSymbols=4, unknownSymbols=1, knownRelations=36, expectedScopeRelations=45,
                          recovered=2, notRecovered=1, endpointUnconfirmed=1),
              inheritedReadoutIndependentComparisons=37296, recalculatedOriginalBars=0, recalculatedLabels=0,
              authorConsumerRuns=0, marketRequests=0)
assert sum(case['status']=='recovered-observed' for case in cases)==review['counts']['recovered']
assert sum(case['status']=='not-recovered-in-window' for case in cases)==review['counts']['notRecovered']
assert sum(case['status']=='crossing-unconfirmed' for case in cases)==review['counts']['endpointUnconfirmed']
(OUT / 'independent-relations.json').write_text(json.dumps(review, ensure_ascii=False, indent=2) + '\n')
print(json.dumps({k:review[k] for k in ['reviewedKnownDay','order','counts']}, ensure_ascii=False))

AUTHOR = '3342cbf18de1b78edc6192f1bb8fe1b7ccc67d02'
target = BASE + 'original-30e-volume-20261215/'
author_bytes = stored(AUTHOR, target + 'RESULT.json')
assert identify(author_bytes) == '186e04aa2d4c77016c6f478c6a5db9e3ad45467f54742fbd5a85157e4f0e86e9'
author = json.loads(author_bytes)
assert author['planSha256'] == review['planSha256'] and author['readoutSHA'] == review['readoutSha256']
assert author['driverSha256'] == identify(stored(AUTHOR, target + 'run.cjs'))
assert author['knownAt'] == known_day and author['asOf'] == '2026-12-15'
assert author['declaredSessions'] == days and author['scope'] == plan['scope']
assert author['derivedRunFinishedUtc'] == execution['finishedAt'] and author['sourceReadoutRecordedByUtc'] == plan['sourceReadoutRecordedByUtc']
assert not author['originalPrimaryIndependentVerifiedFlag'] and author['laterIndependent']['status'] == 'verified'
assert author['laterIndependent']['comparisonCount'] == 37296 and author['laterIndependent']['differences'] == []
assert author['usagePermission'] == 'private-research permission-pending'
assert all(author[k] is False for k in ('canTrade','canNotify','canTrain','sourceAuthenticated','historicalDecisionClaim',
                                       'extremeEndEstablished','wholeMarketClaim','acceptanceChanged'))
assert [{'date':row['recoveredDate'],'symbols':row['symbols']} for row in author['order']] == review['order']

def projected_fingerprint(case):
    points = []
    start = days.index(case['anchor'])
    for date, relation in zip(days[start:],case['relations'][start:]):
        points.append([date, known_day, 'chronic-underwater-20261213/readout.json', readout['methodId'],
                       case['symbol'], 'ordinal-comparison-of-daily-shares-to-excluding-current-prior20-mean',
                       {'below':-1,'equal':0,'above':1}[relation], review['readoutSha256']])
    evidence = {'dim':'volume','series':points,'direction':'at-or-above','value':0}
    return identify(json.dumps(evidence, separators=(',',':'), ensure_ascii=False).encode())

transition_labels = {'unconfirmed-last':'right-censored','isolated-then-below':'fell-back','confirmed':'held'}
for item in cases:
    got = next(c for c in author['cases'] if c['symbol'] == item['symbol'])
    assert got['observations'] == [dict(date=d, relation=rel) for d,rel in zip(days,item['relations'])]
    assert got['anchor'] == item['anchor'] and got['confirmation'] == item['confirmation']
    assert got['status'] == got['volume']['status'] == item['status']
    assert got['volume']['recoveredDate'] == item['date'] and got['volume'].get('sessionsFromTrough') == item['sessionsFromAnchor']
    assert got['volume']['threshold'] == {'direction':'at-or-above','value':0}
    assert got['volume']['seriesFingerprint'] == projected_fingerprint(item)
    assert got['crossingRuns'] == [dict(date=x['date'],nextSession=x['nextDate'],outcome=transition_labels[x['outcome']])
                                   for x in item['crossings']]
    assert got['rawSha256'] == item['binding']['rawSha256'] and got['receiptSha256'] == item['binding']['inputSha256']
    assert got['inputFirstKnownAt'] == item['binding']['firstKnownAt']
unknown = next(c for c in author['cases'] if c['symbol'] == '600000')
assert unknown['status'] == 'unknown' and unknown['datesUnavailable'] == days
assert unknown['rawSha256'] == missing['identity']['providerRawSha256']
assert unknown['receiptSha256'] == missing['identity']['intakeReceiptFileSha256']
assert unknown['inputFirstKnownAt'] == missing['timeIdentity']['originalIntakeRetrievedAt']
assert author['counts'] == {'securities':5,'completeSeries':4,'relations':36,'byStatus':{
    'unknown':1,'recovered-observed':2,'not-recovered-in-window':1,'crossing-unconfirmed':1}}
review['authorComparison'] = dict(commit=AUTHOR, sha256=identify(author_bytes), observedRelationsMatched=36,
                                  seriesFingerprintsMatched=4, unresolvedRelations=9, differences=[])
(OUT / 'independent-relations.json').write_text(json.dumps(review, ensure_ascii=False, indent=2) + '\n')
print(json.dumps(review['authorComparison'], ensure_ascii=False))
