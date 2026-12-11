#!/usr/bin/env python3
"""Independent Fraction verification of fixed formulas and descriptive prices.

No JS/test/strategy imports or market acquisition. Retain mismatches and exit 1;
never change the original thresholds to make a comparison pass.
"""
import argparse
import collections
from decimal import Decimal
from fractions import Fraction as F
import gzip
import hashlib
import json
from pathlib import Path
import sys

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
SOURCE = ROOT/'docs/validation/fayo-intelligence-quality-20261130/live-intake'
IDS = ['research/n-reversal', 'research/web-box-break-close', 'research/old-duck-head']
LENGTHS = [7, 16, 80]
HORIZONS = [1, 3, 5, 10, 20]
sha = lambda b: hashlib.sha256(b).hexdigest()
mean = lambda xs: sum(xs, F())/len(xs)


def formulas(b, which):
    if which == 0:
        s, m, p = b[:3]
        tail, last = b[3:6], b[6]
        rise = p['close']-s['close']
        peak = max(r['high'] for r in b[:3])
        trough = min(r['close'] for r in tail)
        advance = rise/s['close']*100
        retracement = (p['close']-trough)/rise if rise > 0 else None
        volume_ratio = last['volume']/mean([r['volume'] for r in tail])
        ordered = s['close'] < m['close'] < p['close']
        within = max(r['high'] for r in tail) <= peak and min(r['low'] for r in tail) > s['low']
        bullish = last['close'] > last['open']
        observed = dict(advancePct=advance, retracement=retracement, peakHigh=peak,
                        pullbackClose=trough, triggerClose=last['close'], volumeRatio=volume_ratio,
                        impulseOrdered=ordered, pullbackWithinRange=within, triggerBullish=bullish)
        passed = (ordered and advance >= 6 and retracement is not None and F('0.2') <= retracement <= F('0.65')
                  and within and last['close'] > peak and bullish and volume_ratio >= F('1.2'))
        return passed, observed
    if which == 1:
        prior, last = b[:-1], b[-1]
        top, bottom = max(r['high'] for r in prior), min(r['low'] for r in prior)
        ratio = top/bottom-1
        return ratio < F('0.08') and last['close'] > top, dict(top=top, bottom=bottom, rangeRatio=ratio, triggerClose=last['close'])
    t = len(b)-1
    closes = [r['close'] for r in b]
    ma = lambda n, i: mean(closes[i-n+1:i+1])
    m5, m10, m60, previous60 = ma(5, t), ma(10, t), ma(60, t), ma(60, t-5)
    down = next((i for i in range(t-3, t-13, -1) if ma(5, i-1) > ma(10, i-1) and ma(5, i) <= ma(10, i)), -1)
    recross = ma(5, t-1) <= ma(10, t-1) and m5 > m10
    observed = dict(ma5=m5, ma10=m10, ma60=m60, priorMa60=previous60,
                    downCrossDate=b[down]['date'] if down >= 0 else None, recross=recross,
                    depth=None, pullbackVolumeRatio=None, triggerVolumeRatio=None, aboveLongMean=None,
                    downCrossAgeBars=t-down if down >= 0 else None, sustained=None, triggerClose=closes[t])
    if down < 0:
        return False, observed
    run, pullback = b[down-5:down], b[down:t]
    peak, low = max(r['high'] for r in run), min(r['low'] for r in pullback)
    depth = (peak-low)/peak
    pullback_volume = mean([r['volume'] for r in pullback])
    volume_ratio = pullback_volume/mean([r['volume'] for r in run])
    trigger_ratio = b[t]['volume']/pullback_volume
    means = [(ma(5, i), ma(10, i), ma(60, i)) for i in range(down-1, t+1)]
    above = all(a > c and z > c for a, z, c in means)
    sustained = all(a <= z for a, z, _ in means[1:-1])
    observed.update(depth=depth, pullbackVolumeRatio=volume_ratio, triggerVolumeRatio=trigger_ratio,
                    aboveLongMean=above, sustained=sustained)
    passed = (recross and sustained and above and m60 > previous60 and F('0.02') <= depth <= F('0.15')
              and volume_ratio < 1 and trigger_ratio >= F('1.2') and closes[t] > m5 and closes[t] > m10)
    return passed, observed


