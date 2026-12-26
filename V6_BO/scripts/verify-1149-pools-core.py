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
    expect.set_options(timeout=30000)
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
    # Original Issue #168 order is independent from the four Phoenix groups.
    original = ('ranked quant auction intraday relay-first relay-second relay-next movement '
                'conditions focused matches trend ztpre scan steady smallyang pre buzhang '
                'limits wash preseal shortline').split()
    groups = {
        '精选与扫描': 'ranked quant matches scan conditions',
        '盘中与短线': 'intraday auction preseal shortline movement focused',
        '趋势形态': 'trend wash steady smallyang ztpre pre',
        '连板接力': 'relay-first relay-second relay-next buzhang limits'
    }
    order = ' '.join(groups.values()).split()
    assert len(order) == len(set(order)) == 22 and set(order) == set(original)
    views = []
    for page, role, key in [(editor, 'edit', token), (viewer, 'view', visitor)]:
        errors, calls, checks = [], [], {}
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.on('request', lambda r: calls.append(urlsplit(r.url).path))
        states = []
        page.route('**/*', lambda r: r.fallback() if r.request.url.startswith(base+'/') else r.abort())
        page.on('response', lambda r: states.append(r) if urlsplit(r.url).path == '/api/state' and r.status == 200 else None)
        page.clock.set_fixed_time((clock+30000)/1000)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        page.goto(base+('/m' if role == 'view' else '/'), wait_until='domcontentloaded')
        expect(page.locator('#identityName')).to_contain_text('当前会话')
        page.locator('[data-go="opp"]:visible').first.click()
        stamp, panel = page.locator('#poolStamp'), page.locator('#poolList')
        expect(page.locator('#poolTabs .pool-group')).to_have_count(4)
        assert states
        source_detail = page.locator('#poolSrc')
        page.locator('details.tech-detail:has(#poolSrc) > summary').click()
        expect(source_detail).to_be_visible()
        snapshots = {}

        def state_projection():
            snapshot = states[-1]
            if snapshot not in snapshots:
                state = snapshot.json()
                assert state['sessionRole'] == role
                # Feed only the actual HTTP response to the original state consumers.
                projection = page.evaluate(r'''async state=>{
                    const m=await import('/nova/market.js'), rows={};
                    for(const def of m.POOLS){
                        const [id,,,route,access]=def;
                        if(!route.startsWith('state:')||(access==='edit'&&state.sessionRole!=='edit'))continue;
                        const picks=id==='ranked' ? m.partitionResearchPicks(m.selectResearchPicks(state)).selected
                            :m.poolStateResult(def,state).items;
                        rows[id]=Array.from(new Set(picks.map(r=>String(r.code||r.symbol||'')
                             .replace(/\D/g,'').slice(-6)).filter(code=>/^\d{6}$/.test(code))));
                    }
                    return rows;
                }''', state)
                snapshots[snapshot] = (hashlib.sha256(snapshot.body()).hexdigest(), projection)
            return snapshots[snapshot]

        for group, ids in groups.items():
            section = page.locator('#poolTabs .pool-group').filter(has=page.locator('summary', has_text=group))
            expect(section).to_have_count(1)
            indices = section.locator('[data-pool]').evaluate_all('els=>els.map(e=>+e.dataset.pool)')
            assert indices == [order.index(key) for key in ids.split()]
        for name in order:
            i = original.index(name)
            group = next(g for g,v in groups.items() if name in v.split())
            section = page.locator('#poolTabs .pool-group').filter(has=page.locator('summary', has_text=group))
            tab = section.locator(f'[data-pool="{order.index(name)}"]')
            if not tab.is_visible():
                section.locator('summary').click()
            expect(tab).to_be_visible()
            if i not in routes:
                tab.tap() if role == 'view' else tab.click()
                expect(page.locator('#poolSrc')).to_contain_text("opportunities('"+name+"')", timeout=16000)
                expect(stamp).not_to_have_text('读取中')
                if role == 'view' and name.startswith('relay-'):
                    expect(stamp).to_have_text('仅编辑可见')
                    assert not panel.locator('.face-quote .cd').count()
                else:
                    expect(stamp).not_to_have_text('仅编辑可见')
                    expect(stamp).not_to_have_text('读取失败')
                digest, projection = state_projection()
                visible = panel.locator('.face-quote .cd').all_inner_texts()
                if name in projection:
                    assert visible == projection[name], (name, visible, projection[name])
                else:
                    assert role == 'view' and name.startswith('relay-') and not visible
                expect(source_detail).to_be_visible()
                checks[name] = dict(stamp=stamp.inner_text(), summary=source_detail.inner_text(),
                                    stateSha256=digest, displayed=len(visible), text=panel.inner_text()[:150])
                print(role, name, checks[name]['stamp'], checks[name]['displayed'], flush=True)
                continue
            assert routes[i][0] == name
            endpoint = routes[i][1]
            if role == 'view' and i >= 19:
                tab.tap()
                expect(stamp).to_have_text('仅编辑可见')
                assert not private.intersection(calls)
                expect(source_detail).to_contain_text("opportunities('"+name+"')")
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
                                         endpoint='/api/'+endpoint, summary=source_detail.inner_text(),
                                         firstResponseSha256=hashlib.sha256(response.value.body()).hexdigest(),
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
        assert set(checks) == set(original)
        for name, item in checks.items():
            item.update(task=f'POOL{original.index(name)+1:02}',
                        group=next(g for g,v in groups.items() if name in v.split()))
        assert not errors, errors
        views.append(dict(role=role, width=page.viewport_size['width'], checks=checks))
        page.close()
    assert not events.read_text()
    return dict(views=views, sourceSha256=hashlib.sha256(source.read_bytes()).hexdigest(), sourceAt=raw['at'],
                replayAt=clock, live=False, physicalDevice=False, notifications=0)


if __name__ == '__main__':
    main(verify, prepare)
