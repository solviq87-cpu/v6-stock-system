"""51.a-d. Independently check the original complete-workbench response and export."""
import json,sys,hashlib,subprocess
from pathlib import Path
from verify_brief58 import main,local_pair,expect

def verify(browser,base,password,root):
    editor,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    original=json.loads(subprocess.check_output(['node','-e',"""
    const {stock}=require('./src/core/stock-observation-store').readObservedStock(
        process.argv[1],'600884',{provider:'sina',priceBasis:'unadjusted'});
    console.log(JSON.stringify(stock))
    """,str(Path(sys.argv[2]).resolve())],cwd=Path(__file__).resolve().parents[1]))
    bars=original['bars']
    dates=[x['date'] for x in bars]
    assert len(bars)==120 and all(x['firstObservedAt']==x['knownAt'] and x['provider']=='sina' for x in bars)
    payload=dict(history=dict(source='imported',provider='sina',asOf=dates[-1],priceBasis='unadjusted',
                splitDay=75,rosterCalendar=dates,stocks=[dict(code='600884',bars=bars)]))
    raw=json.dumps(payload,ensure_ascii=False).encode()
    url=base+'/api/research/complete-run'
    assert viewer.request.post(url,headers=dict(origin,Authorization='Bearer '+visitor),data=payload).status==403
    views=[]
    for w in (1440,390):
        page=browser.new_page(service_workers='block',viewport=dict(width=w,height=920),is_mobile=w==390,has_touch=w==390)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        page.on('dialog',lambda dlg:dlg.accept())
        page.goto(base+'/nova/index.html#/lab/backtest',wait_until='domcontentloaded')
        file=page.get_by_label('导入历史研究数据',exact=True)
        file.set_input_files(dict(name='history.json',mimeType='application/json',buffer=raw))
        action=page.get_by_role('button',name='运行完整实验',exact=True)
        panel=action.locator('xpath=ancestor::*[contains(@class,"fy-signal-research-bench")][1]')
        with page.expect_response(lambda r:r.url==url and r.request.method=='POST',timeout=45000) as result:
            action.tap() if w==390 else action.click()
        response=result.value.json()
        assert response['ok'],response.get('error')
        r=response.get('research') or response['result']
        f=r['finalEvaluation80']
        h=f['historicalEvaluation80e']
        scope=h['evidenceScope']
        assert scope['suppliedSessionDates']==dates and scope['totalCells']==len(bars)
        assert not f['autoPromotion'] and not f['canTrade'] and not r['verifiedLive']
        assert all(not g['rankingAllowed'] for g in f['environmentMatrix80d']['rankingGate'].values())
        card=panel.locator('section').filter(has=page.get_by_role('heading',name='策略可比性',exact=True)).last
        expect(card).to_contain_text(f['dataFingerprint'])
        card.get_by_text('逐策略核对',exact=True).click()
        rows=card.locator('tbody tr').evaluate_all('(rows)=>rows.map(r=>Array.from(r.cells,x=>x.innerText))')
        assert len(rows)==h['declaredLeafCount']==54
        for cells,item in zip(rows,h['leafEvaluations'],strict=True):
            assert cells==[item['declaredKey'],'0','未判定','未判定',str(len(bars))],cells
        with page.expect_download() as export:
            panel.get_by_text('导出本次证据',exact=True).last.click()
        assert json.loads(export.value.path().read_text())==r
        file.set_input_files([])
        expect(card).to_have_count(0)
        views.append(dict(width=w,rows=len(rows),fingerprint=f['dataFingerprint'],exportMatches=True,cleared=True))
        page.close()
    assert not events.read_text()
    return dict(code='600884',provider='sina',priceBasis='unadjusted',first=dates[0],last=dates[-1],
                historySHA256=hashlib.sha256(raw).hexdigest(),observedAt=bars[-1]['firstObservedAt'],
                dates=len(dates),views=views,common=scope['commonFullyEvaluatedDates'],
                unknown=h['unknownLeafCount'],rankingAllowed=False,viewerDenied=True,notifications=0)
if __name__=='__main__':main(verify)
