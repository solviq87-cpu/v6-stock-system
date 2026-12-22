"""RT060. Read an actual sealed close on both layouts after a transport interruption."""
import hashlib,json
from verify_pages85 import main,local_pair,expect,prepare,wait_for_scan

def verify(browser,base,password,root):
    dest=root/'observations'
    def hashes():
        return {str(f.relative_to(dest)):hashlib.sha256(f.read_bytes()).hexdigest()
                for f in dest.rglob('*') if f.is_file()}
    before=hashes()
    file,=(dest/'600884').glob('*/000001.json')
    record=json.loads(file.read_bytes())
    digest=record['observationHash']
    stock=record['stock']
    raw,=dest.rglob(record['context']['rawEvidence']['sha256']+'.json')
    assert hashlib.sha256(raw.read_bytes()).hexdigest()==raw.stem
    bars=stock['bars']
    day=bars[-1]['date']
    assert stock['provider']=='tencent' and stock['priceBasis']=='unadjusted' and len(bars)==120

    editor,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    (root/'wash-events').write_text('')
    views=[]
    url=base+'/api/research/automatic-evidence?symbol=600884'
    scan=wait_for_scan(editor,base,token)['closeScan']
    assert scan['day']==day
    denied={}
    for who,key in [('anonymous',None),('view',visitor)]:
        response=viewer.request.get(url,headers={**origin,**({'Authorization':'Bearer '+key} if key else {})})
        assert response.json().get('locked') and not {'result','reuse','stock'} & response.json().keys()
        denied[who]=dict(status=response.status,locked=True)
    for suffix,status in [('&symbol=600036',400),('&view=measurements&date=2000-01-01',400),('',405)]:
        response=(editor.request.get if suffix else editor.request.post)(url+suffix,headers=headers)
        assert response.status==status and response.json()['ok'] is False and 'result' not in response.json()
        denied[suffix or 'POST']=status
    assert hashes()==before
    factors=base+'/api/research/public-factors'

    for width in (1440,390):
        page=browser.new_page(service_workers='block',viewport=dict(width=width,height=900),has_touch=width==390)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        page.goto(base+'/nova/index.html#/lab/strategies',wait_until='domcontentloaded')
        expect(page.get_by_role('button',name='采集并检验所选股票',exact=True)).to_be_enabled()
        code=page.get_by_label('研究股票',exact=True)
        page.wait_for_timeout(1800)  # Let the initial stream and authority snapshot settle.
        code.fill('600884')
        calls=[]
        page.on('request',lambda req:calls.append(req.url) if req.url in (url,factors) else None)
        def panel(label):
            return page.locator('.fy-signal-research-bench').filter(has=page.get_by_role('heading',name=label,exact=True))
        four,study,factor=map(panel,['规则交叉检验','战法实验台','因子与研究代理'])
        def click(bench,name):
            bench.get_by_role('button',name=name,exact=True).click(timeout=6000)
        page.route(url,lambda route:route.abort('connectionfailed'),times=1)
        with page.expect_event('requestfailed',predicate=lambda r:r.url==url):
            click(four,'对照四套规则')
        expect(four.get_by_role('button',name='对照四套规则',exact=True)).to_be_enabled()
        expect(four.get_by_text(digest[:16])).to_have_count(0)
        with page.expect_response(url) as req:
            click(four,'对照四套规则')
        x=req.value.json()['result']
        assert x['observationHash']==digest and x['stock']['bars']==bars and x['tradeDate']==day and not x['canTrade']
        systems=[{k:r.get(k) for k in ['id','label','known','total','verdict']} for r in x['systems']]
        assert len(systems)==4
        for r in systems:
            expect(four.get_by_text(r['label'],exact=True).first).to_be_visible()
        assert 'no-store' in req.value.headers['cache-control'] and x['research36']['canNotify'] is False and x['research36']['researchOnly'] is True
        click(study,'当前标的规则结果')
        expect(study.get_by_text(digest[:16]).first).to_be_visible()
        assert calls==[url,url] and hashes()==before
        views.append(dict(width=width,failed=1,successful=1,noStore=True,canTrade=x['canTrade'],canNotify=x['research36']['canNotify'],systems=systems,hash=digest,barCount=len(bars)))
        page.close()
    assert not (root/'wash-events').read_text()
    return dict(day=day,snapshot=scan['snapshotId'],denied=denied,views=views,rawHash=raw.stem,
                unchanged=True,pushCalls=0,physicalDevice=False,code='600884')

if __name__=='__main__':main(verify,prepare)
