"""Frozen home/learning cards and five review entries against retained daily publication files."""
import hashlib,json,runpy,sys
from pathlib import Path
from verify_brief58 import main,local_pair,expect

journal=runpy.run_path(str(Path(__file__).with_name('verify-1149-pick-journal.py')))
day=journal['day']


def verify(browser,base,password,root):
    _,_,key,visitor,_,_=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    data=root/'data'
    index=json.loads((data/'journal-index.json').read_text())
    records=[json.loads(p.read_text()) for p in sorted((data/'daily-pick-research'/day).glob('*.json'))]
    central=[r['hash'] for r in records if r['data']['type']=='daily-pick-freeze' and r['data']['status']=='unavailable']
    producers={r['hash']:r['data'] for r in records if r['data']['type']=='daily-pick-producer-freeze'}
    signals={r['signalId']:x['producer'] for x in producers.values() for r in x['rows']}
    assert len(central)==5 and len(signals)==27
    results=[]
    endpoint=base+'/api/decision-center/pick-review'
    for width,role,token in [(1440,'edit',key),(390,'edit',key),(390,'view',visitor)]:
        mobile=width==390
        p=browser.new_page(viewport=dict(width=width,height=900),is_mobile=mobile,has_touch=mobile,service_workers='block')
        p.set_default_timeout(12500)
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role',"+json.dumps(role)+")")
        calls=[]
        p.on('request',lambda req:calls.append(req.url) if req.url.startswith(endpoint) else None)
        p.goto(base+('/m' if mobile else '/'),wait_until='domcontentloaded')
        expect(p.locator('#identityName')).to_contain_text('当前会话')
        def hit(el):el.tap() if mobile else el.click()
        def loc(selector):return p.locator(selector)
        if role=='edit':hit(loc('#card-C37 [data-go=review]'))
        else:
            expect(loc('#card-C37')).not_to_be_visible()
            hit(loc('.bottomnav [data-go=review]:visible').first)
        loc('#reviewDay').fill(day)
        if role=='view':
            hit(loc('#readReview'))
            expect(loc('#reviewStamp')).to_contain_text('仅限编辑')
            assert not calls
            p.close()
            continue
        with p.expect_response(endpoint+'?day='+day) as response:hit(loc('#readReview'))
        original=response.value.json()['result']
        assert set(original['producerReview']['sourceHashes'])==set(producers)
        expect(loc('#reviewStamp')).to_contain_text('覆盖不足，入选数量未知')
        expect(loc('#reviewContinuity')).to_contain_text('五期限任务 135')
        expect(loc('#reviewStrategies')).to_contain_text('独立发布样本 '+str(original['producerStrategyEvaluation']['summary']['selected']))
        expect(loc('#reviewWatch')).to_contain_text('不计为正式计划')
        before=len(calls)
        anchors=['reviewSelections','reviewContinuity','reviewStrategies','reviewWatch','reviewArchive']
        for anchor in anchors:
            hit(loc('#view-review .track-card[data-anchor='+anchor+']'))
            expect(loc('#'+anchor)).to_be_in_viewport()
        checked=[]
        for producer in sorted(set(signals.values())):
            loc('#reviewContinuity').get_by_label('独立发布策略筛选').select_option(producer)
            entries=loc('#reviewContinuity [data-producer-signal]')
            checked.extend(entries.evaluate_all('(els)=>els.map(el=>el.dataset.producerSignal)'))
        assert sorted(checked)==sorted(signals) and len(calls)==before
        row=entries.first
        hit(row.locator('summary'))
        expect(row.locator('[data-producer-window]')).to_have_count(5)
        expect(row).to_contain_text('原价变动未知')
        summary=loc('#reviewStrategies [data-producer-strategy-evaluation]').inner_text()[:180]
        groups=loc('#reviewStrategies [data-producer-evaluation-group]').count()
        assert groups>0
        for card in ['C37','C23']:
            if card=='C37':hit(loc('[data-go=home]:not(.track-card):visible').first)
            else:
                if mobile:hit(loc('#bottomMore'))
                target=loc('#sideDrawer' if mobile else '.desk-groups').locator('[data-anchor=card-C23]').first
                group=target.locator('xpath=../..')
                if 'open' not in group.get_attribute('class'):hit(group.locator('.dgroup-head').first)
                hit(target)
            hit(loc('[data-card-load='+card+']'))
            box=loc('#cardData-'+card)
            expect(box).to_have_attribute('data-review-day',day)
            expect(box).to_contain_text('信号版本 27')
            expect(box).to_contain_text('覆盖不足，入选数量未知')
        hit(loc('#card-C23 [data-go=review]'))
        expect(loc('#reviewContinuity')).to_contain_text('五期限任务 135')
        loc('#reviewDay').fill('2026-12-21')
        expect(loc('#reviewContinuity [data-producer-signal]')).to_have_count(0)
        expect(loc('#reviewStrategies [data-producer-evaluation-group]')).to_have_count(0)
        for card in ['C23','C37']:expect(loc('#cardData-'+card)).to_be_empty()
        results.append(dict(width=width,entries=anchors,versions=len(checked),strategySummary=summary,
                            visibleGroups=groups,cards=['C23','C37'],dateReset=True,extraMenuQueries=0))
        p.close()
    for k,digest in index['files'].items():assert hashlib.sha256((data/k).read_bytes()).hexdigest()==digest
    assert not events.read_text()
    return dict(day=day,centralUnavailable=central,independentHashes=sorted(producers),views=results,
                viewerPrivateQueries=0,live=False,realPhone=False,notifications=0,archivesUnchanged=True)

if __name__=='__main__':main(verify,journal['prepare'])
