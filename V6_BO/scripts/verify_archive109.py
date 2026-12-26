"""C24/C40. Exercise the same sealed report in records, replay and research."""
import json,os,shutil
from pathlib import Path
from verify_pages85 import prepare,wait_for_scan,local_pair,main,expect

def with_news(launch):
    def start(directory,*args,**kwargs):
        shutil.copytree(Path(os.environ['FAYO_DATA_ROOT'])/'candidate/data/news-evidence',directory/'data/news-evidence')
        return prepare(launch)(directory,*args,**kwargs)
    return start

def verify(browser,base,password,root):
    editor,_,token,*_=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    meta=wait_for_scan(editor,base,token)['closeScan']
    api=base+'/api/research/'
    paths=[]
    errors=[]
    expect.set_options(timeout=18000)
    for page in (editor,browser.new_page(viewport={'width':390,'height':900},is_mobile=True,has_touch=True,service_workers='block')):
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        def goto(name):
            page.goto(base+'/nova/index.html#/lab/'+name)
            return page.locator('[data-research-workspace="'+name+'"]')
        def click(scope,label,path,method='GET'):
            with page.expect_response(lambda r:r.url.split('?')[0]==api+path and r.request.method==method) as res:
                scope.get_by_role('button',name=label,exact=True).click()
            body=res.value.json()
            assert body.get('ok'),body.get('error')
            return body
        def replay(scope,w):
            panel=scope.locator('[data-evidence-replay]')
            panel.get_by_label('回放窗口').select_option(str(w))
            r=click(panel,'读取联动回放','evidence-workbench')['result']
            assert r['window']==len(r['rows'])==w and r['symbol']=='600519'
            expect(panel.get_by_role('status').first).to_contain_text('历史只读')
            return r
        screen=goto('records')
        screen.get_by_label('股票',exact=True).fill('600519')
        screen.get_by_label('比较来源').select_option('tencent')
        expect(screen.get_by_role('status').first).to_contain_text('已读取',timeout=45000)
        if not paths:
            run=click(screen,'比较已存股票','workspace','POST')['runId']
        screen.locator('.fy-record-choice').first.wait_for()
        details=screen.get_by_text('原始来源与版本',exact=True).first
        details.click()
        expect(details.locator('..')).to_contain_text(run)
        expect(details.locator('..')).to_contain_text('tencent')
        screen.get_by_role('tab',name='证据联动回放').click()
        record=replay(screen,14)
        assert record['runId']==run
        print('record',record['to'],flush=True)
        screen=goto('evidence')
        group=screen.locator('section').filter(has=page.get_by_role('heading',name='原文证据室',exact=True)).last
        code=group.get_by_label('证券代码（留空查看全部）',exact=True)
        code.fill('600519')
        news=click(group,'读取新闻与公告证据','news-evidence')['result']
        article_row=next(r for r in news['rows'] if '600519' in r['evidence']['securities'] and r['current'])
        article=article_row['evidence']
        expect(group.get_by_role('heading',name=article['title'],exact=True).first).to_be_visible()
        hist=replay(group,7)
        assert hist['asOf']==news['asOf'] and hist['runId']==run
        code.fill('002077')
        expect(group.locator('[data-evidence-replay]')).to_have_count(0)
        deep=page.locator('[data-deep-research]')
        r=click(deep,'读取当前证据','deep')['result']
        expect(deep).to_contain_text('档案版本 '+str(r['revision']))
        impacts=r['research']['modules']['67']
        matched=next(e for e in impacts['events'] if e['symbol']=='600519' and e['evidenceId']==article_row['eventHash'])
        assert matched['title']==article['title'] and matched['firstKnownAt']==article['receivedAt']
        assert matched['firstKnownAt']<=matched['recordedAt']<=news['asOf']<=r['generatedAt']
        expect(deep).to_contain_text('原始事件关联 '+str(len(impacts['events']))+' 条 · 成熟结果 '+str(len(impacts['rows']))+' 条')
        for reason in impacts['missing']:
            expect(deep).to_contain_text(reason)
        choice=deep.get_by_label('深度研究主题')
        choice.select_option('sessions')
        expect(deep).to_contain_text('盘口与竞价')
        print('deep',r['generatedAt'],flush=True)
        if paths:
            page.route('**/api/research/deep',lambda route:route.fulfill(status=503,
                json=dict(ok=False,code='MARKET_ARCHIVE_WORKER_TIMEOUT',error='研究档案任务超过55秒')),times=1)
            deep.get_by_role('button',name='读取当前证据',exact=True).click()
            expect(deep).to_contain_text('尚不能判断有无证据')
            choice.select_option('relations')
            expect(deep).to_contain_text('等待服务器研究证据')
            expect(deep).not_to_contain_text('导出本次研究证据')
            recovered=click(deep,'读取当前证据','deep')['result']
            assert recovered['generatedAt']>=r['generatedAt']
            expect(deep).to_contain_text('产业与公司关系')
        paths.append(dict(width=page.viewport_size['width'],run=run,recordWindow=record['window'],newsWindow=hist['window'],
            event=matched,associations=len(impacts['events']),newsVersions=r['sources']['newsRevisions'],newsAsOf=news['asOf'],markers=len(hist['markers']),deepAt=r['generatedAt'],
            modules={k:dict(status=m['status'],observations=len(m['rows']),missing=m['missing']) for k,m in r['research']['modules'].items()}))
    assert not errors and not events.read_text(),errors
    return dict(snapshot=meta['snapshotId'],paths=paths,timeoutInjected=True,recoveredAt=recovered['generatedAt'],notifications=0)

if __name__=='__main__':main(verify,with_news)
