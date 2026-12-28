"""RT010. Inspect two actual frozen stages through the daily review editor."""
import hashlib,json,runpy,sys
from pathlib import Path
from verify_brief58 import main,local_pair,expect
prepare=runpy.run_path(str(Path(__file__).with_name('verify-1149-pick-journal.py')))['prepare']


def verify(browser,base,password,root):
    editor,_,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    day='2026-12-22'
    journal=root/'data/daily-pick-research'/day
    def digest():
        return hashlib.sha256(b''.join(p.read_bytes() for p in sorted(journal.glob('*.json')))).hexdigest()
    before=digest()
    records=[json.loads(p.read_bytes()) for p in sorted(journal.glob('*.json'))]
    frozen=[r for r in records if r['data'].get('producer')=='candidate-pool'][-1]
    scan=frozen['data']['sourceContext']['scanStages']
    assert scan['day']==day and scan['total']==sum(scan['counts'].values())
    url=base+'/api/decision-center'
    view=dict(origin,Authorization='Bearer '+visitor)
    for auth in (view,headers):
        current=editor.request.get(url,headers=auth)
        assert current.ok and not current.json().get('locked') and 'no-store' in current.headers['cache-control']
        if auth==view:assert not {'reviewStudy','reviewControls','executionChecklist'}&current.json().keys()
    query='?scanCode=600884&scanDay='+day
    for auth in (view,origin):
        denied=editor.request.get(url+query,headers=auth).json()
        assert denied.get('locked') and not {'stage','freezeHash','cards'}&denied.keys()
    assert editor.request.post(url+query,headers=headers,data={}).status==405
    for suffix in ['?scanDay='+day,'?day='+day,query+'&scanDay='+day,query+'&scanCode=000837']:
        bad=editor.request.get(url+suffix,headers=headers)
        assert bad.status==400 and bad.json()['ok'] is False and set(bad.json())=={'ok','error'}
    wrong=editor.request.get(url+query.replace(day,'2099-04-01'),headers=headers).json()
    assert wrong['ok'] is False and 'cards' not in wrong and 'stage' not in wrong
    views=[]
    published=next(r for r in frozen['data']['rows'] if r['code']=='000837')
    original=published['raw']
    gates={r['id']:r for r in original['conditionEvidence']}
    score=gates['rebuildPool.selection:score']
    funding=gates['rebuildPool.selection:funding-branch']
    inputs={r['producer']:r['values'] for r in original['conditionInputs']}
    assert frozen['data']['sourceContext']['snapshotVersion']==scan['snapshotVersion']
    expected=dict(signalId=published['signalId'],inputHash=published['inputHash'],snapshotVersion=scan['snapshotVersion'],
        strategyVersion=frozen['data']['strategyVersion'],ruleFingerprint=frozen['data']['ruleFingerprint'],
        quoteAt=original['quoteAt'],quoteSource=original['quoteSource'],receivedAt=original['receivedAt'],price=original['price'],
        evaluatedAt=score['updatedAt'],score=score['value'],threshold=score['threshold'],fundingGate=funding['value'],
        missingMultiDayAllowed=inputs['rebuildPool.selection']['missingMultiDayAllowed'],
        fallback=inputs['rebuildPool.fallback-context']['fallbackTriggered'],canTrade=False,canNotify=False)
    assert expected['score']==original['score']==60 and expected['threshold']==58 and original['price']==11.61
    assert expected['missingMultiDayAllowed'] and not expected['fallback'] and expected['fundingGate']==1
    for width in [1440,390]:
        page=browser.new_page(viewport=dict(width=width,height=920),has_touch=width==390,is_mobile=width==390,service_workers='block')
        page.set_default_timeout(14000)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        page.goto(base+'/nova/index.html#/assets/daily-review',wait_until='domcontentloaded')
        panel=page.locator('.fy-pick-review').first
        def click(button):button.tap() if width==390 else button.click()
        click(panel.locator('details.fy-pick-review-detail > summary').first)
        date=panel.get_by_label('冻结名单日期')
        expect(date).not_to_have_value('')
        if date.input_value()!=day:date.fill(day)
        expect(panel.locator('[data-producer-summary="candidate-pool"]')).to_contain_text('信号版本')
        field=panel.get_by_label('按股票或策略筛选',exact=True)
        button=panel.get_by_role('button',name='核对当日最后一次冻结扫描')
        rows=[]
        for code,stage,label in [('600884','not-prescreened','未进入该批预筛名单'),('000837','published','已进入该批最终精选名单')]:
            group=scan['groups'][stage]
            assert code in [group[i:i+6] for i in range(0,len(group),6)]
            field.fill(code)
            target=url+'?scanCode='+code+'&scanDay='+day
            with page.expect_response(lambda r:r.url==target) as got:click(button)
            response=got.value
            result=response.json()
            assert response.ok and 'no-store' in response.headers['cache-control'] and result['ok']
            assert result['stage']==stage and result['code']==code and result['day']==day and result['status']=='valid'
            assert result['stagesHash']==scan['stagesHash'] and result['freezeHash']==frozen['hash']
            assert result['finishedAt']==scan['finishedAt'] and result['capturedAt']==frozen['data']['capturedAt']<=frozen['recordedAt']
            assert not result['rejectionCauseVerified']
            status=panel.get_by_text(day+' · '+code+' · '+label,exact=False)
            expect(status).to_be_visible()
            for key in ['stagesHash','freezeHash']:expect(status).to_contain_text(result[key])
            if stage=='published':
                assert result['selection']==expected
                for key in ('signalId','inputHash','snapshotVersion','strategyVersion','ruleFingerprint'):
                    expect(status).to_contain_text(expected[key])
                for text in ['历史入池核对，非即时确认','tencent 11.61 元','评分 60，门槛 ≥ 58','不代表资金流入','兜底分支未触发']:
                    expect(status).to_contain_text(text)
                assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
            else:
                assert 'selection' not in result
                expect(status).not_to_contain_text('入池信号')
            rows.append(dict(code=code,stage=stage,label=label))
            page.route(target,lambda route:route.abort(),times=1)
            click(button)
            expect(panel.get_by_text('原扫描档案暂不可读。',exact=True)).to_be_visible()
            expect(status).to_have_count(0)
            with page.expect_response(lambda r:r.url==target) as retry:click(button)
            assert retry.value.json()==result
            expect(status).to_be_visible()
        views.append(dict(width=width,rows=rows,disconnectCleared=True,recovered=True))
        page.close()
    assert digest()==before and not events.read_text()
    return dict(day=day,selection=expected,scope='original frozen scan stages only',journalHash=before,unchanged=True,
        stagesHash=scan['stagesHash'],freezeHash=frozen['hash'],received=scan['total'],finishedAt=scan['finishedAt'],
        capturedAt=frozen['data']['capturedAt'],recordedAt=frozen['recordedAt'],anonymousAndViewerDenied=True,method=405,selectors=400,notifications=0,views=views)


if __name__=='__main__':main(verify,prepare)
