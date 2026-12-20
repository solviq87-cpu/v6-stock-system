"""Run the native editor and read-only market review against a disposable server."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import shutil
import socket
import subprocess
import tempfile
import time
from urllib.request import urlopen

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def launch(directory, quotes, observations, breadth, port):
    for name in ['public', 'src', 'config', 'scripts', 'strategies', 'server']:
        shutil.copytree(ROOT / name, directory / name)
    for source in [*ROOT.glob('*.js'), ROOT / 'package.json']:
        shutil.copy(source, directory)
    shutil.copytree(quotes / '.kline_cache', directory / '.kline_cache')
    salt, password = secrets.token_hex(16), secrets.token_hex(24)
    digest = hashlib.scrypt(password.encode(), salt=salt.encode(), n=16384, r=8, p=1, dklen=32)
    (directory / 'access.json').write_text(json.dumps(dict(salt=salt, hash=digest.hex(), devices={})))
    env = {k: os.environ[k] for k in ('PATH', 'LANG', 'TZ', 'HTTP_PROXY', 'HTTPS_PROXY', 'NO_PROXY', 'NODE_USE_ENV_PROXY', 'NODE_USE_SYSTEM_CA') if k in os.environ}
    env.update(HOME=str(directory), HOST='127.0.0.1', PORT=str(port), QD_CLOUD='1',
               V6_ISOLATED_BOOT_SMOKE='1', V6_REVIEW_QUOTES_FILE=str(quotes / 'quotes.json'),
               V6_STOCK_OBSERVATIONS_DIR=str(directory / 'observations'),
               V6_LOCAL_BREADTH_DIR=str(breadth), V6_ORDER_ACCOUNTS_DIR=str(directory / 'accounts'))
    shutil.copytree(observations, directory / 'observations')
    process = subprocess.Popen(['node', 'server.js'], cwd=directory, env=env,
                               stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    return process, password


def check_scan(page, base, day, quotes):
    # Exercise both public UI entry points with a private, cold data directory.
    # Use only visible figures and identifiers, never store credentials or account responses.
    panel = page.locator('#outPools details').filter(has_text='收盘复算')
    panel.wait_for(state='attached')
    rows = panel.locator('p').all_text_contents()
    scored = [line for line in rows if '已知项原始分' in line]
    assert scored and all(any(line.startswith(q['code']+' · ') for q in quotes) for line in scored)
    page.goto(base + '/nova/index.html#/lab/strategies')
    for line in scored:
        page.get_by_text(line, exact=True).first.wait_for(state='attached')
    page.goto(base + '/nova/muse-live.html')
    page.locator('#outMarket').filter(has_text=day).wait_for(state='attached')
    return dict(day=day, sample=len(quotes), components=scored)


def verify(browser, base, password, quotes, breadth, scan=False):
    page = browser.new_page(service_workers='block')
    page.set_default_timeout(60000)
    errors = []
    page.on('pageerror', lambda exc: errors.append(str(exc)))
    login = page.request.post(base + '/api/lock/unlock',
                              data=dict(password=password, role='edit', fp='FAYO_QA_CLOSE'))
    token = login.json()['token']
    page.add_init_script("localStorage.setItem('qd_device'," + json.dumps(token) +
                         ");localStorage.setItem('qd_role','edit')")
    page.goto(base + '/nova/muse-live.html')
    day = quotes[0]['tradeDate']
    totals = json.loads((breadth / (day + '.json')).read_text())['summary']
    coverage = str(totals['observed']) + '/' + str(totals['universeSize'])
    page.locator('#outMarket').filter(has_text=coverage).wait_for(state='attached')
    if scan:
        report = check_scan(page, base, day, quotes)
        assert not errors, errors
        return report
    stocks = []
    for row in quotes:
        code = row['code']
        page.locator('#inCode').fill(code)
        page.locator('#btnStock').click()
        page.get_by_text('复核 ' + day + ' 的 36 条规则', exact=True).click()
        page.wait_for_function("document.querySelectorAll('[data-rule]').length===36")
        stock = page.locator('#outStock').inner_text()
        assert code in stock and format(row["price"], ".12g") in stock
        assert '状态=ok' in page.locator('#metaStock').inner_text()
        assert day in page.locator('#metaKline').inner_text()
        basis = page.locator('#outBasis').inner_text()
        assert '/14' in basis and '证据不足' in basis
        stocks.append(dict(code=code, close=row['price'], day=day,
                           rules=page.locator('[data-rule]').count()))
    page.goto(base + '/nova/index.html?symbol=' + quotes[0]['code'] + '#/settings/diagnostics')
    page.get_by_text('核验 40 张卡片', exact=True).click()
    page.wait_for_function("document.querySelectorAll('[data-card-audit]').length===40",
                           timeout=240000)
    cards = page.locator('[data-card-audit]').evaluate_all(
        'els=>els.map(el=>[...el.children].map(c=>c.textContent))')
    assert [card[0][:3] for card in cards] == [f'C{i:02d}' for i in range(1, 41)]
    for width in [1440, 390]:
        page.set_viewport_size(dict(width=width, height=900))
        page.wait_for_function('document.documentElement.scrollWidth <= innerWidth')
    # Exercise the actual editor controls only in the temporary account.
    code = quotes[0]['code']
    page.goto(base + '/nova/index.html#/opportunities/movement')
    summary = page.get_by_text('自选监控', exact=True)
    panel = summary.locator('..')
    count = panel.get_by_role('status')
    remove = panel.get_by_role('button', name=re.compile('移除 .*' + code + '$'))
    summary.click()
    expect(count).to_have_text(re.compile(r'^0 / [1-9]\d* 只$'))
    panel.get_by_label('自选股票代码').fill(code)
    panel.get_by_text('加入自选', exact=True).click()
    expect(remove).to_be_visible()
    page.reload()
    summary.click()
    expect(remove).to_be_visible()
    remove.click()
    expect(count).to_have_text(re.compile(r'^0 / [1-9]\d* 只$'))
    page.reload()
    summary.click()
    expect(count).to_have_text(re.compile(r'^0 / [1-9]\d* 只$'))
    expect(remove).to_have_count(0)
    assert not errors, errors
    return dict(coverage=coverage, stocks=stocks, cards=cards, watch=dict(code=code, countsAfterReload=[1, 0]), widths=[1440, 390])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ['quotes', 'observations', 'breadth', 'report']:
        parser.add_argument(name, type=Path)
    parser.add_argument('--scan', action='store_true', help='Compare C03 and C20 on an archive with positive hits')
    args = parser.parse_args()
    if args.report.exists():
        parser.error('Please supply a new report path.')
    quotes = json.loads((args.quotes / 'quotes.json').read_text())
    assert len(quotes) >= 3 and len({q['code'] for q in quotes}) == len(quotes)
    with tempfile.TemporaryDirectory() as temp, socket.socket() as sock:
        sock.bind(('127.0.0.1', 0))
        port = sock.getsockname()[1]
        sock.close()
        base = 'http://127.0.0.1:' + str(port)
        process, password = launch(Path(temp), args.quotes.resolve(), args.observations.resolve(),
                                   args.breadth.resolve(), port)
        try:
            for _ in range(300):
                if process.poll() is not None:
                    raise RuntimeError('Temporary server exited')
                try:
                    with urlopen(base + '/api/lock/status', timeout=1):
                        break
                except OSError:
                    time.sleep(0.2)
            else:
                raise TimeoutError('Temporary server did not start')
            with sync_playwright() as playwright:
                browser = playwright.chromium.launch(executable_path=shutil.which('chromium'))
                report = verify(browser, base, password, quotes, args.breadth, args.scan)
                browser.close()
            with args.report.open('x') as output:
                json.dump(report, output, ensure_ascii=False, indent=2)
        finally:
            process.terminate()
            try:
                process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()


if __name__ == '__main__':
    main()
