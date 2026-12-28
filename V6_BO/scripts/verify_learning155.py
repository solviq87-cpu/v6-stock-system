"""Verify active model and gate isolation during historical learning in a disposable instance."""
import json, shutil, sys, tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from verify_history62 import instance,local_pair,digest
from verify_learning51 import select_records


def run(data,root,browser):
    original=data/'integration'
    models=('learnall.json','ztpre.json')
    for name in models:
        shutil.copy(original/name,root)
    records=select_records(original/'stats.json')
    for s in records:
        del s['nd']
    path=root/'stats.json'
    saved=json.loads((original/'stats.json').read_text())
    saved['signals']=records
    path.write_text(json.dumps(saved))
    cache=root/'.kline_cache'
    cache.mkdir()
    shutil.copy(original/'.kline_cache/002077.json',cache)
    for p in sorted((data/'ths1149').glob('??????.json'))[:60]:
        if p.name!='002077.json':shutil.copy(p,cache)
    with instance(root) as (base,password):
        page,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
        (root/'wash-events').write_text('')
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
        page.goto(base+'/nova/index.html#/lab/learning',wait_until='domcontentloaded')
        page.get_by_role('button',name='已有学习进度',exact=True).click()
        status=base+'/api/learn-status'
        fusion=base+'/api/learn-fused'
        def snapshot():
            result=page.request.get(status,headers=headers).json()
            view=page.request.get(fusion,headers=headers).json()
            stats=json.loads(path.read_text())
            return dict(models={n:digest(root/n) for n in models},la=view['la'],report=view['report'],
                        stats={k:stats.get(k) for k in ['paths','scoreThreshold','buckets','groups','samples','hits']},
                        config=digest(root/'config.json') if (root/'config.json').exists() else None,
                        thresholds=[result['scoreThreshold'],result['probThreshold']])
        before=snapshot()
        assert before['models']=={n:digest(original/n) for n in models}
        assert before['la']['n']==837 and before['report']['fusedN']==0
        for test in (origin,dict(origin,Authorization='Bearer '+visitor)):
            denied=viewer.request.get(fusion,headers=test).json()
            assert denied.get('locked') and 'report' not in denied
        for url in (fusion+'?target=ztNext',fusion+'?token='+visitor):
            assert page.request.get(url,headers=headers).status==400
        assert page.request.post(fusion,headers=headers,data={}).status==405
        page.on('dialog',lambda d:d.accept())
        with page.expect_response(lambda r:r.url==status and r.request.method=='POST') as response:
            page.get_by_role('button',name='处理已到期证据',exact=True).click()
        first=response.value.json()
        assert first['ran']['resolved']==2 and first['ran']['attempted']==0
        assert first['status']['operation']['newOutcomes']==0 and before==snapshot()
        seed=page.request.post(status,headers=headers,data={'seed':True}).json()
        assert seed['seeded']['added']>0 and seed['status']['counts']['matured']==0
        assert before==snapshot()
        with page.expect_response(lambda r:r.url==fusion) as response:
            page.get_by_role('button',name='读取融合学习校验',exact=True).click()
        assert response.value.json()['report']==before['report']
        expect(page.get_by_text('历史样本不足，融合效果尚未验证',exact=True).first).to_be_visible()
        assert not (root/'wash-events').read_text()
        return dict(models=before['models'],model=before['la'],completed=first['ran'],
                    added=seed['seeded']['added'],unchanged=True,liveFused=0,
                    route=dict(denied=['anonymous','view'],parameters=400,method=405),notifications=0,
                    scope='historical review and seed only, no production promotion or live signals')


if __name__=='__main__':
    with tempfile.TemporaryDirectory() as d,sync_playwright() as p:
        b=p.chromium.launch(executable_path=shutil.which('chromium'))
        evidence=run(Path(sys.argv[1]),Path(d),b)
        Path(sys.argv[2]).write_text(json.dumps(evidence,ensure_ascii=False,indent=2)+'\n')
