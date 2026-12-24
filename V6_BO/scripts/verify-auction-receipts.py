"""Closed auction receipt, original isolated server and original Nova entry."""
import json,sys
from verify_brief58 import main,local_pair,expect

def verify(browser,base,password,root):
    edit,view,key,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    path='/api/auction-resonance'
    url=base+path+'?board=all&force=1'
    flags=dict(boardFallback=False,marketFrozen=True,freezeUnavailable=True,snapshotRetained=False)
    expected=dict(flags,snapshotDay=None,board='all',note='本池尚无盘中归档')
    def projection(data):
        assert not data.get('items') and not data.get('count')
        actual={k:data[k] for k in expected}
        assert actual==expected and all(actual[k] is v for k,v in flags.items()),actual
        return actual
    denied=view.request.post(url,headers=dict(origin,Authorization='Bearer '+visitor))
    assert denied.status==403 or denied.json().get('locked')
    post=edit.request.post(url,headers=headers)
    assert post.ok and 'no-store' in post.headers['cache-control']
    closed=projection(post.json())
    rows=[]
    for width in (1440,390):
        for role,token in [('view',visitor),('edit',key)]:
            p=browser.new_page(service_workers='block',viewport={'width':width,'height':920},is_mobile=width==390,has_touch=width==390)
            p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','"+role+"')")
            with p.expect_response(lambda r:r.url.split('?')[0]==base+'/api/state') as reply:
                p.goto(base+'/nova/index.html#/opportunities/auction')
            data=projection(reply.value.json()['closeSession']['cards']['auction'])
            direct=p.request.get(base+path+'?board=all',headers=dict(origin,Authorization='Bearer '+token))
            assert direct.ok and 'no-store' in direct.headers['cache-control']
            assert projection(direct.json())==data
            panel=p.locator('[data-pool-receipt="auction"]')
            expect(panel).to_contain_text('读取结果')
            if not panel.evaluate('el=>el.open'):panel.locator('summary').click()
            text=panel.inner_text()
            assert all(x in text for x in ['交易日待核验','接口报告数量 待核验','范围回退 否','收盘冻结 是','归档缺失 是','保留快照 否',data['note']]),text
            btn=p.get_by_role('button',name='盘中重算本池',exact=True)
            if role=='view':expect(btn).to_have_count(0)
            else:expect(btn).to_be_disabled()
            rows.append(dict(width=width,role=role,text=text,receipt=data))
            p.close()
    assert 'push' not in events.read_text()
    return dict(views=rows,closedEditorPost=closed,viewerPostDenied=True,notifications=0)

def boundaries(browser,base,password,root):
    # Malformed state is a display rejection test only, never a source receipt.
    _,_,_,visitor,_,_=local_pair(browser,base,password)
    rows=[]
    for width in (390,1440):
        for mode in ('absent','numeric-zero'):
            p=browser.new_page(service_workers='block',viewport={'width':width,'height':920},is_mobile=width==390,has_touch=width==390)
            p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(visitor)+");localStorage.setItem('qd_role','view')")
            def fault(route):
                original=route.fetch()
                body=original.json()
                card=body['closeSession']['cards']['auction']
                for field in ('marketFrozen','freezeUnavailable','boardFallback','snapshotRetained','snapshotDay'):
                    if mode=='absent':card.pop(field,None)
                    else:card[field]=0
                route.fulfill(response=original,json=body)
            p.route('**/api/state*',fault)
            p.goto(base+'/nova/index.html#/opportunities/auction')
            panel=p.locator('[data-pool-receipt="auction"]')
            expect(panel).to_contain_text('读取结果')
            if not panel.evaluate('el=>el.open'):panel.locator('summary').click()
            text=panel.inner_text()
            assert all(v in text for v in ['交易日待核验','接口报告数量 待核验','收盘冻结 未知','范围回退 未知','归档缺失 未知','保留快照 未知']),text
            rows.append(dict(width=width,mode=mode,text=text))
            p.close()
    return dict(injected=True,views=rows)

if __name__=='__main__':main(boundaries if '--boundaries' in sys.argv else verify)
