"""STR11. Partition only, never claim an unobserved entry or return."""
import hashlib
import json
from pathlib import Path
import sys
from verify_brief58 import expect, local_pair, main


def verify(browser,base,password,root):
    raw=Path(sys.argv[2]).read_bytes()
    digest=hashlib.sha256(raw).hexdigest()
    assert digest=='0a5e186e03631b23e4d3b9a216ebd8175cf54d2033b45939779423c4ea798576'
    data=json.loads(raw)
    h=data['history']
    dates=[r['date'] for r in h['stocks'][0]['bars']]
    assert len(dates)==90 and dates==sorted(set(dates))
    for stock in h['stocks']:
        assert [r['date'] for r in stock['bars']]==dates
        assert all(r['priceBasis']=='unadjusted' for r in stock['bars'])
    h.update(splitDay=60,priceBasis='unadjusted')
    cut=dates[60]
    count=4*len(h['stocks'])
    expected={'inSample':sum(d<cut for d in dates[2:])*count,
              'outOfSample':sum(d>=cut for d in dates)*count}
    expected['unassigned']=len(dates)*count-sum(expected.values())
    desktop,touch,token,*_=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    views=[]
    for page in [desktop,touch]:
        page.route('**/*',lambda r:r.fallback() if r.request.url.startswith(base+'/') else r.abort())
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        page.goto(base+'/nova/index.html#/lab/backtest', wait_until='domcontentloaded')
        page.get_by_label('导入历史研究数据',exact=True).set_input_files(dict(
            name='history.json',mimeType='application/json',buffer=json.dumps(data).encode()))
        page.once('dialog',lambda d:d.accept())
        with page.expect_response(base+'/api/research/complete-run',timeout=90000) as receipt:
            page.get_by_role('button',name='原策略同条件回放',exact=True).click()
        body=receipt.value.json()
        assert body['ok'],body.get('error')
        windows=body['result']['strategies']['replay']['windows']
        seen=set()
        for key,window in windows.items():
            assert len(window['records'])==expected[key]
            for r in window['records']:
                i=dates.index(r['signalDate'])
                assert key==('inSample' if i<58 else 'unassigned' if i<60 else 'outOfSample')
                assert r['observedThrough']<=r['signalDate'] and r['verdict']=='unknown'
                assert r['outcome']['status']=='not-evaluated'
                seen.add((r['signalDate'],r['symbol'],r['system']))
        assert seen=={(day,s['symbol'],system) for day in dates for s in h['stocks']
                      for system in ('fourteen','bazi','gpt','python')}
        comparison=body['result']['strategyComparison']
        scope=comparison.get('scopeReview')
        assert scope and scope.get('splitReview'),comparison.get('reason') or scope.get('reason')
        assert not any(scope[k] for k in ('canTrade','canTrain','canNotify','eligibleForPromotion'))
        split=scope['splitReview']
        assert split['splitDate']==cut==split['firstValidationSignal'] and split['lastTrainingExit']==dates[59]
        panel=page.get_by_text('原策略样本外分界',exact=True).locator('..')
        expect(panel).to_contain_text(cut,timeout=15000)
        for k,title in [('inSample','样本内'),('unassigned','跨界剔除'),('outOfSample','样本外')]:
            group=split['groups'][k]
            assert group['evaluations']==expected[k]==group['unknown']
            assert group['incompleteWindow']==(2*count if k=='outOfSample' else 0)
            assert group['estimated']==group['passed']==group['losses']==0
            tr=panel.locator('tr').filter(has=page.get_by_text(title,exact=True)).first
            expect(tr).to_contain_text(str(expected[k]))
            expect(tr).to_contain_text('未计算')
        views.append(dict(width=page.viewport_size['width'],uniqueEvaluations=len(seen),split=split))
    assert views[0]['split']==views[1]['split'] and not events.read_text()
    return dict(provider=h['provider'],sha256=digest,dates=len(dates),stocks=len(h['stocks']),
                expected=expected,views=views,pushCalls=0,costs=None,maturedTrades=0)


if __name__=='__main__':
    main(verify)
