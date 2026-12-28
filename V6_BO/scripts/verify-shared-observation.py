"""C21: compare the actual strategy and factor requests with the sealed observation."""
import hashlib,json,sys,shutil
from pathlib import Path
from verify_brief58 import main,local_pair,expect

def verify(browser,base,password,root):
    dest=root/'observations'
    shutil.copytree(Path(sys.argv[2]),dest,dirs_exist_ok=True)
    file,=(dest/'600884').glob('*/000001.json')
    record=json.loads(file.read_bytes())
    digest=record['observationHash']
    stock=record['stock']
    raw,=dest.rglob(record['context']['rawEvidence']['sha256']+'.json')
    assert hashlib.sha256(raw.read_bytes()).hexdigest()==raw.stem
    bars=stock['bars']
    day=bars[-1]['date']
    assert stock['provider']=='sina' and stock['priceBasis']=='unadjusted' and len(bars)==120
    assert all('amount' not in b for b in bars)
    editor,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    (root/'wash-events').write_text('')
    views=[]
    url=base+'/api/research/automatic-evidence?symbol=600884'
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
        with page.expect_response(url) as req:
            click(four,'对照四套规则')
        x=req.value.json()['result']
        assert x['observationHash']==digest and x['stock']['bars']==bars and x['tradeDate']==day and not x['canTrade']
        systems=[{k:r.get(k) for k in ['id','label','known','total','verdict']} for r in x['systems']]
        assert len(systems)==4
        for r in systems:
            expect(four.get_by_text(r['label'],exact=True).first).to_be_visible()
        click(study,'当前标的规则结果')
        expect(study.get_by_text(digest[:16]).first).to_be_visible()
        click(factor,'读取当前因子依据')
        expect(factor.get_by_text(digest[:16]).first).to_be_visible()
        with page.expect_response(factors) as posted:
            click(factor,'计算公开因子')
        payload=posted.value.request.post_data_json
        assert payload['stocks']==[x['stock']] and payload['asOf']==day and payload['observedAt']==x['asOf']
        result=posted.value.json()['result']
        rows=result['observations'][0]['factors']
        assert len(rows)==4 and all(r['value'] is None and r['status']=='unavailable' and r['reasons'] for r in rows)
        expect(factor.get_by_text('缺少实报成交额').first).to_be_visible()
        for bench in (four,study,factor):
            expect(bench.get_by_text(digest[:16]).first).to_be_visible()
        assert calls==[url,factors],calls
        code.fill('600036')
        for bench in (four,study,factor):
            expect(bench.get_by_text(digest[:16])).to_have_count(0)
        denied=viewer.request.post(factors,headers=dict(origin,Authorization='Bearer '+visitor),data=payload)
        assert not denied.json().get('ok') and 'result' not in denied.json(),denied.status
        assert denied.json()['locked'] and denied.json()['readOnly']
        comparison=base+'/api/research/rule-comparison'
        source=dict(code=stock['symbol'],name=stock['name'],price=bars[-1]['close'])
        body=dict(symbol=stock['symbol'],date=day,myrulesInput=dict(stock=source,rows=bars),
                  baziInput=dict(**source,rows=bars))
        four.get_by_text('补充自己的历史资料（可选）',exact=True).click()
        four.locator('input[type=file]').set_input_files(dict(name='sina.json',mimeType='application/json',
                                                          buffer=json.dumps(body).encode()))
        with page.expect_response(comparison) as audit:
            click(four,'对照四套规则')
        report=audit.value.json()
        assert report['ok'] and not report['verifiedLive'],report.get('error')
        audit=report['analysis']
        assert audit['identity']['symbol']=='600884' and audit['identity']['date']==day
        assert not audit['rankingModified'] and not audit['systems']['python']['available']
        for text in ['600884',day,'十四条件已知']:
            expect(four.get_by_text(text,exact=True).first).to_be_visible()
        rejected=editor.request.post(comparison,headers=headers,data=dict(body,date=bars[-2]['date'])).json()
        assert not rejected['ok'] and '跨股跨日' in rejected['error']
        views.append(dict(imported=audit['identity'],crossDayRejected=True,width=width,reads=calls.count(url),posts=calls.count(factors),systems=systems,
                          batchSha256=result['batchSha256'],missing={r['id']:r['reasons'] for r in rows},
                          cleared=3,viewerLocked=denied.json()['locked']))
        page.close()
    return dict(entry='C21',code='600884',day=day,observedAt=stock['observedAt'],rawHash=raw.stem,
                observationHash=digest,physicalDevice=False,views=views)
if __name__=='__main__':main(verify)
