"""Follow both frozen navigation paths and reconcile the entire six-rule publication."""
from verify_quant184 import prepare
from verify_brief58 import main,local_pair,expect
import json,time,hashlib

def verify(browser,base,password,root):
    edit,view,key,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    market=json.loads((root/'stocks_snapshot.json').read_bytes())
    batch={x['code']:x for x in market['rows']}
    paths=[]
    expect.set_options(timeout=25000)
    for p,role,token in [(edit,'edit',key),(view,'view',visitor)]:
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','"+role+"')")
        p.set_default_timeout(30000)
        def listen(kind):
            return p.expect_response(lambda r:kind in r.url and r.request.method=='GET' and 'scope=close' not in r.url,timeout=60000)
        with listen('/api/quant-picks?') as q:
            p.goto(base+'/nova/index.html#/opportunities/quant',wait_until='domcontentloaded')
        quant=q.value.json()
        print(role,quant.get('count'),quant.get('status'),flush=True)
        panel=p.locator('[data-quant-coverage="quant"]')
        expect(panel).to_be_visible()
        expect(panel).to_contain_text(quant['snapshotId'])
        checksum=quant.get('matchArchiveChecksum')
        if quant['archiveStatus']=='saved':
            assert checksum and len(checksum)==64
            expect(panel).to_contain_text(checksum)
        else:
            assert checksum is None
        p.goto(base+'/nova/index.html#/opportunities/all',wait_until='domcontentloaded')
        directory=p.locator('.fy-signal-directory').first
        directory.locator('summary').first.click()
        directory.get_by_role('searchbox').fill('全部命中')
        with listen('/api/v6/matches?') as response:
            directory.get_by_role('button',name='全部命中').click()
        p.wait_for_url('**#/opportunities/matches')
        first=data=response.value.json()
        print(role,first.get('totalStocks'),first.get('status'),first.get('error'),flush=True)
        assert data['totalStocks']==quant['count'] and data['asOf']==quant['asOf']
        assert first['scanCoverage']==quant['scanCoverage'] and not first['liveCertified']
        c=data['scanCoverage']
        assert c['stockSnapshotVersion']==market['snapshotVersion'] and c['stockSnapshotAt']==market['at']
        items=[]
        pages=[]
        button=p.get_by_role('button',name='加载下一页',exact=True)
        cards=p.locator('.fy-pool-board .fy-stock-card[data-code]')
        while True:
            assert data.get('matchArchiveChecksum')==checksum
            assert data['snapshotId']==quant['snapshotId']==first['snapshotId'] and data['offset']==len(items)
            assert data['scanCoverage']==c and data['items'] and data['totalStocks']==first['totalStocks']
            items.extend(data['items'])
            pages.append(len(data['items']))
            expect(cards).to_have_count(len(items))
            if not data['hasMore']:break
            with listen('/api/v6/matches?') as more:button.click()
            data=more.value.json()
        expect(button).to_be_hidden()
        assert len(items)==first['totalStocks']==len({x['code'] for x in items})
        assert sum(len(x['hit']) for x in items)==first['totalSignals']
        rendered=cards.evaluate_all('els=>Object.fromEntries(els.map(el=>[el.dataset.code,el.innerText]))')
        for x in items:
            code=x['code']
            assert x['price']==batch[code]['price'] and x['quoteAt']==batch[code]['quoteAt']
            assert all(h['text'] in rendered[code] for h in x['hit']),(code,x['hit'],rendered[code][:280])
            assert '风险与观察' in rendered[code]
            if x.get('historyScope')=='forming-session':
                assert '未收盘日线 2026-12-21' in rendered[code] and '·收盘' not in rendered[code]
            if x.get('historyScope')=='previous-settled-session':
                assert x['historyThrough']=='2026-12-18' and '历史日线截至 2026-12-18' in rendered[code]
        proof=p.locator('[data-quant-coverage="matches"]')
        if not proof.evaluate('el=>el.open'):proof.locator('summary').click()
        text=proof.inner_text()
        assert all(v in text for v in [first['snapshotId'],c['stockSnapshotVersion'],'规则排除 '+str(c['excludedByPolicy']),
           '已评估 '+str(c['evaluated']),'缺日线 '+str(c['missingHistory']),'日线校验未通过 '+str(c['invalidHistory']),'研究结果不代表即时交易信号'])
        p.wait_for_function('document.documentElement.scrollWidth<=innerWidth',timeout=5000)
        p.go_back()
        p.get_by_text('更多筛选与工具',exact=True).first.click()
        p.locator('select[aria-label="选择股票池"]').select_option('matches')
        p.wait_for_url('**#/opportunities/matches')
        expect(p.locator('[data-quant-coverage="matches"]')).to_contain_text(first['snapshotId'])
        sample=items[0]['code']
        paths.append(dict(role=role,width=p.viewport_size['width'],at=int(time.time()*1000),directory=True,aggregate=True,
            pages=pages,archiveStatus=quant['archiveStatus'],matchArchiveChecksum=checksum,snapshot=first['snapshotId'],asOf=first['asOf'],coverage=c,count=len(items),signals=first['totalSignals'],
            text=text,example=rendered[sample],codes=[x['code'] for x in items],
            digest=hashlib.sha256(json.dumps([[x['code'],x['price'],x['quoteAt'],x['hit']] for x in items],sort_keys=True).encode()).hexdigest()))
    assert not events.read_text()
    return dict(paths=paths,scope='restored research, not a live certification')
if __name__=='__main__':main(verify,prepare)
