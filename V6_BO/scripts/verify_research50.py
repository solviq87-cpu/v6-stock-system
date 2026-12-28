"""Check archived research in the native workspaces with a disposable server."""
import argparse
import json
from pathlib import Path
import runpy
import shutil
import socket
import tempfile
import time

from playwright.sync_api import expect, sync_playwright

API = '/api/research/'


def verify(browser, base, password, output, news_symbol, cases):
    auth = browser.new_page()
    for _ in range(120):
        try:
            if auth.request.get(base + '/api/lock/status', timeout=700).ok:
                break
        except Exception:
            time.sleep(.25)
    token = auth.request.post(base + '/api/lock/unlock', data={
        'password': password, 'role': 'edit', 'fp': 'FAYO_QA_RESEARCH50'
    }).json()['token']
    result = {'widths': {}, 'routes': {}, 'fields': []}
    for width in (1440, 390):
        page = browser.new_page(service_workers='block', viewport={'width': width, 'height': 960},
                                has_touch=width == 390, is_mobile=width == 390)
        page.set_default_timeout(45000)
        page.add_init_script("localStorage.setItem('qd_device'," + json.dumps(token) +
                             ");localStorage.setItem('qd_role','edit')")
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        sample = result['widths'][str(width)] = {}

        def goto(sub):
            page.goto(base + '/nova/index.html#/lab/' + sub, wait_until='domcontentloaded')
            return page.locator('[data-research-workspace="' + sub + '"]')

        def panel(workspace, name):
            return workspace.locator('section').filter(
                has=page.get_by_role('heading', name=name, exact=True)).last

        def click(scope, label, path, method='GET'):
            with page.expect_response(lambda r: r.url.split('?')[0] == base + API + path
                                      and r.request.method == method) as response:
                scope.get_by_role('button', name=label, exact=True).click()
            payload = response.value.json()
            assert response.value.ok and payload.get('ok') is True, payload.get('error')
            return payload

        def records():
            screen = goto('records')
            screen.get_by_label('股票', exact=True).fill('600519')
            screen.get_by_label('比较来源').select_option('tencent')
            expect(screen.get_by_role('status').first).to_contain_text('已读取', timeout=45000)
            review = click(screen, '比较已存股票', 'workspace', 'POST')
            screen.locator('.fy-record-choice').first.wait_for()
            name = screen.get_by_label('模板名称', exact=True)
            name.locator('xpath=ancestor::details[1]/summary').click()
            title = '本地档案复核' + str(width)
            name.fill(title)
            assert click(screen, '保存当前筛选为模板', 'workspace', 'POST')['ok']
            expect(screen.get_by_label('已有模板')).to_contain_text(title)
            view = page.request.get(base + API + 'workspace?symbol=600519',
                                    headers={'Origin': base, 'Authorization': 'Bearer ' + token}).json()['result']
            preset = next(p for p in view['presets'] if p['name'] == title)
            run = view['selectedRun']
            assert preset['revision'] == 1 and run['symbol'] == preset['symbol'] == '600519'
            assert run['id'] == review['runId'] and run['provider'] == 'tencent'
            assert len(run['bars']) >= 60 and run['tradeDate'] == run['bars'][-1]['date']
            return {'day': run['tradeDate'], 'bars': len(run['bars']), 'run': run['id'], 'templateRevision': 1}

        def sources():
            group = panel(goto('sources'), '建立逐股证据包')
            code = group.get_by_label('证券代码', exact=True)
            code.fill('002077')
            group.get_by_role('button', name='核对原始历史', exact=True).click()
            expect(group.locator('output')).to_contain_text('需要明确选择')
            group.get_by_label('采集来源').select_option('tencent')
            r = click(group, '核对原始历史', 'stock-observations')['result']
            assert r['stock']['symbol'] == '002077' and r['history']['archiveReadOnly'] is True
            title = group.get_by_role('heading', name=r['stock']['name'] + ' 002077', exact=True)
            expect(title).to_be_visible()
            code.fill('600519')
            expect(title).to_have_count(0)
            second = click(group, '核对原始历史', 'stock-observations')['result']
            assert second['stock']['symbol'] == '600519'
            return {'symbols': ['002077', '600519'], 'barCounts': [len(x['stock']['bars']) for x in (r, second)],
                    'provider': 'tencent', 'observationHashes': [x['observation']['observationHash'] for x in (r, second)]}

        def news():
            group = panel(goto('evidence'), '原文证据室')
            code = group.get_by_label('证券代码（留空查看全部）', exact=True)
            code.fill(news_symbol)
            r = click(group, '读取新闻与公告证据', 'news-evidence')['result']
            row = next(row for row in r['rows'] if news_symbol in row['evidence']['securities'])
            assert r['attention']['symbol'] == news_symbol
            title = group.get_by_role('heading', name=row['evidence']['title'], exact=True)
            expect(title.first).to_be_visible()
            playback = group.locator('[data-evidence-replay]')
            replay = click(playback, '读取联动回放', 'evidence-workbench')['result']
            assert replay['symbol'] == news_symbol and replay['asOf'] == r['asOf']
            expect(playback.get_by_role('status').first).to_contain_text(news_symbol)
            code.fill('002077')
            expect(playback).to_have_count(0)
            expect(title).to_have_count(0)
            second = click(group, '读取新闻与公告证据', 'news-evidence')['result']
            assert second['attention']['symbol'] == '002077'
            group.get_by_label('历史截点（北京时间，留空查看当前）').fill('2026-12-17T15:00:01.001')
            expect(playback).to_have_count(0)
            third = click(group, '读取新闻与公告证据', 'news-evidence')['result']
            assert third['attention']['symbol'] == '002077' and third['asOf'] < second['asOf']
            return {'symbols': [news_symbol, '002077'], 'versions': [r['total'], second['total'], third['total']],
                    'source': row['evidence']['source'], 'event': row['eventHash'],
                    'replayRows': len(replay['rows']), 'replayRun': replay['runId']}

        def memory():
            screen = goto('memory')
            group = panel(screen, '个股研究记忆')
            code = group.get_by_label('证券代码', exact=True)
            code.fill('002077')
            stock = page.request.get(base + API + 'stock-observations?view=bars&provider=tencent&symbol=002077',
                                     headers={'Origin': base, 'Authorization': 'Bearer ' + token}).json()['result']
            link = panel(screen, '市场、板块与个股联动')
            link.get_by_text('补充自己的历史资料（可选）', exact=True).click()
            link.get_by_text('或粘贴完整证据', exact=True).click()
            dates = [b['date'] for b in stock['stock']['bars']]
            link.locator('textarea').fill(json.dumps(dict(schemaVersion=1, asOf=stock['asOf'],
                                                          tradeDates=dates, stocks=[stock['stock']])))
            link.get_by_label('保存本次研究版本', exact=True).check()
            linked = click(link, '分析联动证据', 'linked-intelligence', 'POST')['result']
            assert linked['stocks'][0]['memory']['status'] == 'saved' and linked['canTrade'] is False
            received = []
            for symbol in ('002077', '600519'):
                code.fill(symbol)
                expect(group.locator('.fy-signal-research-output')).to_be_empty()
                r = click(group, '读取已归档记忆', 'stock-memory')['result']
                assert r['symbol'] == symbol
                received.append([symbol, r['totalRevisions']])
            assert received[0][1] > 0
            return {'symbolsAndRevisions': received, 'linkedBars': len(dates), 'linkedDay': dates[-1]}

        def agent():
            group = panel(goto('strategies'), '因子与研究代理')
            a = click(group, '读取代理状态', 'agent-status')['agent']
            assert a['researchOnly'] is True and a['canTrade'] is False
            if a['status'] == 'unconfigured':
                expect(group.get_by_text('尚未配置', exact=True)).to_be_visible()
            return {'status': a['status'], 'captureDays': a['captureDays'], 'version': a['version']}

        def shared_templates():
            screen=goto('evidence')
            panel=screen.locator('details.fy-command-selection')
            panel.locator('summary').first.click()
            url=base+API+'evidence-workbench'
            headers={'Authorization':'Bearer '+token,'Origin':base}
            raw='精选评分前'+('3' if width==1440 else '5')+'且涨幅小于5%'
            def action(label):
                with page.expect_response(lambda r:r.url==url and r.request.method=='POST',timeout=15000) as response:
                    panel.get_by_role('button',name=label,exact=True).click()
                return response.value.request.post_data_json,response.value.json()
            def reread():
                with page.expect_response(lambda r:r.url==url+'?mode=templates') as response:
                    panel.get_by_role('button',name='读取共享模板',exact=True).click()
                return response.value.json()['result']
            save='保存本次条件'
            remove='删除 '+raw
            reread()
            command=panel.get_by_label('一句话选股指令',exact=True)
            command.fill(raw)
            first,receipt=action(save)
            assert receipt['ok'] and receipt['result']['revision']==1,receipt.get('error')
            identity=receipt['result']['id']
            def revisions(reply):
                assert not reply.get('readbackUnavailable')
                return [t['revision'] for t in reply['templates'] if t['id']==identity]
            assert revisions(receipt['result'])==[1]
            expect(panel).to_contain_text('已取得服务器持久化回执')
            concurrent={**first,'requestId':'second_device_'+str(width),'expectedRevision':1}
            other=page.request.post(url,data=concurrent,headers=headers).json()
            assert other['ok'] and other['result']['revision']==2,other.get('error')
            assert revisions(other['result'])==[2]
            stale,failed=action(remove)
            assert stale['expectedRevision']==1 and not failed['ok']
            expect(panel).to_contain_text('删除未完成')
            assert not panel.locator('[data-command-template]').count()
            refreshed=reread()
            assert any(t['id']==identity and t['revision']==2 for t in refreshed['templates'])
            deletion,deleted=action(remove)
            assert deleted['ok'] and deleted['result']['revision']==3
            expect(panel).to_contain_text('已删除共享模板')
            replay=page.request.post(url,data=deletion,headers=headers).json()
            assert replay['ok'] and replay['result']['reused'] and replay['result']['revision']==3,replay.get('error')
            assert revisions(deleted['result'])==revisions(replay['result'])==[]
            old=page.request.post(url,data=first,headers=headers).json()['result']
            assert old['reused'] and old['revision']==1 and revisions(old)==[]
            after=reread()
            assert not any(t['id']==identity for t in after['templates'])
            assert [t['revision'] for t in after['removed'] if t['id']==identity]==[3]
            return dict(id=identity,revisions=[1,2,3],staleRejected=True,deleteReused=True,removed=True,oldSaveReplay=old['revision'],activeAfterReplay=revisions(old))

        def preset_replay():
            screen=goto('records')
            screen.get_by_label('股票',exact=True).fill('600519')
            expect(screen.get_by_role('status').first).to_contain_text('已读取',timeout=45000)
            name=screen.get_by_label('模板名称',exact=True)
            name.locator('xpath=ancestor::details[1]/summary').click()
            title='复核模板'+str(width)
            name.fill(title)
            select=screen.get_by_label('已有模板')
            def saved():
                with page.expect_response(lambda r:r.url.startswith(base+API+'workspace?') and r.request.method=='GET') as readback:
                    click(screen,'保存当前筛选为模板','workspace','POST')
                return next(t for t in readback.value.json()['result']['presets'] if t['name']==title)
            one=saved()
            assert one['revision']==1
            expect(select).to_contain_text(title)
            threshold=screen.get_by_label('最低评分',exact=True)
            with page.expect_response(lambda r:r.url.startswith(base+API+'workspace?') and 'minScore=75' in r.url):
                threshold.fill('75')
            expect(screen.get_by_role('status').first).to_contain_text('已读取')
            name.fill(title)
            two=saved()
            assert two['revision']==2 and two['minScore']==75 and one['minScore']==0
            expect(screen.get_by_role('status').first).to_contain_text('已读取')
            select.select_option(title)
            versions=name.locator('xpath=ancestor::details[1]').get_by_label('历史版本')
            versions.select_option('1')
            with page.expect_response(lambda r:r.url.startswith(base+API+'workspace?') and r.request.method=='GET') as readback:
                click(screen,'恢复模板历史','workspace','POST')
            three=next(t for t in readback.value.json()['result']['presets'] if t['name']==title)
            assert three['revision']==3 and three['symbol']==one['symbol']=='600519'
            assert three['minScore']==0
            return dict(symbol=three['symbol'],revisions=[1,2,3],restored=1,minScores=[one['minScore'],two['minScore'],three['minScore']])

        scenarios=[('C24', records), ('FN079', sources), ('C40', news),
                            ('FN085', memory), ('FN092', agent)]
        if cases:
            scenarios.extend([('templates',shared_templates),('presets',preset_replay)])
        for name,check in scenarios:
            if cases and name not in cases:
                continue
            try:
                sample[name] = check()
            except Exception as error:
                sample[name] = {'error': str(error)[:500]}
            print(width, name, sample[name], flush=True)
            output.write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n')
        sample['pageErrors'] = errors
        output.write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n')
        page.close()
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--archive-root', required=True, type=Path)
    parser.add_argument('--news-journal', required=True, type=Path)
    parser.add_argument('--output', required=True, type=Path)
    parser.add_argument('--news-symbol', default='600519')
    parser.add_argument('--case', action='append', default=[])
    args = parser.parse_args()
    launch = runpy.run_path(str(Path(__file__).with_name('check-close-workbench.py')))['launch']
    root = args.archive_root
    with tempfile.TemporaryDirectory() as temp, socket.socket() as sock:
        sock.bind(('127.0.0.1', 0))
        port = sock.getsockname()[1]
        sock.close()
        directory = Path(temp)
        shutil.copytree(args.news_journal, directory / 'data' / 'news-evidence')
        server, password = launch(directory, root / 'fayo-quotes', root / 'ob36' / 'observations',
                                  root / 'fayo-history', port)
        try:
            with sync_playwright() as pl:
                browser = pl.chromium.launch(executable_path=shutil.which('chromium'))
                result = verify(browser, f'http://127.0.0.1:{port}', password, args.output, args.news_symbol, args.case)
            assert not any('error' in value for width in result['widths'].values()
                           for value in width.values() if isinstance(value, dict))
        finally:
            server.terminate()
            server.wait()


if __name__ == '__main__':
    main()
