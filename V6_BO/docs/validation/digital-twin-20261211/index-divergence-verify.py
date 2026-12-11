#!/usr/bin/env python3
"""Independent close arithmetic; exact ratios, Decimal dispersion, no network."""
import gzip
import hashlib
import json
import platform
import resource
import sys
from decimal import Decimal, localcontext
from fractions import Fraction
from pathlib import Path
HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
BASE = ROOT / 'docs/validation/fayo-intelligence-quality-20261130/live-intake'
sha = lambda data: hashlib.sha256(data).hexdigest()

def compact(raw):
    # Preserve original numeric lexemes: JS/Python use different exponent spelling.
    out, quoted, escaped = [], False, False
    for c in raw:
        if quoted:
            out.append(c)
            if escaped: escaped = False
            elif c == '\\': escaped = True
            elif c == '"': quoted = False
        elif c == '"': quoted = True; out.append(c)
        elif not c.isspace(): out.append(c)
    return ''.join(out)

def raw_fields(text):
    decoder, values = json.JSONDecoder(), {}
    i = 0
    while text[i].isspace(): i += 1
    if text[i] != '{': raise ValueError('object expected')
    i += 1
    while True:
        while text[i].isspace(): i += 1
        if text[i] == '}': break
        key, i = decoder.raw_decode(text, i)
        while text[i].isspace(): i += 1
        if text[i] != ':': raise ValueError('colon expected')
        i += 1
        while text[i].isspace(): i += 1
        start = i
        _, i = decoder.raw_decode(text, i)
        values[key] = text[start:i]
        while text[i].isspace(): i += 1
        if text[i] == '}': break
        if text[i] != ',': raise ValueError('comma expected')
        i += 1
    return values

def distribution(values):
    values = sorted(values)
    def type7(p):
        at = (len(values) - 1) * p
        floor = at.numerator // at.denominator
        weight = at - floor
        return values[floor] if floor + 1 == len(values) else values[floor] * (1 - weight) + values[floor + 1] * weight
    mean = sum(values, Fraction(0)) / len(values)
    variance = sum(((v - mean) ** 2 for v in values), Fraction(0)) / len(values)
    with localcontext() as ctx:
        ctx.prec = 60
        sd = (Decimal(variance.numerator) / Decimal(variance.denominator)).sqrt()
    return dict(returnIqrPctPoints=float(type7(Fraction(3, 4)) - type7(Fraction(1, 4))), returnPopulationSdPctPoints=float(sd))

