"""Check sector request scope, archive persistence and read-only failure states on an isolated editor."""
import json,hashlib,os,shutil
from pathlib import Path
from verify_brief58 import main,local_pair,expect

def verify(browser,base,password,root):
    editor,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    url=base+'/api/research/public-sectors'
    relations=base+'/api/research/sector-capture-relations'
    store=root/'data/public-sector-research'
    assert not store.exists()
    denied=[]
    for route,payload in [(url,dict(directoryOnly=True)),(relations,dict(sectorIds=['industry|BK0475']))]:
        for auth in [origin,dict(origin,Authorization='Bearer '+visitor)]:
            for method in ['GET','POST']:
                result=editor.request.fetch(route,method=method,headers=auth,**({'data':payload} if method=='POST' else {}))
                assert result.json().get('locked') and 'result' not in result.json()
                denied.append(result.status)
        assert editor.request.post(route+'?scope=close',headers=headers,data=payload).status==400
        assert editor.request.post(route,headers=headers,data='null').status==400
    assert editor.request.get(relations,headers=headers).status==405
    board=dict(category='industry',code='BK0475')
    for body in [dict(unexpected=True),dict(boards=[]),dict(directoryOnly=True,boards=[board]),
                 dict(boards=[board,board]),dict(boards=[dict(board,code=['BK0475'])]),dict(boards=[dict(board,name='x')])]:
        assert editor.request.post(url,headers=headers,data=body).status in [400,422]
    for body in [{},dict(sectorIds=[]),dict(sectorIds=['industry|BK0475']*2),dict(sectorIds=['industry|BK0475'],asOf=1),
                 dict(sectorIds=['BK0475']),dict(sectorIds=['industry|BK'+str(i) for i in range(31)])]:
        assert editor.request.post(relations,headers=headers,data=body).status in [400,422]
    assert not store.exists()
    archive=Path(os.environ['FAYO_SECTOR_ARCHIVE'])
    cached=archive.exists()
    if cached:shutil.copytree(archive,store)
    out=[]
    def digest():
        return hashlib.sha256(b''.join(f.read_bytes() for f in sorted(store.rglob('*')) if f.is_file())).hexdigest()
    def abort(page,button,endpoint):
        page.route(endpoint,lambda route:route.abort(),times=1)
        with page.expect_event('requestfailed',predicate=lambda r:r.url==endpoint):
            button.click()
        expect(button).to_be_enabled()
    for width in [1440,390]:
        page=browser.new_page(service_workers='block',viewport=dict(width=width,height=960),has_touch=width==390,is_mobile=width==390)
        page.set_default_timeout(22000)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        with page.expect_response(lambda r:r.url==url and r.request.method=='GET') as initial:
            page.goto(base+'/nova/index.html#/lab/sources',wait_until='domcontentloaded')
        assert initial.value.ok
        if width==1440 and not cached:
            button=page.get_by_role('button',name='联网获取板块目录',exact=True)
            abort(page,button,url)
            with page.expect_response(url,timeout=70000) as received:button.click()
            result=received.value.json()
            assert received.value.ok and result['ok'] and result['result']['directoryObservation']
            assert result['result']['selection']==[] and result['result']['current'] is None
            shutil.copytree(store,archive)
            print('directory observation retained',flush=True)
        before=digest()
        button=page.get_by_role('button',name='读取服务端已存板块',exact=True)
        abort(page,button,url)
        with page.expect_response(url) as read:button.click()
        r=read.value.json()['result']
        assert r['current'] is None and r['selection']==[] and r['archiveUsage']['observations']==1
        if r['catalogueFailures']:
            expect(page.locator('[data-directory-failure]')).to_be_visible()
        page.get_by_label('冻结板块代码',exact=True).fill('BK0475')
        page.get_by_role('button',name='加入关系实验',exact=True).click()
        run=page.get_by_role('button',name='分析所选冻结板块',exact=True)
        abort(page,run,relations)
        with page.expect_response(relations) as rel:run.click()
        answer=rel.value.json()['result']
        assert answer['status']=='unconfigured' and not answer['canTrade'] and not answer['canNotify']
        expect(page.get_by_text(answer['reason'],exact=True).first).to_be_visible()
        expect(page.get_by_role('button',name='导出板块关系证据')).to_have_count(0)
        assert digest()==before
        out.append(dict(width=width,relation=answer['status'],directoryHash=r['directoryObservation']['snapshotHash'],
             directoryComplete=r['catalogue']['complete'],failures=r['catalogueFailures'],records=len(r['catalogue']['records']),
             sameArchive=True,readRetry=True,relationRetry=True))
        page.close()
    assert not events.read_text()
    return dict(denied=denied,invalid=16,untouched=True,pages=out,firstCapture=not cached,notifications=0)
if __name__=='__main__':main(verify)
