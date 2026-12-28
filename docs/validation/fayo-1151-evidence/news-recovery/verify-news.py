"""Check archived observations. The double-loss case is a documented limitation."""
import json
from pathlib import Path
base=Path(__file__).resolve().parent
pairs={}
for name,n in {'news':6,'news-cross':13,'news-partial':9,'news-cold':4,'news-disk':11,'news-sync':5,'news-first':12}.items():
    def load(side):
        rows=list(map(json.loads,(base/f'{name}-{side}.jsonl').read_text().splitlines()))
        assert len(rows)==n+(2 if name=='news-disk' and side=='green' else 0)
        assert len({r['step'] for r in rows})==len(rows)
        for r in rows:
            assert r['quoteValid'] and r['unexpected']==0 and 'err' not in r, r
            if r['step'].startswith('cold-') or 'priorTerminated' in r:
                assert all(r[k] is True for k in ('priorTerminated','newPID','authenticated')), r
            if r['news']=='unknown':
                assert '新闻待核实' in r['acts'] and '加仓' not in r['acts'],r
        return {r['step']:r for r in rows}
    red,green=load('red'),load('green')
    assert all(k in green and v['quoteReads']==green[k]['quoteReads'] for k,v in red.items())
    pairs[name]=(red,green)
def check_change(name,*steps):
    red,green=pairs[name]
    for k in steps:
        r,g=red[k],green[k]
        assert r['news']==r['decision']=='available' and '加仓' in r['acts'], (k,r)
        assert g['news']==g['decision']=='unknown' and not g['bad'], (k,g)
        assert '加仓' not in g['acts'] and '新闻待核实' in g['acts']
check_change('news','missing-hot','missing-force','missing-plus-empty-poll')
check_change('news-cross','disappear-while-provider-active','different-valid-chain-same-length')
check_change('news-partial','after-writer-missing-directory')
check_change('news-cold','cold-no-archive-empty-poll')
check_change('news-disk','cold-after-projection-write-failed','cold-after-marker-write-failed')
check_change('news-sync','cold-after-sync','cold-after-restore')
check_change('news-first','cold-valid-different-journal')
for d in pairs['news']:
    assert d['empty']['news']=='available' and '加仓' in d['empty']['acts']
    assert d['direct-untimed']['reason']=='NEGATIVE_NEWS_TIME_UNKNOWN' and d['direct-untimed']['visibleBad']==0
    assert d['missing-hot']['quoteReads']==1 and d['missing-force']['quoteReads']==2
    assert d['restored']['news']=='unknown' and d['restored']['journal']==1
cross=pairs['news-cross'][1]
for k in ('bound-negative','legitimate-append','prefix-restored','legitimate-revision'):
    assert cross[k]['decision']=='blocked' and cross[k]['bad'] and '风险' in cross[k]['acts']
for k in ('legitimate-retraction','retraction-restored','restored-bytes-new-directory','append-after-recovery'):
    assert cross[k]['decision']=='available' and not cross[k]['bad'] and '加仓' in cross[k]['acts']
assert cross['append-after-recovery']['archiveCount']==5
assert cross['removed-retraction-no-resurrection']['decision']=='unknown' and not cross['removed-retraction-no-resurrection']['bad']
assert cross['disappear-while-provider-active']['archiveCount'] is None
assert '止损' in cross['disappear-price-stop']['acts'] and cross['disappear-price-stop']['news']=='unknown'
part=pairs['news-partial'][1]
for row in (cross['shorter-prefix-keeps-unaffected-negative'],part['only-unrelated-tail-away']):
    assert row['news']=='unknown' and row['bad'] and '风险' in row['acts']
assert part['writer-active']['archiveCount']==2 and part['writer-active']['news']=='unknown'
assert part['after-writer-missing-directory']['archiveCount'] is None
assert part['after-writer-restored']['bad'] and part['after-writer-appended']['archiveCount']==3
cold=pairs['news-cold'][1]
assert cold['cold-no-archive-before-poll']['news']=='unknown'
assert cold['cold-archive-restored-empty-poll']['reason']=='NEGATIVE_NEWS_TIME_UNKNOWN'
disk=pairs['news-disk'][1]
assert disk['no-news-installation']['marker'] is None and disk['no-news-installation']['news']=='available'
assert disk['projection-write-failed']['diskNewsFailures']==1 and disk['projection-write-failed']['matchesArchive']
assert disk['marker-write-failed']['diskTipFailures']==1 and disk['marker-write-failed']['coverage']=='unknown'
for k,num in [('projection-write-failed',1),('marker-write-failed',1),('recover-marker',2),('revise',3),('withdraw',4),('cold-truncation-repaired',4),('invalid-marker-repaired',4)]:
    assert disk[k]['marker']==num and disk[k]['matchesArchive'] is True,(k,disk[k])
assert disk['cold-after-truncation']['archiveCount']==3 and disk['cold-after-truncation']['marker']==4 and disk['cold-after-truncation']['discontinued']
assert disk['invalid-marker']['archiveCount']==4 and disk['invalid-marker']['coverage']=='unknown'
assert disk['invalid-marker-repaired']['coverage']=='available' and not disk['invalid-marker-repaired']['discontinued']
sync=pairs['news-sync'][1]
for k in ('cold-after-sync','cold-after-restore'):
    d=sync[k]
    assert d['imported'] and d['previousTipUnchanged'] and not d['exportedHasTip']
    assert d['marker']==1 and d['archiveCount'] is None
assert sync['restored-original-after-sync']['matchesArchive']
assert sync['no-prior-local-record-after-import']['marker'] is None and sync['no-prior-local-record-after-import']['news']=='available'
first=pairs['news-first'][1]
assert first['first-write-failed']['diskTipFailures']==1 and first['first-write-failed']['coverage']=='unknown'
assert first['cold-first-write-recovered']['matchesArchive'] and first['cold-first-write-recovered']['marker']==1
assert first['cold-timed-revised']['bad'] and '风险' in first['cold-timed-revised']['acts']
assert first['cold-valid-different-journal']['matchesArchive'] is False
for k in ('cold-timed-withdrawn','cold-restored-withdrawal','appended-after-cold-restore'):
    assert first[k]['matchesArchive'] and not first[k]['bad'] and '加仓' in first[k]['acts']
assert first['appended-after-cold-restore']['marker']==6
limit=first['cold-first-write-failed-and-archive-gone']
assert limit['marker'] is None and limit['archiveCount'] is None
assert limit['news']=='available' and '加仓' in limit['acts']
print(json.dumps({'observations':{'base':sum(len(v[0]) for v in pairs.values()),'patched':sum(len(v[1]) for v in pairs.values())},
 'add_to_unknown_steps':12,'independent_price_stop':True,'unaffected_negative':True,'external_sends':0,
 'known_unresolved_case':limit['step'],'observed_limitation':limit['acts']},ensure_ascii=False))
