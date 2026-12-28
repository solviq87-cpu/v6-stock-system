"""Native GET without an archive, then replay the retained quant186 projection separately."""
import json
from pathlib import Path
from verify_brief58 import main,local_pair,expect

def verify(browser,base,password,root):
    editor,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    source=Path(__file__).resolve().parents[2]/'docs/validation/fayo-1149-quant186.json'
    retained=json.loads(source.read_text())['rows'][0]
    rows=[]
    for page,role,key in [(editor,'edit',token),(viewer,'view',visitor)]:
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        page.goto(base+('/' if role=='edit' else '/m'),wait_until='domcontentloaded')
        page.locator('[data-go=opp]:visible').first.click()
        for index,name,pool in [(1,'quant-picks','quant'),(2,'auction-resonance','auction'),(3,'intraday-strong','intraday'),(19,'wash-trend','wash'),(1,'quant-picks','quant')]:
            if index==19 and role=='view':continue
            replay=pool=='quant' and any(r['role']==role for r in rows)
            url=base+'/api/'+name+'?'
            if replay:
                page.route(url+'*',lambda route:route.fulfill(json=dict(retained['data'],items=retained['items'])),times=1)
            tab=page.locator(f'#poolTabs [data-pool="{index}"]')
            with page.expect_response(lambda r:r.url.startswith(url) and r.request.method=='GET',timeout=8000) as res:
                tab.tap() if role=='view' else tab.click()
            data=res.value.json()
            detail=page.locator('#poolList details[data-pool-receipt="'+pool+'"]')
            expect(detail).to_be_visible()
            detail.locator('summary').click()
            lines=detail.locator('summary,p').all_text_contents()
            if replay:
                assert lines==retained['text'].split('\n\n'),lines
            else:
                assert data['freezeUnavailable'] and data['marketFrozen'] and not data['items'] and data.get('count') is None
                expect(page.locator('#poolStamp')).to_have_text('未判定')
                assert '接口报告数量 待核验 · 返回 0 行' in lines[1] and '收盘冻结 是 · 归档缺失 是' in lines[2]
            assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
            rows.append(dict(role=role,width=page.viewport_size['width'],pool=pool,projectionReplay=replay,lines=lines,
                             raw={k:data[k] for k in ('snapshotDay','board','count','marketFrozen','freezeUnavailable','boardFallback','snapshotRetained','note') if k in data}))
    assert not events.read_text()
    return dict(rows=rows,live=False,physicalDevice=False,projection=source.name,pushCalls=0)

if __name__=='__main__':
    main(verify)
