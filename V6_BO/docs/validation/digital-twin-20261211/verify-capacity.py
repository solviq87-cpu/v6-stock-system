#!/usr/bin/env python3
"""Independent integer-ratio audit from original source files. No Node imports/network."""
import base64
import gzip
import hashlib
import json
import math
import platform
import sys
from fractions import Fraction
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
BASE = ROOT / 'docs/validation/fayo-intelligence-quality-20261130/live-intake'
OUT = HERE / 'capacity-result.json'
sha = lambda raw: hashlib.sha256(raw).hexdigest()
def digest(value):
    return sha(json.dumps(value, ensure_ascii=False, separators=(',', ':')).encode())
def quantiles(values):
    values = sorted(values)
    def at(p):
        rank = (p.numerator * len(values) + p.denominator - 1) // p.denominator
        return values[max(0, rank - 1)]
    return dict(min=values[0], p25=at(Fraction(1, 4)), median=at(Fraction(1, 2)), p75=at(Fraction(3, 4)), max=values[-1])
def series(pairs, volumes, pct, requested, lot):
    out = []
    rate = Fraction(str(pct)) / 100
    for prior, reference in pairs:
        cap = (Fraction(volumes[prior]) * rate // lot) * lot
        allowed = min(requested, int(cap))
        out.append(dict(priorDate=prior, referenceDate=reference, allowedShares=allowed,
                        reason='前日流动性参与率限制' if allowed < requested else None))
    return out

def main():
    raw_result = OUT.read_bytes()
    result = json.loads(raw_result)
    mismatches = []
    def check(label, actual, expected):
        if actual != expected:
            mismatches.append(dict(field=label, actual=actual, expected=expected))
    archive = (BASE / 'archive/000001.json.gz').read_bytes()
    event_bytes = gzip.decompress(archive)
    event = json.loads(event_bytes)
    receipt = json.loads((BASE / 'receipt.json').read_bytes())
    packet = (BASE / 'history-response.json').read_bytes()
    primary = json.loads(packet)['data']['sh600000']['day']
    check('originalPacketHash', sha(packet), receipt['history']['rawHash'])
    for item in result['source']['sourceFiles']:
        check('source:' + item['path'], sha((ROOT / item['path']).read_bytes()), item['sha256'])
        if 'uncompressedSha256' in item:
            check('archiveUncompressed', sha(event_bytes), item['uncompressedSha256'])
    check('modelImplementation', sha((ROOT / result['method']['implementationPath']).read_bytes()), result['method']['implementationSha256'])
    check('studyImplementation', sha((HERE / 'capacity-study.cjs').read_bytes()), result['method']['studySha256'])
    payload_keys = ['protocol', 'source', 'sample', 'method', 'cells', 'baseline', 'sourcePrecisionComparison', 'volumeSourceComparison', 'amountGate']
    check('stableResultFingerprint', digest({key: result[key] for key in payload_keys}), result['resultFingerprint'])
    check('sourceEventIdentity', event['hash'], result['source']['runId'])
    check('sourceFirstKnown', receipt['history']['retrievedAt'], result['source']['firstKnownAt'])
    check('lotUnit', receipt['history']['units']['volume'], 'shares')
    check('rawVolumeMultiplier', receipt['history']['units']['volumeMultiplier'], 100)
    # The raw string -> rational -> shares path does not use the JS normalizer.
    volumes = {}
    dates = []
    for row in primary:
        value = Fraction(row[5]) * 100
        if value.denominator != 1:
            raise ValueError('Raw primary volume is not exact integer shares')
        dates.append(row[0])
        volumes[row[0]] = value.numerator
    check('orderedUniqueDates', dates, sorted(set(dates)))
    bars = event['data']['bars']
    for bar in bars:
        check('archiveVolume:' + bar['date'], bar['volume'], volumes[bar['date']])
        check('unchangedKnowledge:' + bar['date'], bar['knownAt'], result['source']['firstKnownAt'])
    pairs = list(zip(dates[:-1], dates[1:]))
    check('sourceProvidedBars', len(dates), 120)
    check('providedPairs', len(pairs), 119)
    secondary_path = ROOT / 'docs/validation/fayo-strategy-comparison-20261128/source-receipt.json'
    secondary = json.loads(secondary_path.read_bytes())
    secondary_raw = base64.b64decode(secondary['rawEvidence']['data'], validate=True)
    check('secondaryRawHash', sha(secondary_raw), secondary['rawHash'])
    check('secondarySharesUnit', secondary['units']['volume'], 'shares')
    alternate = {}
    for row in json.loads(secondary_raw)['result']['data']:
        value = Fraction(row['volume'])
        if value.denominator != 1:
            raise ValueError('Raw secondary volume is not exact integer shares')
        alternate[row['day']] = value.numerator
    protocol = result['protocol']
    model_rows = 0
    comparison_rows = 0
    for pct in protocol['participationPct']:
        for requested in protocol['requestedShares']:
            primary_series = series(pairs, volumes, pct, requested, protocol['lotSize'])
            allowed = [row['allowedShares'] for row in primary_series]
            expected = dict(participationPct=pct, requestedShares=requested, pairs=len(pairs),
                            fullModelRequests=allowed.count(requested), limitedModelRequests=sum(x < requested for x in allowed),
                            zeroModelCapacity=allowed.count(0), totalAllowedShares=sum(allowed),
                            allowedShareQuantiles=quantiles(allowed), seriesFingerprint=digest(primary_series))
            actual = next(c for c in result['cells'] if c['participationPct'] == pct and c['requestedShares'] == requested)
            check(f'cell:{pct}/{requested}', actual, expected)
            model_rows += len(primary_series)
            second_series = series(pairs, alternate, pct, requested, protocol['lotSize'])
            deltas = [a['allowedShares'] - b['allowedShares'] for a, b in zip(primary_series, second_series)]
            expected_comparison = dict(participationPct=pct, requestedShares=requested, comparedPairs=len(pairs),
                                       differentAllowedShares=sum(d != 0 for d in deltas), tencentHigher=sum(d > 0 for d in deltas),
                                       tencentLower=sum(d < 0 for d in deltas), maxAbsoluteDifferenceShares=max(map(abs, deltas)),
                                       sinaSeriesFingerprint=digest(second_series))
            actual = next(c for c in result['sourcePrecisionComparison'] if c['participationPct'] == pct and c['requestedShares'] == requested)
            check(f'comparison:{pct}/{requested}', actual, expected_comparison)
            comparison_rows += len(second_series)
    deltas = [volumes[prior] - alternate[prior] for prior, _ in pairs]
    check('sourceVolumeDifferentDates', result['volumeSourceComparison']['unequalVolumes'], sum(x != 0 for x in deltas))
    check('sourceVolumeDifferenceQuantiles', result['volumeSourceComparison']['absoluteDifferenceShares'], quantiles(list(map(abs, deltas))))
    missing_amount = sum('amount' not in b for b in bars[:-1])
    check('unknownAmountRows', result['amountGate']['rowsWithUnknownAmount'], missing_amount)
    check('amountState', result['amountGate']['state'], 'missing')
    for row in result['baseline']:
        check('uncappedBaseline:' + str(row['requestedShares']), row['totalAllowedShares'], row['requestedShares'] * len(pairs))
    fields = result['displayContract']['fields']
    check('contractFieldNumbers', [f['field'] for f in fields], list(range(1, 31)))
    check('noExecutionCertification', result['executionCertified'], False)
    check('noMatureEffectSamples', result['sample']['independentMatureEffectSamples'], 0)
    receipt_out = dict(schemaVersion=1, status='matched' if not mismatches else 'mismatch-preserved',
                       resultSha256=sha(raw_result), resultFingerprint=result['resultFingerprint'],
                       independentImplementation='Python standard-library Fraction; floor integer ratio; nearest-rank quantiles; source rows read independently',
                       independentScriptSha256=sha(Path(__file__).read_bytes()), python=platform.python_version(),
                       checkedModelRows=model_rows, checkedSourceComparisonRows=comparison_rows,
                       amountGateUnknownRows=missing_amount, mismatchCount=len(mismatches), mismatches=mismatches,
                       sourceAuthentication=False, executionCertified=False, canTrade=False, canNotify=False)
    (HERE / 'capacity-independent.json').write_text(json.dumps(receipt_out, ensure_ascii=False, indent=2) + '\n')
    print(json.dumps(dict(status=receipt_out['status'], checkedModelRows=model_rows, checkedSourceComparisonRows=comparison_rows, mismatches=len(mismatches))))
    return 0 if not mismatches else 1
if __name__ == '__main__':
    sys.exit(main())
