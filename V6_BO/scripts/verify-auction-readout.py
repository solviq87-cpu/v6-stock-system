"""Native C03 on an isolated service. Replay only the retained opening-field projection."""
import json
from pathlib import Path
from verify_brief58 import main,local_pair,expect

def verify(browser,base,password,root):
    editor,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    source=Path(__file__).resolve().parents[2]/'docs/validation/fayo-1149-pool183.json'
    retained=json.loads(source.read_text())
    items=[dict(code=r['code'],price=r['price'],quoteAt=r['quoteAt'],score=r['score'],
                reasons=r['reasons'],openingEvidence=r['opening']) for r in retained['checked']]
    rows=[]
    for page,role,key in [(editor,'edit',token),(viewer,'view',visitor)]:
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        page.goto(base+('/' if role=='edit' else '/m'),wait_until='domcontentloaded')
        page.locator('[data-go=opp]:visible').first.click()
        url=base+'/api/auction-resonance?'
        tab=page.locator('#poolTabs [data-pool="2"]')
        detail=page.locator('#poolList details[data-pool-receipt="auction"]')
        original=next(r for r in retained['rows'] if r['role']==role and r['method']=='GET' and r['width']==page.viewport_size['width'])
        for replay in (True,False):
            if replay:
                page.route(url+'*',lambda route:route.fulfill(json=dict(original['data'],items=items)),times=1)
            with page.expect_response(lambda r:r.url.startswith(url) and r.request.method=='GET',timeout=8000) as res:
                tab.tap() if role=='view' else tab.click()
            data=res.value.json()
            expect(detail).to_be_visible()
            detail.locator('summary').click()
            lines=detail.locator('summary,p').all_text_contents()
            if replay:
                assert lines==original['text'].split('\n\n')+[r['code']+' · '+r['text'] for r in retained['checked']],lines
                page.locator('#poolTabs [data-pool="1"]').click()
                expect(detail).to_have_count(0)
            else:
                assert data['freezeUnavailable'] and data['marketFrozen'] and not data['items'] and data.get('count') is None
                expect(page.locator('#poolStamp')).to_have_text('未判定')
                assert len(lines)==4 and '接口报告数量 待核验 · 返回 0 行' in lines[1]
                assert not any(r['code'] in detail.inner_text() for r in retained['checked'])
            assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
            rows.append(dict(role=role,width=page.viewport_size['width'],projectionReplay=replay,lines=lines))
    assert not events.read_text()
    return dict(rows=rows,live=False,physicalDevice=False,projection=source.name,pushCalls=0)

if __name__=='__main__':
    main(verify)
