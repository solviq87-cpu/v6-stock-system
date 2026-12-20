"""Check the research agent journal in the two private native workbenches."""
from pathlib import Path
import json
import runpy
import shutil
import socket
import subprocess
import sys
import tempfile
import time
from unittest.mock import patch
from urllib.request import urlopen

from playwright.sync_api import expect, sync_playwright
from verify_wash55 import local_pair

HERE = Path(__file__).resolve().parent
STATUS = '/api/research/agent-status'


def record_source(root, archive):
    # The actual local agent receives no provider configuration or model.
    code = """
    const fs = require('fs');
    const config = JSON.parse(fs.readFileSync('config/factor-research-agent.example.json','utf8')
        .replaceAll('/srv/v6-research', process.argv[1]));
    const agent = require('./src/core/factor-research-agent');
    let evidence=null;
    if(process.argv[2]){
      const {readObservedStock}=require('./src/core/stock-observation-store');
      const stocks=['002077','600519'].map(symbol=>readObservedStock(process.argv[2],symbol,
        {provider:'tencent',priceBasis:'unadjusted'}).stock);
      const asOf=stocks[0].bars.at(-1).date,observedAt=Math.max(...stocks.map(s=>s.observedAt));
      if(!stocks.every(s=>s.bars.at(-1).date===asOf&&s.observedAt>Date.parse(asOf+'T23:59:59+08:00')))
        throw Error('requires genuinely late observations');
      const history={schemaVersion:1,source:'imported',provider:'tencent',datasetId:'late-observations',
        asOf,observedAt,priceBasis:'unadjusted',stocks};
      fs.mkdirSync(require('path').dirname(config.cycle.historyFile),{recursive:true});
      fs.writeFileSync(config.cycle.historyFile,JSON.stringify(history),{mode:0o600});
      evidence={asOf,observedAt,stocks:stocks.map(s=>({symbol:s.symbol,bars:s.bars.length,observedAt:s.observedAt})),
        digest:require('crypto').createHash('sha256').update(JSON.stringify(history)).digest('hex')};
    }
    if (agent.runAgent(config, {apply:true}).status!=='needs-data') throw Error('unexpected agent state');
    if([config.cycle.modelDir,config.cycle.captureDir].some(p=>fs.existsSync(p)))throw Error('unexpected training');
    console.log(JSON.stringify([agent.readAgentStatus(config.outputDir),evidence]));
    """
    return json.loads(subprocess.check_output(['node', '-e', code, str(root), archive], cwd=HERE.parent))


