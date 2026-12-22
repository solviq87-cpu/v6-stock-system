"""Offline audit of the original 10:40/10:50 collection and read-only pages."""
from pathlib import Path
import hashlib,json,os,sys
from scan_receipt import check_version


def audit(root,trace):
    assert trace['live'] and trace['session']==['2026-12-22','morning-continuous-window']
    versions=[]
    screens=trace['poolScreens']
    for a in trace['observations']:
        if not a.get('snapshotVersion'):continue
        version,rows=check_version(root,root/f"opening120-{a['stockSnapshotAt']}.json",a,trace)
        by_code={row['code']:row for row in rows}
        pub=a['publishedAt']
        ages=[pub-row['quoteAt'] for row in rows]
        before=sum(row['receivedAt']-row['quoteAt']>15000 for row in rows)
        late=sum(age>15000 for age in ages)
        quality=a['rosterQuality']
        assert quality['beforeReceipt']==before and quality['afterReceipt']==late-before
        assert quality['usableTime']==len(rows)-late and quality['outside']==quality['conflict']==0
        assert a['base10m']['eligible']==sum(age<=600000 for age in ages)==len(rows)
        assert a['baseInputs']['missingSpeed']==len(rows)
        if a.get('primarySkipped'):
            assert a['primarySkipped']=='transport-circuit' and not a.get('sourceComparison')
            assert a['base10m']['backupRecovered'] is a['base10m']['primaryEligible'] is None
        else:
            assert a['sourceComparison']['returned']==0 and a['sourceComparison']['absent']==5582
            assert a['base10m']['backupRecovered']==len(rows)
        for page in trace['batchScreens']:
            if page['version']!=a['snapshotVersion']:continue
            assert page['at']>=pub
            for label,value in [('同时段有效',len(rows)-late),('收到时已超时',before),('收到后至发布超时',late-before),
                                ('缺涨速',len(rows)),('备源补回',a['base10m']['backupRecovered'])]:
                assert label+' '+str(value)+' ' in page['coverage']
        for group in screens.values():
            for page in group:
                if page['version']!=a['snapshotVersion']:continue
                cards={c['code']:c for c in page['cards']}
                assert len(cards)==len(page['cards'])==page['rows']==len(page['quotes'])>0
                assert set(cards)=={q['code'] for q in page['quotes']}
                for q in page['quotes']:
                    raw=by_code[q['code']]
                    assert all(raw[k]==q[k] for k in ('price','priceBasis','pct','volume','volumeUnit','amount','amountUnit',
                                                       'quoteAt','quoteSource','receivedAt','tradeDate'))
                    assert q['canTrade'] is q['canNotify'] is q['verifiedLive'] is False
                    assert cards[q['code']]['current']==q['price'] and cards[q['code']]['record']>0
                    assert q['publishedAt']==a['stockSnapshotAt']<=pub<=page['at']<=q['quoteAt']+15000
        versions.append(version)
    ids=[v['sample']['snapshotVersion'] for v in versions]
    assert len(set(ids))==len(ids) and len({v['sample']['rosterSha256'] for v in versions})==1
    assert [v['width'] for v in trace['batchScreens']]==[1440,390]
    assert {v['version'] for v in trace['batchScreens']}=={ids[0]}
    for group in screens.values():
        assert [p['width'] for p in group]==[1440,390][:len(group)]
        assert len({p['version'] for p in group})==len(group) and all(p['version'] in ids for p in group)
    return versions


if __name__=='__main__':
    root=Path(os.environ['FAYO_DATA_ROOT'])
    data=(root/'intraday120.json').read_bytes()
    trace=json.loads(data)
    assert trace['end']>trace['start'] and not trace.get('partial')
    versions=audit(root,trace)
    assert len(versions)==2
    focus=[s['providers']['tencent'] for s in trace['focusSamples'] if 'tencent' in s['providers']]
    peak=max(focus,key=lambda s:s['timing']['receivedGapMs']['max'] or 0)
    result=dict(start=trace['start'],end=trace['end'],rawTraceSHA256=hashlib.sha256(data).hexdigest(),
                versions=versions,coverage=trace['batchScreens'],poolScreens=trace['poolScreens'],errors=trace['errors'],
                checkpoints=len(focus),peak=peak,last=focus[-1],overruns=trace.get('focusOverruns',{}),
                pairedEmptyMeasured=False,physicalDevice=False)
    with Path(sys.argv[1]).open('x') as output:
        json.dump(result,output,ensure_ascii=False,indent=2)
        output.write('\n')
