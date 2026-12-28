"""FN116. Reuse the audited ten-stock panel, retaining the original trading flags.
Run --extract DB with DuckDB first, then OUTPUT PANEL in the browser environment.
"""
from pathlib import Path
import sys,runpy,json,hashlib
source=runpy.run_path(str(Path(__file__).with_name('verify-holding-history.py')))

if __name__=='__main__' and sys.argv[1]=='--extract':
    history=source['extract'](sys.argv[2])
    # extract() already asserts adjustflag=3, tradestatus=1, isST=0 and prev-close continuity per row.
    for stock in history['stocks']:
        for b in stock['bars']:b.update(tradable=True,suspended=False,isST=False)
    history['priceBasis']='unadjusted'
    print(json.dumps(dict(history=history,splitDay=60)))
    sys.exit()


def verify(browser,base,password,root):
    editor,viewer,token,visitor,*_=local_pair(browser,base,password)
    panel=Path(sys.argv[2]).resolve()
    raw=panel.read_bytes()
    assert hashlib.sha256(raw).hexdigest()=='da718a8444413b4cfbc37dd19d2ee13a0a35343c74b8e545e692c632bec6a6aa'
    payload=json.loads(raw)
    rows=payload['history']['stocks']
    assert [r['symbol'] for r in rows]==source['CODES']
    assert all(len(r['bars'])==90 for r in rows)
    events=root/'wash-events'
    events.write_text('')
    views=[]
    for page,key,role,width in [(viewer,visitor,'view',390),(editor,token,'edit',1440),
                                 (browser.new_page(viewport=dict(width=390,height=900),has_touch=True,is_mobile=True),token,'edit',390)]:
        page.set_default_timeout(15000)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        page.goto(base+('/' if width==1440 else '/m'),wait_until='domcontentloaded')
        if width==390:
            page.locator('#bottomMore').click()
            target=page.locator('#sideDrawer [data-anchor=card-C20]').first
            group=target.locator('xpath=../..')
            if 'open' not in group.get_attribute('class'):group.locator('.dgroup-head').first.click()
            target.click()
        else:page.locator('#deskDash button[data-anchor=card-C20]').first.click()
        button=page.locator('[data-card-load=C20]')
        button.click()
        expect(button).to_be_enabled()
        link=page.locator('#cardData-C20 a[href="/nova/index.html#/lab/backtest"]')
        print(role,width,page.locator('#cardData-C20').inner_text()[:90],flush=True)
        if role=='view':
            expect(link).to_have_count(0)
            continue
        link.click()
        page.get_by_text('补充自己的历史回放资料（可选）',exact=True).click()
        page.get_by_label('原生逐日历史证据',exact=True).set_input_files(str(panel))
        with page.expect_response(lambda r:r.url==base+'/api/reference-strategy-research' and r.request.method=='POST',timeout=60000) as res:
            page.get_by_role('button',name='逐日运行四套原生策略',exact=True).click()
        assert res.value.request.post_data_json==payload
        result=res.value.json()
        assert result['ok'],str(result)[:200]
        study=result['research']
        print(study['coverage'],study['barTiming'],flush=True)
        assert len(study['signals'])==3600 and study['canTrade'] is study['verifiedLive'] is False
        assert study['barTiming']==dict(total=900,missingReceipt=900,visibleWithReceipt=0,unavailable=0)
        assert all(c['evaluated']+c['unknown']==900 for c in study['coverage'].values())
        warning=page.get_by_text(study['limitations'][0],exact=True)
        expect(warning).to_be_visible()
        grid=page.locator('[data-native-pages]')
        lines=grid.locator('tbody tr')
        expect(lines).to_have_count(100)
        first=lines.first.inner_text()
        assert study['signals'][0]['provenance'] in first and '未判定' in first
        for offset in range(100,3600,100):
            grid.get_by_role('button',name='下一页',exact=True).click()
            expect(lines.first).to_contain_text(study['signals'][offset]['provenance'])
        last=lines.last.inner_text()
        assert study['signals'][-1]['provenance'] in last and '缺少原生Python三轮执行证据' in last
        expect(grid.get_by_role('button',name='下一页',exact=True)).to_be_disabled()
        grid.get_by_role('button',name='上一页',exact=True).click()
        expect(lines.first).to_contain_text(study['signals'][3400]['provenance'])
        with page.expect_download() as download:
            page.get_by_role('button',name='导出全部逐日证据',exact=True).click()
        assert json.loads(download.value.path().read_bytes())==study
        views.append(dict(width=width,first=first,last=last,pages=36,coverage=study['coverage'],barTiming=study['barTiming'],warning=warning.inner_text(),
                          fingerprint=study['dataFingerprint'],exported=len(study['signals']),rawHash=hashlib.sha256(res.value.body()).hexdigest()))
    assert not events.read_text()
    return dict(views=views,codes=source['CODES'],source=source['SOURCE'],datasetSHA256=source['SHA'],
                panelSHA256=hashlib.sha256(raw).hexdigest(),viewerEntry=False,physicalDevice=False,notifications=0)


if __name__=='__main__':
    from verify_brief58 import main,expect,local_pair
    main(verify)