def statistics(values):
    v = sorted(values)
    n = len(v)
    return dict(n=n, up=sum(x > 0 for x in v), down=sum(x < 0 for x in v), flat=sum(x == 0 for x in v),
                meanPct=mean(v) if n else None,
                medianPct=(v[n//2] if n % 2 else (v[n//2-1]+v[n//2])/2) if n else None,
                minPct=v[0] if n else None, maxPct=v[-1] if n else None)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--run-id', required=True)
    args = parser.parse_args()
    if not args.run_id.isascii() or not args.run_id.replace('-', '').isalnum():
        parser.error('ascii alphanumeric/hyphen id required')
    raw_result = (HERE/f'pattern-window-{args.run_id}-result.json').read_bytes()
    result = json.loads(raw_result)
    assert len(result['rows']) == 120 and len(result['summaries']) == 3
    assert all(len(row['candidates']) == 3 and [label['horizon'] for label in row['labels']] == HORIZONS for row in result['rows'])
    plan = json.loads((HERE/result['planFile']).read_text())
    assert sha((HERE/result['planFile']).read_bytes()) == result['planSha256']
    assert sha((HERE/'pattern-window.cjs').read_bytes()) == plan['driverSha256']
    for source in plan['sources']:
        assert sha((ROOT/source['path']).read_bytes()) == source['sha256']
    archive_bytes = gzip.decompress((SOURCE/'archive/000001.json.gz').read_bytes())
    assert sha(archive_bytes) == '2ce5cfad9814314fd90645e54a722dc262308bfabff2c734720a6702b1e40d67'
    archived = json.loads(archive_bytes, parse_float=Decimal)['data']
    bars = [{k: F(v) if k in ['open', 'high', 'low', 'close', 'volume'] else v for k, v in b.items()} for b in archived['bars']]
    calendar = json.loads((ROOT/'V6_BO/config/research-calendar-2026.json').read_text())
    sessions = [s['date'] for s in calendar['sessions'] if s['open']]
    assert sessions == archived['tradeDates']
    dates = [b['date'] for b in bars]
    assert len(set(dates)) == len(dates) == 120 and sorted(dates) == dates
    assert [d for d in sessions if dates[0] <= d <= dates[-1]] == dates
    assert all(b['knownAt'] == 1796043917596 <= archived['asOf'] for b in bars)
    by_date = {b['date']: b for b in bars}
    failures, max_error = [], 0.0

    def equal(got, want, context):
        nonlocal max_error
        if isinstance(want, F):
            error = abs(got-float(want)) if isinstance(got, (int, float)) and not isinstance(got, bool) else float('inf')
            max_error = max(max_error, error)
            good = error <= 1e-10
        else:
            good = got == want and (not isinstance(want, bool) or isinstance(got, bool))
        if not good:
            failures.append({'context': context, 'observed': got, 'expected': str(want) if isinstance(want, F) else want})

    independent_rows = []
    for i, (bar, row) in enumerate(zip(bars, result['rows'])):
        equal(row['date'], bar['date'], f'date/{i}')
        independent = {'date': bar['date'], 'states': [], 'labels': []}
        for pattern, length in enumerate(LENGTHS):
            candidate = row['candidates'][pattern]
            if i+1 < length:
                state, gate, observed = 'unknown', 'prefix-insufficient', None
            elif i+1 == length:  # first source row has no prior close/pct
                state, gate, observed = 'unknown', 'required-pct-missing', None
            else:
                window = bars[i+1-length:i+1]
                passed, observed = formulas(window, pattern)
                state, gate = 'pass' if passed else 'fail', 'accepted-supplied-price-window'
            equal(candidate['id'], IDS[pattern], f'id/{i}/{pattern}')
            equal(candidate['status'], state, f'pattern/{i}/{pattern}')
            equal(candidate['windowGateState'], gate, f'gate/{i}/{pattern}')
            equal(candidate['windowBars'], length if observed is not None else None, f'window/{i}/{pattern}')
            if observed is not None:
                for key, value in observed.items():
                    equal(candidate['observed'].get(key), value, f'observed/{i}/{pattern}/{key}')
            independent['states'].append(state)
        index = sessions.index(bar['date'])
        for h, label in zip(HORIZONS, row['labels']):
            target_date = sessions[index+h] if index+h < len(sessions) else None
            target = by_date.get(target_date)
            # Original cutoff's China date is fixed 2026-11-30, not today's day.
            if target_date is None:
                state, change = 'calendar-target-unknown', None
            elif target_date > '2026-11-30':
                state, change = 'immature-at-archive-cutoff', None
            elif target is None:
                state, change = 'target-date-not-provided', None
            else:
                state, change = 'available-price-change', (target['close']/bar['close']-1)*100
            equal(label['targetDate'], target_date, f'target/{i}/{h}')
            equal(label['state'], state, f'label-state/{i}/{h}')
            equal(label['priceChangePct'], change, f'price-change/{i}/{h}')
            independent['labels'].append((state, change))
        independent_rows.append(independent)
    verified_summary = []
    for pattern, item in enumerate(result['summaries']):
        states = [r['states'][pattern] for r in independent_rows]
        counts = dict(collections.Counter(states))
        for state in ['pass', 'fail', 'unknown']:
            equal(item['counts'][state], counts.get(state, 0), f'count/{pattern}/{state}')
        matched = [r['date'] for r, s in zip(independent_rows, states) if s == 'pass']
        equal(item['matchedDates'], matched, f'matched-dates/{pattern}')
        starts = sum(s == 'pass' and (i == 0 or states[i-1] != 'pass') for i, s in enumerate(states))
        continued = sum(s == 'pass' and i > 0 and states[i-1] == 'pass' for i, s in enumerate(states))
        equal(item['repeatedMatching']['matchEpisodeStarts'], starts, f'episode/{pattern}')
        equal(item['repeatedMatching']['continuingMatches'], continued, f'continued/{pattern}')
        verified_groups = []
        for hi, group in enumerate(item['groups']):
            for status, observed in group['byPatternState'].items():
                selected = [r['labels'][hi] for r, state in zip(independent_rows, states) if state == status]
                expected_stats = statistics([change for state, change in selected if state == 'available-price-change'])
                equal(observed['formationRows'], len(selected), f'formation-count/{pattern}/{hi}/{status}')
                equal(observed['labelStates'], dict(collections.Counter(s for s, _ in selected)), f'maturity-count/{pattern}/{hi}/{status}')
                for key, value in expected_stats.items():
                    equal(observed[key], value, f'stat/{pattern}/{hi}/{status}/{key}')
            g = group['byPatternState']
            verified_groups.append({'horizon': group['horizon'], 'matchedUp': g['pass']['up'], 'matchedDown': g['pass']['down'],
                                    'notMatchedUp': g['fail']['up'], 'notMatchedDown': g['fail']['down'],
                                    'matchedFlat': g['pass']['flat'], 'notMatchedFlat': g['fail']['flat'],
                                    'meaning': 'same-stock pattern/price directions only, not formal41 selections/rejections'})
        verified_summary.append({'id': item['id'], 'crossTabs': verified_groups})
    # Reuse the established 30-field display schema; no second presentation platform.
    original_contract = json.loads((HERE/'capacity-result.json').read_text())['displayContract']
    values = [result['methodVersion'], '逐prefix固定形态与后续价格描述，不评价策略胜负', '600000单股三个原研究定义',
              result['originalArchive'], result['input'], 'source firstKnown保持11/30；本次事后计算',
              '原120根同窗、显式calendar一致但供应商真实性未认证', {'providedSessions':120,'independentExpectedUniverse':None},
              {'formations':120,'patterns':3,'horizons':5}, result['summaries'], '窗口不足/首pct缺失/未成熟分别保留',
              '公司行为/历史状态/费用/盘口/独立成熟正式标签缺失', result['definitions'], plan,
              '同股同窗原定义不匹配日期；非全市或可成交收益基准', {'version':result['methodVersion'],'sourceBindings':plan['sources']},
              result['summaries'], '均值/中位/范围及方向是重叠描述，不是收益分布认证',
              '无独立样本区间、概率/因果/样本外或优化认证', '原archive/raw/receipt/source哈希与独立Fraction复核',
              result['limitations'], '历史公司行为、状态、许可持续性和供应商最终性未知',
              {'state':'not-evaluable','value':None,'reason':'不是系统成功选股样本'},
              {'state':'not-evaluable','value':None,'reason':'不把形态后下跌当系统信号失败'},
              '只报告原研究定义是否数学匹配及未复权close变化', '原32/38/52限定研究、QS/D复用',
              '正式41样本/市场排名/策略升级/真实收益', result['limitations'],
              '新合法历史身份/公司行为/预注册独立自然成熟样本，由原owner接续',
              'v1固定原定义与五期限；不覆盖旧结果，不拟合或改正式策略']
    contract = {'version': original_contract['version'], 'adaptation': result['methodVersion'],
                'sourceContract': original_contract['sourceContract'],
                'fields': [{**row, 'state': 'not-applicable' if row['field'] in [23, 24] else
                            'sample-insufficient' if row['field'] == 19 else 'missing' if row['field'] in [12,22] else 'observed',
                            'value': value} for row, value in zip(original_contract['fields'], values)]}
    assert len(values) == len(contract['fields']) == 30
    proof = {'schemaVersion':1, 'state':'matched' if not failures else 'failed-preserved', 'mismatchCount':len(failures),
             'mismatches':failures, 'maximumNumericDifference':max_error, 'toleranceAbsolute':1e-10,
             'method':'independent standard-library Fraction formulas, calendar/session maturity, price labels, groups and statistics; no JS/queue/strategy rerun',
             'resultSha256':sha(raw_result), 'independentScriptSha256':sha(Path(__file__).read_bytes()),
             'verifiedFormationRows':len(independent_rows), 'patternRows':len(independent_rows)*3,
             'priceLabels':len(independent_rows)*5,'crossTabs':verified_summary,'displayContract':contract,
             'formalFourSampleClasses':result['formalFourSampleClasses'],'independentMatureFormalEffectSamples':0,
             'canTrade':False,'canNotify':False}
    with (HERE/f'pattern-window-{args.run_id}-independent.json').open('x',encoding='utf-8') as stream:
        json.dump(proof,stream,ensure_ascii=False,indent=2);stream.write('\n')
    print(json.dumps({'state':proof['state'],'mismatchCount':len(failures),'maxNumericDifference':max_error,'patternRows':360,'priceLabels':600}))
    return 1 if failures else 0


if __name__ == '__main__':
    sys.exit(main())
