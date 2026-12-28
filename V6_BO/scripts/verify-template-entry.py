"""C24/C40 shared templates from both frozen menus. Disposable store only."""
import json
from verify_brief58 import main,local_pair,expect

def verify(browser,base,password,root):
    _,_,token,visitor,_,_=local_pair(browser,base,password)
    url=base+'/api/research/evidence-workbench'
    results=[]
    for width in (1440,390):
        mobile=width==390
        for role,key in [('view',visitor),('edit',token)]:
            page=browser.new_page(service_workers='block',viewport=dict(width=width,height=940),is_mobile=mobile,has_touch=mobile)
            page.set_default_timeout(11000)
            page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
            def click(el):
                el.tap() if mobile else el.click()
            def open_panel(card):
                page.goto(base+('/m' if mobile else '/'),wait_until='domcontentloaded')
                expect(page.locator('#identityName')).to_contain_text('当前会话')
                if mobile:click(page.locator('#bottomMore'))
                target=page.locator(('#sideDrawer' if mobile else '.desk-groups')+' [data-anchor=card-'+card+']').first
                group=target.locator('xpath=../..')
                if 'open' not in group.get_attribute('class'):click(group.locator('.dgroup-head').first)
                click(target)
                link=page.locator('#card-'+card).get_by_role('link',name='共享选股条件模板')
                if role=='view':
                    expect(page.locator('#card-'+card)).to_be_visible()
                    expect(link).to_have_count(0)
                    return
                click(link)
                panel=page.locator('details.fy-command-selection')
                expect(panel.get_by_label('一句话选股指令',exact=True)).to_be_visible()
                return panel
            def action(name,method):
                with page.expect_response(lambda r:r.url==(url if method=='POST' else url+'?mode=templates') and r.request.method==method) as response:
                    click(panel.get_by_role('button',name=name,exact=True))
                data=response.value.json()
                assert response.value.status==200 and data['ok'] is True
                r=data['result']
                assert isinstance(r['templates'],list) and not r.get('readbackUnavailable')
                return r
            cards=['C24','C40'] if not mobile else ['C40','C24']
            panel=open_panel(cards[0])
            if role=='view':
                open_panel(cards[1])
                results.append(dict(width=width,role=role,hidden=cards))
                page.close()
                continue
            raw='精选评分前'+('5' if mobile else '3')+'且涨幅小于5%'
            def read():return action('读取共享模板','GET')
            assert not read()['templates']
            panel.get_by_label('一句话选股指令',exact=True).fill(raw)
            saved=action('保存本次条件','POST')
            expect(panel).to_contain_text('已取得服务器持久化回执')
            identity=saved['id']
            assert saved['revision']==1 and saved['canTrade'] is False
            panel=open_panel(cards[1])
            loaded=read()
            for r in [saved,loaded]:
                assert [(t['id'],t['revision'],t['raw']) for t in r['templates']]==[(identity,1,raw)]
            expect(panel).to_contain_text(raw)
            removed=action('删除 '+raw,'POST')
            expect(panel).to_contain_text('已删除共享模板')
            assert removed['id']==identity and removed['revision']==2 and removed['canTrade'] is False and not removed['templates']
            panel=open_panel(cards[0])
            final=read()
            assert not final['templates'] and any(t['id']==identity and t['revision']==2 for t in final['removed'])
            expect(panel.locator('[data-command-template]')).to_have_count(0)
            results.append(dict(width=width,role=role,cards=cards,template=identity,raw=raw,save=1,read=1,delete=2,activeAfter=0))
            print(width,role,cards,flush=True)
            page.close()
    return dict(results=results,physicalDevice=False)

if __name__=='__main__':main(verify)
