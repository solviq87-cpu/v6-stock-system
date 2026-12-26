"""C38. Frozen entry to the existing receiver form. No notification channel enabled."""
from verify_brief58 import main,local_pair,expect
import json

def verify(browser,base,password,root):
    editor,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    day='2026-12-18'
    endpoint=base+'/api/opportunity-radar/receiver?day='+day
    events=root/'wash-events'
    events.write_text('')
    draft=dict(action='preferences',revision=0,focus=['002077'],preferences={'minimumPriority':2})
    results=[]
    for mobile,key,role,focus,level in [(True,visitor,'view',[],2),(False,token,'edit',['002077'],1)]:
        if not mobile:
            # Optimistic revision is global. Receiver settings are per identity.
            draft['revision']=results[0]['confirmed']['fields']['revision']
            assert editor.request.post(endpoint,headers=headers,data=draft).json()['ok']
        width=390 if mobile else 1440
        p=browser.new_page(viewport=dict(width=width,height=920),has_touch=mobile,is_mobile=mobile,service_workers='block')
        p.set_default_timeout(20000)
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        def click(b):b.tap() if mobile else b.click()
        p.goto(base+('/m' if mobile else '/'),wait_until='domcontentloaded')
        click(p.get_by_role('link',name='雷达接收与异动盯盘设置'))
        panel=p.locator('[data-opportunity-radar]').first
        panel.get_by_label('雷达历史日期').fill(day)
        with p.expect_response(endpoint) as get:click(panel.get_by_role('button',name='查询历史机会'))
        def receiver(response):
            r=response.value
            assert r.ok and 'no-store' in r.headers['cache-control']
            return r.json()['result']['receiver']
        before=receiver(get)
        info=panel.locator('[data-radar-settings]')
        codes=panel.locator('[data-receiver-focus]')
        click(panel.get_by_text('提醒方式',exact=True))
        def verify_fields(data,revision,priority):
            assert data==dict(status='available',revision=revision,focus=focus,
                preferences=dict(desktop=False,popup=False,sound=False,minimumPriority=priority))
            expect(info).to_contain_text('设置可用 · 版本 '+str(revision))
            expect(info).to_contain_text('最低优先级 '+str(priority))
            expect(info).to_contain_text('雷达关注 '+str(len(focus))+' 只')
            expect(codes).to_be_visible()
            expect(codes).to_have_text('本身份雷达关注代码 · '+('、'.join(focus) or '暂无'))
            return dict(fields=data,screen=info.inner_text(),codes=codes.inner_text())
        initial=verify_fields(before,0 if mobile else 2,3 if mobile else 2)
        panel.get_by_label('机会提醒级别',exact=True).select_option(str(level))
        def method(name):return lambda r:r.url==endpoint and r.request.method==name
        with p.expect_response(method('POST')) as post,p.expect_response(method('GET')) as after:
            click(panel.get_by_role('button',name='保存机会提醒'))
        saved=receiver(post)
        assert saved==receiver(after)
        expect(panel).to_contain_text('已保存并读取权威接收状态')
        updated=verify_fields(saved,before['revision']+1,level)
        results.append(dict(width=width,role=role,initial=initial,confirmed=updated))
        if not mobile:
            # Temporary server only. Check a genuine storage error, then restore the exact original.
            file,=root.rglob('receiver-preferences.json')
            original=file.read_bytes()
            try:
                file.write_bytes(b'{')
                reread=panel.get_by_role('button',name='重新读取提醒设置')
                with p.expect_response(method('GET')) as broken:click(reread)
                missing=receiver(broken)
                assert missing==dict(status='unavailable',preferences=None,revision=None,focus=None)
                expect(info).to_contain_text('不可用')
                expect(codes).to_have_text('本身份雷达关注代码待核对')
                expect(panel.get_by_role('button',name='保存机会提醒')).to_be_disabled()
                unavailable=dict(fields=missing,screen=info.inner_text(),codes=codes.inner_text())
            finally:file.write_bytes(original)
            click(reread)
            expect(panel).to_contain_text('已重新读取提醒设置')
            assert verify_fields(saved,3,1)==updated
        p.close()
    peer=viewer.request.get(endpoint,headers=dict(origin,Authorization='Bearer '+visitor)).json()['result']['receiver']
    assert peer==dict(results[0]['confirmed']['fields'],revision=3)
    assert not events.read_text()
    return dict(day=day,views=results,peer=peer,unavailable=unavailable,recovered=True,notifications=0)

if __name__=='__main__':main(verify)
