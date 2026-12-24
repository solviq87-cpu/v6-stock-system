"""C21. Compare archived THS factor results with the current runtime preflight."""
import json,os
from pathlib import Path
from verify_brief58 import main,local_pair
from verify_factors59 import original,PATH
from playwright.sync_api import expect

def verify(browser,base,password,root):
    editor,_,token,visitor,origin,headers=local_pair(browser,base,password)
    payload=original(Path(os.environ['FAYO_DATA_ROOT'])/'ths1149')
    events=root/'wash-events'
    events.write_text('')
    url=base+'/api/research/learning-runtime'
    pages=[]
    for width in (390,1440):
        page=browser.new_page(service_workers='block',viewport=dict(width=width,height=900),has_touch=width==390)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        page.goto(base+'/nova/index.html#/lab/strategies',wait_until='domcontentloaded')
        assert page.evaluate("""async()=> (await import('/nova/card-workspaces.mjs')).cardWorkspace('C21','edit')""")=='/nova/index.html#/lab/strategies'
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
        print(result,flush=True)
        if width==390:
            page.route(url,lambda r:r.abort('connectionreset'),times=1)
            submit.click()
            expect(summary).to_contain_text('当前模型状态未知')
            expect(summary).not_to_contain_text('本地模型 · 未启用')
            for text in missing:expect(summary).to_contain_text(text)
            result['lostPreflightCleared']=True
        pages.append(result)
        page.close()
    assert not events.read_text()
    return dict(pages=pages,notifications=0,day=payload['asOf'])
if __name__=='__main__':main(verify)
