"""C21. Compare archived THS factor results with the current runtime preflight."""
import json,sys
from pathlib import Path
from verify_brief58 import main,local_pair
from verify_factors59 import original,PATH
from playwright.sync_api import expect

def verify(browser,base,password,root):
    editor,_,token,visitor,origin,headers=local_pair(browser,base,password)
    payload=original(Path(sys.argv[2]),['600036','600410'],'2026-12-21')
    events=root/'wash-events'
    events.write_text('')
    url=base+'/api/research/learning-runtime'
    pages=[]
    for width in (390,1440):
        page=browser.new_page(service_workers='block',viewport=dict(width=width,height=900),has_touch=width==390)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        calls=[]
        page.on('request',lambda r:calls.append(r.method) if r.url==base+PATH else None)
        page.goto(base+('/m' if width==390 else '/'),wait_until='domcontentloaded')
        if width==390:page.locator('#bottomMore').click()
        target=page.locator(('#sideDrawer' if width==390 else '.desk-groups')+' [data-anchor=card-C21]').first
        group=target.locator('xpath=../..')
        if 'open' not in group.get_attribute('class'):group.locator('.dgroup-head').first.click()
        target.click()
        with page.expect_response(url,timeout=18000) as read:
            page.locator('[data-card-load=C21]').click()
        assert read.value.json()['result']['model']['status']=='disabled'
        card=page.locator('#cardData-C21')
        for label in ['本地模型 · 未启用','样本外验证','未执行计算','禁止自动晋级和交易']:
            expect(card).to_contain_text(label)
        card_text=card.inner_text()
        page.get_by_role('link',name='打开因子工作台').click()
        assert not calls
        bench=page.locator('.fy-signal-research-bench').filter(has=page.get_by_role('heading',name='因子与研究代理',exact=True))
        bench.get_by_text('补充自己的历史资料（可选）',exact=True).click()
        bench.get_by_text('或粘贴完整证据',exact=True).click()
        bench.locator('textarea').fill(json.dumps(payload))
        submit=bench.get_by_role('button',name='计算公开因子',exact=True)
        summary=bench.locator('[data-factor-scope=research]')
        with page.expect_response(lambda r:r.url==base+PATH) as reply,page.expect_response(lambda r:r.url==url) as state:
            submit.click()
        runtime=state.value.json()['result']
        assert runtime['model']['status']=='disabled' and runtime['readOnly']
        data=reply.value.json()['result']
        missing=[r['symbol']+' · '+f['id'] for r in data['observations'] for f in r['factors'] if f['status']=='unavailable']
        assert len(set(missing))==8 and not data['canTrade'] and not data['autoPromotion']
        for text in ['当前本地模型','未启用','样本外验证','未取得','禁止自动晋级和交易',*missing]:
            expect(summary).to_contain_text(text)
        result=dict(width=width,digest=data['batchSha256'],missing=missing,display=summary.inner_text())
        assert calls==['POST']
        result.update(card=card_text,requests=calls)
        pages.append(result)
        page.close()
    view=browser.new_page(service_workers='block')
    view.add_init_script("localStorage.setItem('qd_device',"+json.dumps(visitor)+");localStorage.setItem('qd_role','view')")
    view.goto(base+'/',wait_until='domcontentloaded')
    expect(view.locator('#card-C21')).to_be_attached()
    expect(view.locator('a[href*="focus=factors"]')).to_have_count(0)
    view.close()
    assert not events.read_text()
    return dict(pages=pages,viewerLinkHidden=True,inputs={v["symbol"]:v["factorMetadata"]["datasetVersion"] for v in payload["stocks"]},notifications=0,day=payload['asOf'])
if __name__=='__main__':main(verify)