def sign(a, b): return 'up' if a > b else 'down' if a < b else 'flat'
def main():
    # Linux child-only virtual-memory ceiling; Node commands use old-space=512.
    resource.setrlimit(resource.RLIMIT_AS, (512 * 1024 * 1024, 512 * 1024 * 1024))
    result_bytes = (HERE / 'index-divergence-result.json').read_bytes()
    result = json.loads(result_bytes)
    mismatches, errors = [], []
    tolerance = Decimal('0.0000000001')
    def check(label, actual, expected):
        if isinstance(expected, dict) and isinstance(actual, dict):
            if set(actual) != set(expected): mismatches.append(dict(field=label, reason='object keys differ')); return
            for key in expected: check(label + '.' + key, actual[key], expected[key])
        elif isinstance(expected, list) and isinstance(actual, list):
            if len(actual) != len(expected): mismatches.append(dict(field=label, reason='length differs')); return
            for i, value in enumerate(expected): check(label + f'[{i}]', actual[i], value)
        elif isinstance(expected, (float, Fraction, Decimal)) and not isinstance(expected, bool):
            a = Decimal(str(actual)); e = Decimal(expected.numerator) / Decimal(expected.denominator) if isinstance(expected, Fraction) else Decimal(str(expected))
            delta = abs(a - e); errors.append(delta)
            if delta > tolerance: mismatches.append(dict(field=label, actual=actual, expected=str(e), absoluteDifference=str(delta)))
        elif actual != expected: mismatches.append(dict(field=label, actual=actual, expected=expected))
    for item in result['source']['sourceFiles']:
        source_bytes = (ROOT / item['path']).read_bytes()
        check('sourceHash:' + item['path'], sha(source_bytes), item['sha256'])
        if 'uncompressedSha256' in item: check('archiveUncompressedHash', sha(gzip.decompress(source_bytes)), item['uncompressedSha256'])
    raw = gzip.decompress((BASE / 'archive/000001.json.gz').read_bytes())
    event = json.loads(raw, parse_float=Decimal)
    data = event['data']; index = data['context']['indices']
    check('eventIdentity', event['hash'], result['source']['archiveRunId'])
    check('indexOriginalHash', index['rawHash'], result['source']['indices']['sourceRawHash'])
    check('indexFirstKnown', index['retrievedAt'], result['source']['indices']['firstKnownAt'])
    check('stockFirstKnown', data['bars'][0]['knownAt'], result['source']['stock']['firstKnownAt'])
    check('driverIdentity', sha((HERE / 'index-divergence.cjs').read_bytes()), result['method']['driverSha256'])
    check('originalHelperIdentity', sha((ROOT / result['method']['reusedHelper']).read_bytes()), result['method']['helperSha256'])
    fields = raw_fields(result_bytes.decode())
    payload = '{' + ','.join(json.dumps(k) + ':' + compact(fields[k]) for k in ['source', 'sample', 'method', 'computed']) + '}'
    check('resultFingerprint', sha(payload.encode()), result['resultFingerprint'])
    raw_computed = raw_fields(fields['computed'])
    check('derivedPairFingerprint', sha(compact(raw_computed['derivedPairs']).encode()), result['computed']['derivedPairFingerprint'])
    stocks = {b['date']: b for b in data['bars']}
    indices = {r['tradeDate']: r for r in index['records']}
    dates = [d for d in stocks if d in indices]
    check('uniqueCommonDates', dates, sorted(set(dates)))
    check('commonDateCount', len(dates), 120)
    pairs = []
    for previous, current in zip(dates, dates[1:]):
        row = dict(priorDate=previous, date=current)
        for series, key in [('stock', 'close'), ('shanghai', 'shanghaiClose'), ('shenzhen', 'shenzhenClose')]:
            mapping = stocks if series == 'stock' else indices
            a, b = Fraction(mapping[current][key]), Fraction(mapping[previous][key])
            if a <= 0 or b <= 0: raise ValueError('nonpositive close')
            value = (a / b - 1) * 100
            row[series] = dict(priceChangePct=value, sign=sign(a, b))
            if series != 'stock':
                reported = mapping[current].get(series + 'ChangePct')
                row[series]['reportedChangePct'] = Fraction(reported) if reported is not None else None
                row[series]['reportedMinusRecomputedPctPoints'] = Fraction(reported) - value if reported is not None else None
        pairs.append(row)
    check('allDerivedPairs', result['computed']['derivedPairs'], pairs)
    consistency = {}
    for series in ['shanghai', 'shenzhen']:
        rows = [r for r in pairs if r[series]['reportedChangePct'] is not None]
        diffs = sorted(r[series]['reportedMinusRecomputedPctPoints'] for r in rows)
        invalid = [r for r in rows if abs(r[series]['reportedMinusRecomputedPctPoints']) > Fraction('0.01')]
        maximum = max(rows, key=lambda r: abs(r[series]['reportedMinusRecomputedPctPoints']))
        def nearest(p): return diffs[max(0, (p.numerator * len(diffs) + p.denominator - 1) // p.denominator - 1)]
        consistency[series] = dict(state='inconsistent-preserved' if invalid else 'consistent-with-declared-rounding-tolerance' if len(rows) == len(pairs) else 'reported-field-incomplete',
           providedReportedPairs=len(rows), missingReportedPairs=len(pairs)-len(rows),
           signedDifferencePctPointQuantiles=dict(min=diffs[0], p25=nearest(Fraction(1,4)), median=nearest(Fraction(1,2)), p75=nearest(Fraction(3,4)), max=diffs[-1]),
           originalDistributionHelper=distribution(diffs), maxAbsoluteDifferencePctPoints=abs(maximum[series]['reportedMinusRecomputedPctPoints']), maxDifferenceReferenceDate=maximum['date'],
           reportedSignDisagreements=sum(sign(r[series]['reportedChangePct'], 0) != r[series]['sign'] for r in rows),
           violations=[dict(date=r['date'], reported=r[series]['reportedChangePct'], recomputed=r[series]['priceChangePct'], differencePctPoints=r[series]['reportedMinusRecomputedPctPoints']) for r in invalid])
    check('consistency', result['computed']['dataConsistency'], consistency)
    blocked = any(v['violations'] for v in consistency.values())
    if blocked:
        check('blockedStatus', result['computed']['status'], 'blocked-by-index-consistency')
        for key in ['directionSummary', 'directionCells', 'windowPriceChanges', 'sampleExtremes']: check(key, result['computed'][key], None)
    else:
        opposite = lambda a, b: a != 'flat' and b != 'flat' and a != b
        summary = dict(denominator=len(pairs), oppositeIndexDirections=sum(opposite(r['shanghai']['sign'],r['shenzhen']['sign']) for r in pairs),
          bothIndicesUpStockDown=sum(r['shanghai']['sign']=='up' and r['shenzhen']['sign']=='up' and r['stock']['sign']=='down' for r in pairs),
          bothIndicesDownStockUp=sum(r['shanghai']['sign']=='down' and r['shenzhen']['sign']=='down' and r['stock']['sign']=='up' for r in pairs),
          stockOppositeShanghai=sum(opposite(r['stock']['sign'],r['shanghai']['sign']) for r in pairs), stockOppositeShenzhen=sum(opposite(r['stock']['sign'],r['shenzhen']['sign']) for r in pairs),
          allThreeSameDirection=sum(r['stock']['sign']==r['shanghai']['sign']==r['shenzhen']['sign'] for r in pairs), atLeastOneFlat=sum(any(r[k]['sign']=='flat' for k in ['stock','shanghai','shenzhen']) for r in pairs))
        cells = {f'stock:{a}|shanghai:{b}|shenzhen:{c}': 0 for a in ['up','flat','down'] for b in ['up','flat','down'] for c in ['up','flat','down']}
        for row in pairs: cells[f"stock:{row['stock']['sign']}|shanghai:{row['shanghai']['sign']}|shenzhen:{row['shenzhen']['sign']}"] += 1
        windows, extremes = {}, {}
        for series, key, name in [('stock','close','600000'),('shanghai','shanghaiClose','上证指数'),('shenzhen','shenzhenClose','深证成指')]:
            mapping = stocks if series=='stock' else indices
            windows[series] = dict(name=name,from_=dates[0])
            windows[series] = {'name':name,'from':dates[0],'through':dates[-1],'changePct':(Fraction(mapping[dates[-1]][key])/Fraction(mapping[dates[0]][key])-1)*100,'executionCertified':False}
            ordered = sorted(pairs,key=lambda r:(r[series]['priceChangePct'],r['date']))
            extremes[series] = dict(minimum=dict(date=ordered[0]['date'],changePct=ordered[0][series]['priceChangePct']), maximum=dict(date=ordered[-1]['date'],changePct=ordered[-1][series]['priceChangePct']))
        check('directionSummary', result['computed']['directionSummary'], summary)
        check('all27Cells', result['computed']['directionCells'], cells)
        check('windowPrices', result['computed']['windowPriceChanges'], windows)
        check('sampleExtremes', result['computed']['sampleExtremes'], extremes)
    check('all30Fields',[v['field'] for v in result['displayContract']['fields']],list(range(1,31)))
    check('sourceLayer',result['source']['indices']['dataLayer'],'derived-context-not-raw-revalidated')
    check('noExecutionCertification',result['executionCertified'],False)
    receipt = dict(schemaVersion=1,status='matched' if not mismatches else 'mismatch-preserved',resultSha256=sha(result_bytes),resultFingerprint=result['resultFingerprint'],
       independentScriptSha256=sha(Path(__file__).read_bytes()),method='Python standard-library Fraction close ratios/signs; Decimal population dispersion; original JSON numeric lexemes retained for identity hash',python=platform.python_version(),
       checkedAdjacentPairs=len(pairs),checkedSeries=len(pairs)*3,arithmeticTolerancePctPoints=str(tolerance),maxNumericAbsoluteDifferencePctPoints=str(max(errors,default=Decimal(0))),mismatchCount=len(mismatches),mismatches=mismatches,
       originalIndependentIndexPacketAuthenticated=False,sourceAuthentication=False,canTrade=False,canNotify=False)
    (HERE/'index-divergence-independent.json').write_text(json.dumps(receipt,ensure_ascii=False,indent=2)+'\n')
    print(json.dumps(dict(status=receipt['status'],pairs=len(pairs),mismatches=len(mismatches),maxNumericDifference=receipt['maxNumericAbsoluteDifferencePctPoints'])))
    return 0 if not mismatches else 1
if __name__ == '__main__': sys.exit(main())
