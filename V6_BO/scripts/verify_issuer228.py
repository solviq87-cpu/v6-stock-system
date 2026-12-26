"""Read real current directories beside a historical close without backdating them."""
import json,os
from pathlib import Path
from playwright.sync_api import expect
from verify_brief58 import main,local_pair
from verify_pages85 import prepare,wait_for_scan

def setup(launch):
    start=prepare(launch)
    return lambda *a,**kw:start(*a,issuer_read=True,**kw)

def verify(browser,base,password,root):
    editor,viewer,token,visitor,*_=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    scan=wait_for_scan(editor,base,token)['closeScan']
    day,snapshot=scan['day'],scan['snapshotId']
    print(day,snapshot,flush=True)
    expect.set_options(timeout=33000)
    results=[]
    for page,role,key,code in [(editor,'edit',token,'600884'),(viewer,'view',visitor,'688049')]:
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role',"+json.dumps(role)+")")
        page.on('pageerror',lambda e:print(str(e)[:130]))
        receipts=[]
        def collect(r):
            if '/api/analyze?' in r.url:
                body=r.json()
                receipts.append(body)
                print(code,body.get('error'),body.get('issuer',{}).get('phase'),bool(body.get('stockResearch')),flush=True)
        page.on('response',collect)
        page.goto(base+'/nova/muse-live.html#code='+code+'&scan='+snapshot,wait_until='domcontentloaded')
        host=page.locator('#outStock')
        expect(host.locator('[data-issuer-version]')).to_have_count(1)
        detail=next(r for r in receipts if r.get('stockResearch'))
        receipt=next(r['issuer'] for r in receipts if r.get('issuer',{}).get('phase')=='ready')
        result=detail['stockResearch']
        assert result['code']==code and result['snapshotId']==snapshot and result['day']==day
        if role=='view':assert 'paper' not in detail
        assert result['canTrade']==result['canNotify']==False
        assert receipt['comparison']['quoteRecordId']==detail['currentQuote']['quoteRecordId']
        assert receipt['snapshotId']==snapshot and receipt['generatedAt']>=receipt['queriedAt']
        texts=host.locator('[data-stock-research]').all_text_contents()
        assert texts==[l['kind']+' · '+l['text'] for l in result['lines']]
        file=next(Path(d)/(code+'.json') for d in os.environ['V6_CLOSE_HISTORY_DIR'].split(':') if (Path(d)/(code+'.json')).exists())
        raw=json.loads(file.read_text())['rows']
        for v in result['position']['periods']:
            if v['changePct'] is not None:
                assert abs(v['changePct']-(raw[-1]['close']/raw[-1-v['n']]['close']-1)*100)<0.000001
        assert result['position']['box']['upper']==max(r['high'] for r in raw[-21:-1])
        host.locator('[data-issuer-version] summary').click()
        expect(host).to_contain_text(receipt['conclusion'])
        links=host.locator('[data-issuer-version] p:not([data-issuer-excerpt]) a')
        assert links.count()==len(receipt['items'])>0
        for i,item in enumerate(receipt['items']):
            assert links.nth(i).get_attribute('href')==item['url'] and item['title'] in links.nth(i).inner_text()
        print([l['kind'] for l in result['lines']],flush=True)
        results.append(dict(code=code,role=role,width=page.viewport_size['width'],version=receipt['version'],comparison=receipt['comparison'],conclusion=receipt['conclusion'],generatedAt=receipt['generatedAt'],first=receipt['items'][0],count=links.count(),position=result['position'],lines=texts))
        page.remove_listener('response',collect)
    issuerReads=[]
    editor.on('request',lambda r:issuerReads.append(r.url.split('code=')[-1][:6]) if '/api/analyze?view=issuer' in r.url else None)
    editor.goto(base+'/nova/index.html#/settings/diagnostics',wait_until='domcontentloaded')
    editor.get_by_label('核验证券代码').fill('600884')
    editor.get_by_role('button',name='查看 40 张卡片数据状态',exact=True).click()
    for card in ['C06','C19','C40']:
        shared=editor.locator('[data-card-audit="'+card+'"]')
        expect(shared.locator('[data-issuer-version]')).to_have_attribute('data-issuer-version',results[0]['version'],timeout=120000)
        shared.locator('summary').first.click()
        shared.locator('[data-issuer-version] summary').click()
        expect(shared.locator('[data-issuer-version] p:not([data-issuer-excerpt]) a').first).to_have_attribute('href',results[0]['first']['url'])
        print(card,'verified',flush=True)
    assert issuerReads==['600884'],issuerReads
    with editor.expect_response(lambda r:'/api/analyze?view=issuer' in r.url,timeout=8000) as refresh:
        editor.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
    assert refresh.value.json()['issuer']['version']==results[0]['version']
    editor.wait_for_timeout(350)
    assert issuerReads==['600884','600884'],issuerReads
    assert editor.locator('[data-card-audit] [data-issuer-version] details[open]').count()==3
    calls=(root/'issuer-reads').read_text().splitlines()
    assert calls==['600884','688049'],calls
    assert 'push' not in events.read_text()
    return dict(cardInitialReads=1,cardVisibilityReads=1,remainedOpen=3,displaySessionReplay=1797768000000,liveVerification=False,day=day,snapshot=snapshot,results=results,calls=calls,shared=['C06','C19','C40'],pushCalls=0)

if __name__=='__main__':
    main(verify,setup)
