"""FAYO_DATA_ROOT=<receipt directory> python scripts/verify-1149-pools-core.py <new-output.json>

Replay the original market on an isolated server. No browser response fixtures.
"""
from pathlib import Path
import hashlib
import json
import os
import shutil
from urllib.parse import urlsplit

from verify_brief58 import main, local_pair, expect
from verify_momentum200 import replay_at

clock = 1797921820000
assets = Path(os.environ['FAYO_DATA_ROOT'])
source = assets/'opening140-1797921626966.json'


def prepare(original):
    def launch(root, *args, **kwargs):
        shutil.copyfile(source, root/'stocks_snapshot.json')
        shutil.copytree(assets/'saved140/.kline_cache', root/'.kline_cache')
        shutil.copytree(assets/'roster', root/'data/exchange-roster')
        return replay_at(original, clock, lambda start: start)(root, *args, **kwargs)
    return launch


def verify(browser, base, password, root):
    editor, viewer, token, visitor, *_ = local_pair(browser, base, password)
    events = root/'wash-events'
    events.write_text('')
    raw = json.loads(source.read_bytes())
    routes = {
        1: ('quant', 'quant-picks'), 10: ('matches', 'v6/matches'),
        2: ('auction', 'auction-resonance'), 3: ('intraday', 'intraday-strong'),
        19: ('wash', 'wash-trend'), 20: ('preseal', 'preseal'), 21: ('shortline', 'shortline')
    }
    private = {'/api/'+path for idx, (_, path) in routes.items() if idx >= 19}
    views = []
    for page, role, key in [(editor, 'edit', token), (viewer, 'view', visitor)]:
        errors, calls, checks = [], [], {}
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.on('request', lambda r: calls.append(urlsplit(r.url).path))
        page.clock.set_fixed_time((clock+30000)/1000)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        page.goto(base+('/m' if role == 'view' else '/'), wait_until='domcontentloaded')
        expect(page.locator('#identityName')).to_contain_text('当前会话')
        page.locator('[data-go="opp"]:visible').first.click()
        stamp, panel = page.locator('#poolStamp'), page.locator('#poolList')
        for i, (name, endpoint) in routes.items():
            tab = page.locator(f'#poolTabs [data-pool="{i}"]')
            if role == 'view' and i >= 19:
                tab.tap()
                expect(stamp).to_have_text('仅编辑可见')
                assert not private.intersection(calls)
                checks[name] = dict(locked=True, privateRequests=0, text=panel.inner_text())
                continue

            def listen():
                return page.expect_response(lambda r: urlsplit(r.url).path == '/api/'+endpoint and
                                            r.request.method == 'GET' and 'scope=close' not in r.url)
            with listen() as response:
                tab.tap() if role == 'view' else tab.click()
            data = response.value.json()
            expect(page.locator('#poolSrc')).to_contain_text("opportunities('"+name+"')", timeout=16000)
            expect(stamp).not_to_have_text('读取中')
            assert response.value.status == 200 and '零命中' not in stamp.inner_text()
            record = checks[name] = dict(stamp=stamp.inner_text(), status=data.get('status'),
                                         day=data.get('snapshotDay'), scanned=data.get('totalScanned'),
                                         completeForScope=data.get('completeForScope'), text=panel.inner_text()[:210])
            if i in (1, 10):
                coverage = data['scanCoverage']
                assert coverage['stockSnapshotVersion'] == raw['snapshotVersion'] and coverage['stockSnapshotAt'] == raw['at']
                assert data['completeForScope'] is coverage['completeForScope'] is False
                record.update(snapshot=data['snapshotId'], coverage=coverage, pages=[], codes=[])
                receipt = panel.locator('[data-pool-receipt="'+name+'"]')
                receipt.locator('summary').click()
                expect(receipt).to_contain_text('扫描范围完整 否')
                total = data['count'] if i == 1 else data['totalStocks']
                while True:
                    if i == 10:
                        assert data['offset'] == len(record['codes']) and data['snapshotId'] == checks['quant']['snapshot']
                        assert data['totalStocks'] == checks['quant']['total'] and data['scanCoverage'] == coverage
                    codes = [r['code'] for r in data['items']]
                    record['codes'].extend(codes)
                    record['pages'].append(len(codes))
                    expect(panel.locator('.face-quote .cd')).to_have_text(record['codes'])
                    expect(panel.locator('[data-pool-count]')).to_contain_text(f"已显示 {len(record['codes'])} / {total} 只")
                    more = panel.get_by_role('button', name='继续加载')
                    if not data.get('hasMore'):
                        expect(more).to_have_count(0)
                        break
                    with listen() as next_page:
                        more.tap() if role == 'view' else more.click()
                    data = next_page.value.json()
                record['total'] = total
                if i == 10:
                    assert len(record['pages']) > 1 and len(set(record['codes'])) == len(record['codes']) == total
                    assert record['codes'][:50] == checks['quant']['codes']
                else:
                    expect(panel.locator('[data-pool-count]')).to_contain_text('仅展示部分结果')
            else:
                expect(stamp).to_have_text('未发布' if i == 19 else '未判定')
                if i == 20:
                    fields=['marketFrozen','freezeUnavailable','snapshotRetained']
                    assert not any(k in data for k in fields)
                    details=panel.locator('[data-pool-receipt=preseal]')
                    details.locator('summary').click()
                    expect(details).to_contain_text('收盘冻结 未知 · 归档缺失 未知 · 保留快照 未知')
                    record.update(missing=fields,readout=details.inner_text())
                if i == 21:
                    assert data['candidates'] == []
                    record.update(candidates=[], generatedAt=data.get('generatedAt'), positiveCandidatesVerified=False)
            print(role, name, record['stamp'], record.get('pages'), flush=True)
        assert not errors, errors
        views.append(dict(role=role, width=page.viewport_size['width'], checks=checks))
        page.close()
    assert not events.read_text()
    return dict(views=views, sourceSha256=hashlib.sha256(source.read_bytes()).hexdigest(), sourceAt=raw['at'],
                replayAt=clock, live=False, physicalDevice=False, notifications=0)


if __name__ == '__main__':
    main(verify, prepare)
