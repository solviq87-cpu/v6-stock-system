"""Check the four held originals with Decimal comparisons and pair enumeration."""
import gzip, json, sys
from decimal import Decimal
from hashlib import sha256
from collections import Counter
from datetime import datetime
from pathlib import Path

if not __debug__:
    raise RuntimeError('enable assertions')
folder = Path(__file__).parent
result = json.loads((folder/'result.json').read_bytes(), parse_float=Decimal)
digest = lambda b: sha256(b).hexdigest()
epoch = lambda s: round(datetime.fromisoformat(s).timestamp()*1000)
pct = lambda r: round((r-1)*100, 6)
for study in result['sessions']:
    day, step = study['day'], int(study['period'][0])
    payload = []
    for pin in study['files']:
        raw = (Path(sys.argv[1])/('minute-'+day+'-'+pin['file'])).read_bytes()
        doc = gzip.decompress(raw)
        assert digest(raw)==pin['sha256'] and digest(doc)==pin['decodedSha256']
        # Origin writer emits data last and no extra outer whitespace.
        inner = doc.split(b'"data":',1)[1][:-1]
        assert digest(inner)==pin['payloadSHA']==json.loads(doc)['sha256']
        payload.append(json.loads(inner,parse_float=Decimal))
    link, shard = payload
    assert link['day']==shard['day']==day and link['code']=='603960'
    linked = link['links'][shard['key']]
    rows = shard['rows']
    minute = lambda r: (epoch(r['date']+':00+08:00')-epoch(day+'T00:00:00+08:00'))//60000
    assert [minute(r) for r in rows]==list(range(570+step,691,step))+list(range(780+step,901,step))
    assert len(rows)==study['barCount'] and not study['missingEndpoints']
    assert {r['source'] for r in rows}==set(study['sources'])
    assert {r['rawHash'] for r in rows}==set(study['rawHashClaims'])
    assert {r['knownAt'] for r in rows}==set(map(epoch,study['clockAudit']['rawReceipts']))
    assert linked==epoch(study['clockAudit']['linksKnown'])
    assert all(epoch(day+'T15:00:00+08:00')<r['knownAt']<=linked for r in rows)
    assert study['auctionTiming']['reason']=='invalid-duplicate-or-lookahead-row'
    zero = [r['date'][-5:] for r in rows if r['volume']==0]
    assert len(zero)==study['zeroVolume']
    fresh = [r for r in rows if r['volume']>0]
    splits = [0]+[j for j in range(1,len(fresh)) if minute(fresh[j])-minute(fresh[j-1])!=step]+[len(fresh)]
    chunks = [fresh[a:b] for a,b in zip(splits,splits[1:])]
    assert len(chunks)==len(study['stateSegments'])
    moves, lows, breaks = [], [], []
    for xs,expected in zip(chunks,study['stateSegments']):
        moves.extend((b['close']/a['close'],a['date'][-5:],b['date'][-5:]) for a,b in zip(xs,xs[1:]))
        lows.extend((b['close']/a['high'],a['date'][-5:],b['date'][-5:]) for j,a in enumerate(xs) for b in xs[j+1:])
        directions = [(a['close']<b['close'])-(a['close']>b['close']) for a,b in zip(xs,xs[1:])]
        assert expected['bars']==len(xs)
        if directions:
            assert sum(a!=b for a,b in zip(directions,directions[1:]))==expected['directionTransitions']
            assert sum(a!=b and a==c for a,b,c in zip(directions,directions[1:],directions[2:]))==expected['aba']
            assert sum(a*b==-1 for a,b in zip(directions,directions[1:]))==expected['directUpDownChanges']
        for j,x in enumerate(xs[1:],1):
            ref=max(r['high'] for r in xs[:j])
            if x['close']<=ref:
                continue
            v1,v0=x['volume'],xs[j-1]['volume']
            direction='higher' if v1>v0 else 'lower' if v1<v0 else 'equal'
            outcome='unknown' if j+1==len(xs) else 'failed' if xs[j+1]['close']<=ref else 'held'
            breaks.append((direction,outcome,x['date'][-5:]))
    for expected in study['breakouts']:
        counts=Counter(o for v,o,t in breaks if v==expected['volume'])
        assert sum(counts.values())==expected['count'] and all(counts[k]==expected[k] for k in ('held','failed','unknown'))
    for seq,record in [(moves,study['steps']['worstDown']),(lows,study['maxHighToLaterCloseDrop'])]:
        ratio,a,b=min(seq)
        assert (pct(ratio),a,b)==(record['pct'],record['from'],record['to'])
    assert len(moves)==study['steps']['comparable']
    assert sum(r<1 for r,a,b in moves)==study['steps']['down']==study['response']['partial']
    assert all(not x['count'] and x['medianMs'] is None for x in study['response']['segments'].values())
    seed = chunks[0][0]['close']
    assert next(r['date'][-5:] for r in chunks[0][1:] if r['close']<seed)==study['opening']['firstBelow']
    assert pct(min(r['close'] for r in chunks[0][1:])/seed)==study['opening']['minLaterPct']
    print(day,study['period'],'PASS endpoints',len(rows),'comparable',len(moves),'zero volume',zero,'breakouts',breaks)
