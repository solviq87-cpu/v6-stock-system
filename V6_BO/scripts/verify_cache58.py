"""Save and read retained histories on a disposable server, without moving observation clocks."""
from pathlib import Path
import json
import runpy
import shutil
import socket
import sys
import tempfile
import time
from urllib.request import urlopen

from playwright.sync_api import expect, sync_playwright
from verify_wash55 import local_pair

CODES = ['002045','600519']


def open_research_card(page,base,width,card='C31',label='内存扫描、磁盘保存与回读'):
    page.route('**/*',lambda route:route.continue_() if route.request.url.startswith(base+'/') else route.abort())
    page.goto(base+('/m' if width==390 else '/'),wait_until='domcontentloaded')
    if width==390:page.locator('#bottomMore').click()
    target=page.locator(('#sideDrawer' if width==390 else '.desk-groups')+' [data-anchor=card-'+card+']').first
    group=target.locator('xpath=../..')
    if 'open' not in group.get_attribute('class'):group.locator('.dgroup-head').first.click()
    target.click()
    page.get_by_role('link',name=label,exact=True).click(timeout=6000)
    expect(page).to_have_url(base+'/nova/index.html#/lab/backtest'+('?focus=cache' if card=='C31' else ''))


def check(browser,base,password,root,history):
    editor,_,token,visitor,origin,headers=local_pair(browser,base,password)
    endpoint=base+'/api/research/disk-save'
    archive=root/'data'/'research-kline-cache'
    for who in [origin,dict(origin,Authorization='Bearer '+visitor)]:
        assert not editor.request.post(endpoint,headers=who,data=dict(codes=CODES)).json().get('ok')
    assert not list(archive.glob('*.json'))
    for code in CODES:
        raw=editor.request.get(base+'/api/kline',params={'code':code,'n':60},headers=headers).json()
        assert raw['ok'] and raw['dataQuality']['receivedAt']==history[code]['receivedAt']
    report={'scope':'temporary research disk, retained Tencent forward-adjusted observations only',
            'viewerAndAnonymousDenied':True,'widths':{}}
    for width in [1440,390]:
        page=browser.new_page(service_workers='block',viewport=dict(width=width,height=960),has_touch=width==390,is_mobile=width==390)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        open_research_card(page,base,width)
        cache=page.locator('[data-research-workspace="backtest"] .fy-signal-research-bench').filter(
            has=page.get_by_role('heading',name='服务端历史库',exact=True))
        code_field=cache.get_by_placeholder('600519,000001',exact=True)
        output=cache.locator('.fy-signal-research-output')
        calls=[]
        page.on('request',lambda x:calls.append(x.method) if x.url==endpoint else None)
        code_field.fill(','.join(CODES))
        page.once('dialog',lambda d:d.dismiss())
        cache.get_by_role('button',name='保存指定历史到磁盘',exact=True).click()
        expect(cache).to_contain_text('已取消，未写入磁盘')
        assert not calls
        def run(label,path,codes):
            if path=='disk-save':page.once('dialog',lambda d:d.accept())
            code_field.fill(','.join(codes))
            with page.expect_response(lambda r:r.url==base+'/api/research/'+path) as reply:
                cache.get_by_role('button',name=label,exact=True).click()
            data=reply.value.json()
            assert data['ok'],data.get('error')
            return data
        def save(codes):
            return run('保存指定历史到磁盘','disk-save',codes)
        first=save([CODES[0],'600001'])
        assert [x['code'] for x in first['skipped']]==['600001']
        expect(output).to_contain_text('已保存 1 只 · 未保存 1 只')
        saved=save(CODES)
        expect(output).to_contain_text('磁盘原件回读一致 2 只')
        assert calls==['POST','POST'] and saved['readbackCount']==2
        assert not saved['skipped'] and [x['code'] for x in saved['saved']]==CODES
        assert first['saved'][0]==saved['saved'][0]
        expect(output).to_contain_text('已保存 2 只 · 未保存 0 只')
        for row in saved['saved']:
            code=row['code']
            src=history[code]
            packet=json.loads((archive/(code+'.json')).read_text())
            assert packet['hash']==row['hash'] and packet['payload']['rows']==src['rows']
            assert row['observedAt']==src['receivedAt'] and row['provider']==src['src']=='tx'
            assert row['priceBasis']==src['adjust']=='qfq' and row['bars']==len(src['rows'])
            assert row['from']==src['rows'][0]['date'] and row['to']==src['rows'][-1]['date']
            expect(output).to_contain_text(row['hash'])
            expect(output).to_contain_text(row['from']+' 至 '+row['to'])
        expect(output).to_contain_text('前复权 (qfq)')
        read=run('磁盘形态扫描','disk-scan',CODES)
        assert read['accepted']==2 and read['selected']==2 and not read['skipped']
        for item,row in zip(read['cacheEvidence'],saved['saved']):
            assert item['symbol']==row['code'] and all(item[k]==row[k] for k in ('from','to','observedAt','bars','priceBasis','provider'))
            expect(output).to_contain_text(item['symbol'])
        report['widths'][width]=dict(cancelledBeforeWrite=True,readbackCount=saved['readbackCount'],saved=saved['saved'],skipped=first['skipped'],read=read['cacheEvidence'])
        page.close()
    assert report['widths'][1440]==report['widths'][390]
    return report


def main():
    launch=runpy.run_path(str(Path(__file__).with_name('check-close-workbench.py')))['launch']
    with tempfile.TemporaryDirectory() as temp:
        root=Path(temp)
        (root/'.kline_cache').mkdir()
        history={}
        for code in CODES:
            file=Path(sys.argv[1])/(code+'.json')
            shutil.copy(file,root/'.kline_cache')
            history[code]=json.loads(file.read_text())
        with socket.socket() as sock:
            sock.bind(('127.0.0.1', 0))
            port = sock.getsockname()[1]
        base = f'http://127.0.0.1:{port}'
        process, password = launch(Path(temp), None, None, None, port)
        try:
            for _ in range(100):
                assert process.poll() is None
                try:
                    with urlopen(base + '/api/lock/status', timeout=1):
                        break
                except OSError:
                    time.sleep(.25)
            else:
                raise TimeoutError('Temporary server did not start')
            with sync_playwright() as playwright:
                browser = playwright.chromium.launch(executable_path=shutil.which('chromium'))
                result = check(browser, base, password, root, history)
                browser.close()
            with Path(sys.argv[2]).open('x') as output:
                json.dump(result, output, ensure_ascii=False, indent=2)
        finally:
            process.terminate()
            try:
                process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()


if __name__ == '__main__':
    main()
