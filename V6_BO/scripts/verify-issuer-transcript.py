"""Read public evidence in an isolated server. Keep supplier and session clocks intact."""
import json
import shutil
import sys
from pathlib import Path
from verify_brief58 import main, local_pair, expect


def setup(launch):
    def start(directory, *args, **kwargs):
        source = Path(sys.argv[2])
        assert json.loads(source.read_text())['code'] == '600884'
        (directory / '.kline_cache').mkdir()
        shutil.copyfile(source, directory / '.kline_cache/600884.json')
        return launch(directory, *args, current_issuer=True, **kwargs)
    return start


def verify(browser, base, password, root):
    edit, view, key, visitor, *_ = local_pair(browser, base, password)
    (root/'wash-events').touch()
    boot_calls=(root/'wash-events').read_text().count('push;')
    (root/'wash-events').write_text('')
    result = []
    expect.set_options(timeout=45000)
    for page, token, role in [(edit, key, 'edit'), (view, visitor, 'view')]:
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role',"+json.dumps(role)+")")
        reports = []
        def collect(r):
            if '/api/analyze?' in r.url and '600884' in r.url and r.status == 200:
                reports.append(r.json())
        page.on('response', collect)
        page.on("pageerror",lambda err:print(str(err)[:130],flush=True))
        page.goto(base+'/nova/muse-live.html#code=600884',wait_until='domcontentloaded')
        stock = page.locator('#outStock')
        expect(stock.locator('[data-issuer-version]')).to_have_count(1)
        stock.locator('[data-issuer-version] summary').click()
        expect(stock.locator('[data-issuer-excerpt]')).to_have_count(1)
        facts = next(r['issuer'] for r in reports if r.get('issuer',{}).get('phase')=='ready')
        detail = next(r for r in reports if r.get('stockResearch'))
        evidence = facts['supplement']
        assert 'financial' in facts, (root/'period-reads').read_text()
        financial=facts['financial']
        assert financial['code']==facts['code'] and financial['verifiedExternal'] is False
        measured=stock.locator('[data-issuer-financial]').all_text_contents()
        assert len(measured)==3 and financial['reportDate'] in measured[0]
        assert format(financial['values']['operatingCashPerShare'],'.4f') in measured[1]
        assert format(financial['values']['excludedProfitCny']/1e8,'.3f') in measured[2]
        assert detail['stockResearch']['code']==evidence['code']==facts['code']=='600884'
        assert detail['stockResearch']['canTrade'] is facts['canTrade'] is facts['canNotify'] is False
        if role=='view':
            assert 'paper' not in detail
        lines = stock.locator('[data-stock-research]').all_text_contents()
        assert lines and lines==[l['kind']+' · '+l['text'] for l in detail['stockResearch']['lines']]
        assert evidence['excerpt'] in stock.locator('[data-issuer-excerpt]').inner_text()
        assert evidence['edition']==facts['items'][0]['url']
        page.remove_listener('response',collect)
        result.append(dict(role=role,width=page.viewport_size['width'],version=facts['version'],day=detail['asOf'],
                           financial=financial,measured=measured,lines=lines,source=evidence['url'],edition=evidence['edition'],receivedAt=evidence['receivedAt'],
                           sha256=evidence['sha256'],bodyVerified=facts['items'][0]['bodyVerified']))
    assert result[0]['version']==result[1]['version']
    reads=[]
    edit.on('request',lambda r:reads.append(1) if '/api/analyze?view=issuer&code=600884' in r.url else None)
    edit.goto(base+'/nova/index.html#/settings/diagnostics',wait_until='domcontentloaded')
    edit.get_by_label('核验证券代码').fill('600884')
    edit.get_by_role('button',name='查看 40 张卡片数据状态',exact=True).click()
    cards=['C06','C19','C40']
    for card in cards:
        area=edit.locator('[data-card-audit="'+card+'"]')
        expect(area.locator('[data-issuer-version]')).to_have_attribute('data-issuer-version',result[0]['version'],timeout=90000)
        expect(area.locator('[data-issuer-excerpt]')).to_have_attribute('data-issuer-excerpt',result[0]['sha256'])
        area.locator('summary').first.click()
        area.locator('[data-issuer-version] summary').click()
        expect(area.locator('[data-issuer-excerpt]')).to_be_visible()
        panel=area.locator('[data-issuer-financial]')
        expect(panel.first).to_be_visible()
        assert panel.all_text_contents()==result[0]['measured']
        assert panel.first.get_attribute('data-issuer-financial')==result[0]['financial']['sha256']
    assert len(reads)==1,len(reads)
    assert 'push' not in (root/'wash-events').read_text()
    assert (root/'issuer-reads').read_text().splitlines()==['600884']
    assert (root/'period-reads').read_text().splitlines()==['600884']
    return dict(periodReads=1,bootPushEntries=boot_calls,studyPushEntries=0,supplierJobs=1,stock='600884',checks=result,shared=cards,initialReads=len(reads),live=False,modelInference=False)


if __name__=='__main__':
    main(verify,setup)