def check(browser, base, password, root, archive):
    editor, _, token, visitor, origin, headers = local_pair(browser, base, password)
    url = base + STATUS
    journal = root / 'agent-memory'
    for auth in [origin, dict(origin, Authorization='Bearer ' + visitor)]:
        assert editor.request.get(url, headers=auth).json().get('locked')
    assert editor.request.post(url, headers=headers, data={}).status == 405
    assert not journal.exists()
    events = root / 'wash-events'
    events.write_text('')
    results = []
    state = None
    for width in [1440, 390]:
        for route, label in [('strategies', '读取代理状态'), ('learning', '读取研究代理状态')]:
            entry = base + '/nova/index.html#/lab/' + route
            for role, key in [('view', visitor), ('edit', token)]:
                print(width, route, role, flush=True)
                page = browser.new_page(service_workers='block', viewport=dict(width=width,height=970),
                                        is_mobile=width == 390, has_touch=width == 390)
                page.add_init_script("localStorage.setItem('qd_device'," + json.dumps(key) +
                                     ");localStorage.setItem('qd_role'," + json.dumps(role) + ")")
                page.route('**/*', lambda r: r.continue_() if r.request.url.startswith(base + '/') else r.abort())
                reads = []
                page.on('request', lambda r: reads.append(r.method) if r.url == url else None)
                page.goto(entry, wait_until='domcontentloaded')
                expect(page.locator('main')).to_be_visible()
                control = page.get_by_role('button', name=label, exact=True)
                progress = page.get_by_role('button', name='已有学习进度', exact=True)
                if route == 'learning' and (role == 'edit' or progress.count()):
                    progress.click()
                if role == 'view':
                    if control.count():
                        expect(control).to_be_disabled()
                    assert not reads
                    results.append(dict(width=width, route=route, role=role, requests=reads))
                    page.close()
                    continue
                panel = page.locator('.fy-signal-research-bench').filter(has=control)
                output = panel.locator('.fy-signal-research-output')

                def run(expected):
                    with page.expect_response(lambda r: r.url == url) as response:
                        control.click()
                    reply = response.value
                    assert reply.ok and 'no-store' in reply.headers['cache-control']
                    data = reply.json()
                    assert data['ok'] and data['agent']['status'] == expected
                    assert str(root) not in reply.text()
                    expect(output.locator('.fy-research-facts').first).to_be_visible()
                    return data

                if state is None:
                    run('unconfigured')
                    expect(output).to_contain_text('尚未配置研究数据')
                    expect(output).to_contain_text('待核验')
                    assert not journal.exists()
                    state, evidence = record_source(root, archive)
                    event, = journal.glob('event-*.json')
                    source = event.read_bytes()
                data = run('needs-data')
                assert data['agent'] == state
                assert all(state[k] is False for k in ('autoPromotion','canNotify','canTrade','eligibleForPromotion','productionWeightsChanged'))
                expect(output).to_contain_text(state['eventFingerprint'])
                expect(output).to_contain_text('等待今天收盘后带来源的数据')
                expect(output).to_contain_text('尚无影子研究结果')
                expect(output).to_contain_text('自动晋级')
                expect(output).to_contain_text('禁止')
                for factor in data['catalog']:
                    expect(output).to_contain_text(factor['formula'])
                page.route(url, lambda r: r.abort('connectionreset'), times=1)
                control.click()
                expect(control).to_be_enabled()
                expect(output).to_be_empty()
                assert event.read_bytes() == source
                event.write_bytes(source[:10])
                try:
                    run('blocked-invalid-agent-journal')
                    expect(output).to_contain_text('研究记忆校验未通过')
                    expect(output).not_to_contain_text(state['eventFingerprint'])
                    assert event.read_bytes() == source[:10]
                finally:
                    event.write_bytes(source)
                recovered = run('needs-data')
                assert recovered == data and event.read_bytes() == source
                expect(output).to_contain_text(state['eventFingerprint'])
                expect(output).to_contain_text('未改变生产权重')
                assert reads == ['GET'] * (5 if not any(r['role']=='edit' for r in results) else 4)
                results.append(dict(width=width, route=route, role=role, requests=reads,
                                    recovered=True, invalidJournalRejected=True, digest=state['eventFingerprint']))
                page.close()
    assert not events.read_text()
    return dict(scope='disposable local agent with no current-day input or model', lateHistory=evidence, denied=['anonymous','viewer'],
                emptyUnconfigured=True, state=state, factors=[f['id'] for f in data['catalog']],
                browser=results, pushCalls=0)


def main():
    launch = runpy.run_path(str(HERE / 'check-close-workbench.py'))['launch']
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        with socket.socket() as sock:
            sock.bind(('127.0.0.1',0))
            port = sock.getsockname()[1]
        base = f'http://127.0.0.1:{port}'
        original = subprocess.Popen

        def private_launch(*args, **kwargs):
            kwargs['env']['V6_FACTOR_AGENT_DIR'] = str(root / 'agent-memory')
            return original(*args, **kwargs)

        with patch.object(subprocess, 'Popen', private_launch):
            process, password = launch(root, None, None, None, port, measure_wash=True)
        try:
            for _ in range(120):
                assert process.poll() is None
                try:
                    with urlopen(base + '/api/lock/status', timeout=1):
                        break
                except OSError:
                    time.sleep(.25)
            else:
                raise TimeoutError('temporary service did not start')
            with sync_playwright() as pl:
                browser = pl.chromium.launch(executable_path=shutil.which('chromium'))
                result = check(browser, base, password, root, sys.argv[2] if len(sys.argv)>2 else '')
                browser.close()
            with Path(sys.argv[1]).open('x') as out:
                json.dump(result, out, ensure_ascii=False, indent=2)
        finally:
            process.terminate()
            process.wait(timeout=20)


if __name__ == '__main__':
    main()
