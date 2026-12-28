"""Manual reread must not broaden a stock/date filter. Isolated journal only."""
from check import SEED,baseline,main,expect,local_pair,json,subprocess,urlsplit

def verify(browser,base,password,root):
    edit,viewer,key,visit,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    subprocess.check_output(['node','-e',SEED],cwd=root)
    views=[]
    for width in (390,1280):
        p=browser.new_page(service_workers='block',viewport={'width':width,'height':900},has_touch=width<500,is_mobile=width<500,timezone_id='UTC')
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','edit')")
        errors=[]
        p.route('**/*',lambda r:r.fallback() if r.request.url.startswith(base+'/') and r.request.method=='GET' else r.abort())
        p.on('pageerror',lambda e:errors.append(e.name))
        p.goto(base+('/m' if width<500 else '/'),wait_until='domcontentloaded')
        expect(p.locator('#bootStatus')).to_have_count(0,timeout=35000)
        p.locator('[data-go=opp]:visible').first.click()
        d=p.locator('#newsDigest')
        expect(d).to_contain_text('已读 5/5')
        d.locator('summary').first.click()
        code=d.get_by_label('证券代码',exact=True)
        date=d.get_by_label('全部入档日')
        code.fill('600000')
        date.select_option('2026-12-23')
        expect(d).to_contain_text('匹配当前事件 1 条')
        expect(d).not_to_contain_text('隔离盘后')
        expect(d).to_contain_text('隔离改关联')
        reload=p.locator('#card-C19').get_by_role('button',name='重读政策与新闻证据')
        def reread():
            marker=d.element_handle()
            with p.expect_response(lambda r: urlsplit(r.url).path=='/api/research/news-evidence') as request:
                reload.click()
            assert request.value.status==200
            p.wait_for_function('(e)=>!e.isConnected',arg=marker,timeout=10000)
            expect(reload).to_be_enabled()
        reread()
        actual=dict(width=width,code=code.input_value(),date=date.input_value(),count=d.locator('[role=status]').first.inner_text(),other='隔离盘后' in d.text_content())
        if baseline:
            assert actual['code']==actual['date']=='' and actual['other'] and '匹配当前事件 4 条' in actual['count']
        else:
            assert actual['code']=='600000' and actual['date']=='2026-12-23' and not actual['other'] and '匹配当前事件 1 条' in actual['count']
            expect(code).to_be_visible()
            code.fill('003025')
            date.select_option('')
            expect(d).to_contain_text('匹配当前事件 3 条')
            d.get_by_label('全部范围').select_option('申报持仓')
            reread()
            expect(d).to_contain_text('匹配当前事件 0 条')
            expect(code).to_have_value('003025')
            expect(d.get_by_label('全部范围')).to_have_value('申报持仓')
            if width==1280:
                # New arrivals push both source and date to page two.
                d.get_by_label('全部范围').select_option('')
                code.fill('600000')
                date.select_option('2026-12-23')
                source=d.get_by_label('全部来源')
                source.select_option('fixture-source')
                extra=SEED.split('const a=add(')[0]+"""
                const now=cut+86400000;
                const rows=Array.from({length:50},(_,i)=>({...row,eventId:'f-'+i,source:'fixture-extra',
                  title:'隔离占位 '+i,publishedAt:now-2000,receivedAt:now-1000,securities:['600000']}));
                j.appendBatch(j.ROOT,rows,{now});
                """
                subprocess.check_output(['node','-e',extra],cwd=root)
                reread()
                expect(d).to_contain_text('已读 50/55')
                expect(d).to_contain_text('匹配当前事件 0 条')
                expect(date).to_have_value('2026-12-23')
                expect(source).to_have_value('fixture-source')
                expect(d).not_to_contain_text('隔离占位')
                d.get_by_role('button',name='继续读取更早公告').click()
                expect(d).to_contain_text('已读 55/55')
                expect(d).to_contain_text('匹配当前事件 1 条')
                expect(d).to_contain_text('隔离改关联')
                expect(d).not_to_contain_text('隔离盘后')
                assert date.locator('option[value="2026-12-23"]').count()==1
                assert source.locator('option[value="fixture-source"]').count()==1
                actual['secondPage']=d.locator('[role=status]').first.inner_text()
        assert not errors
        views.append(actual)
        p.close()
    assert not events.read_text()
    return dict(local=True,fixture=True,physicalDevice=False,dispatch=0,baseline=baseline,views=views)
if __name__=='__main__':main(verify)
