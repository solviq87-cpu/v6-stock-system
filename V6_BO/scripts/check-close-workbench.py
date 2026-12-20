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
    env = {k: os.environ[k] for k in ('PATH', 'LANG', 'TZ', 'HTTP_PROXY', 'HTTPS_PROXY', 'NO_PROXY', 'NODE_USE_ENV_PROXY', 'NODE_USE_SYSTEM_CA', 'V6_CLOSE_HISTORY_DIR', 'V6_BACKGROUND_EVIDENCE_DIR') if k in os.environ}
    env.update(HOME=str(directory), HOST='127.0.0.1', PORT=str(port), QD_CLOUD='1',
               V6_ISOLATED_BOOT_SMOKE='1', V6_REVIEW_QUOTES_FILE=str(quotes / 'quotes.json'),
               V6_STOCK_OBSERVATIONS_DIR=str(directory / 'observations'),
               V6_LOCAL_BREADTH_DIR=str(breadth), V6_ORDER_ACCOUNTS_DIR=str(directory / 'accounts'))
    shutil.copytree(observations, directory / 'observations')
    if os.environ.get('V6_REVIEW_POOL_FILE'):
        receipt = json.loads(Path(os.environ['V6_REVIEW_POOL_FILE']).read_text())
        report = receipt['result']
        assert receipt['ok'] is True and re.fullmatch(r'\d{4}-\d{2}-\d{2}', report['day'])
        archive = directory / 'data' / 'close-review-reports'
        archive.mkdir(parents=True, exist_ok=True)
        (archive / (report['day'] + '.json')).write_text(json.dumps(report))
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


def verify(browser, base, password, quotes, breadth, scan=False, delta=False, business=False, pools=False):
    page = browser.new_page(service_workers='block')
    page.set_default_timeout(60000)
    errors = []
    page.on('pageerror', lambda exc: errors.append(str(exc)))
    login = page.request.post(base + '/api/lock/unlock',
                              data=dict(password=password, role='edit', fp='FAYO_QA_CLOSE'))
    token = login.json()['token']
    page.add_init_script("localStorage.setItem('qd_device'," + json.dumps(token) +
                         ");localStorage.setItem('qd_role','edit')")
    meta = None
    if os.environ.get('V6_CLOSE_HISTORY_DIR'):
        for _ in range(120):
            state = page.request.get(base + '/api/state', headers={'Authorization': 'Bearer ' + token}).json()
            meta = state.get('closeScan')
            if meta:
                break
            time.sleep(.5)
        assert meta, 'No verified historical scan'
    page.goto(base + '/nova/muse-live.html')
    day = quotes[0]['tradeDate']
    totals = json.loads((breadth / (day + '.json')).read_text())['summary']
    coverage = str(totals['observed']) + '/' + str(totals['universeSize'])
    page.locator('#outMarket').filter(has_text=coverage).wait_for(state='attached')
    if pools:
        assert meta and meta['day'] == day
        headers = {'Authorization':'Bearer '+token, 'Origin':base}
        def post(route, data):
            response = page.request.post(base+'/api/'+route, headers=headers, data=data).json()
            assert response.get('ok') is True, (route, response.get('error'))
            return response
        config = page.request.get(base+'/api/config', headers=headers).json()
        assert config['writable'] and config['favoriteWorkspaces'] == []
        saved = post('config', dict(expectedRevision=config['revision'],favoriteWorkspaces=['strategy']))
        assert saved['revision'] == config['revision']+1 and saved['favoriteWorkspaces'] == ['strategy']
        viewer = secrets.token_hex(18)
        post('lock/setup', dict(currentPassword=password,password=viewer,role='view'))
        pending = post('lock/unlock', dict(password=viewer,role='view',fp='FAYO_QA_VIEW'))
        assert pending['pending']
        def list_pending():
            listing = post('lock/pending-list', {})
            assert len(listing['list']) == listing['stats']['pending']
            for row in listing['list']:
                assert row['name'] and row['req'] and 0 < row['ts'] <= time.time()*1000
            return listing

        def approve(req, allow):
            return page.request.post(base+'/api/lock/pending-approve', headers=headers,
                                     data=dict(req=req, allow=allow)).json()

        def poll(req):
            return page.request.get(base+'/api/lock/pending-status?req='+req).json()

        before = list_pending()
        assert len(before['list']) == 1 and before['list'][0]['req'] == pending['req']
        assert approve(pending['req'], 'allow')['ok'] is False
        assert list_pending()['list'] == before['list']
        approved = approve(pending['req'], True)
        assert approved['state'] == 'allowed' and approved['name'] == before['list'][0]['name']
        assert approve(pending['req'], False)['ok'] is False
        assert list_pending()['recent'][0]['state'] == 'allowed'
        status = poll(pending['req'])
        assert status['role'] == 'view' and poll(pending['req'])['state'] == 'gone'
        other = post('lock/unlock',dict(password=viewer,role='view',fp='FAYO_QA_SECOND'))
        rows = list_pending()['list']
        assert len(rows)==1 and rows[0]['req']==other['req']
        for bearer in ('',status['token']):
            for route, body in [('pending-list',{}), ('pending-approve',dict(req=other['req'],allow=True))]:
                denied = page.request.post(base+'/api/lock/'+route,
                    headers={'Origin':base,'Authorization':'Bearer '+bearer} if bearer else {'Origin':base},data=body).json()
                assert denied.get('locked') is True and denied.get('ok') is not True and 'list' not in denied and 'token' not in denied
        assert list_pending()['list'] == rows
        assert approve(other['req'],False)['state']=='denied'
        assert poll(other['req'])['state']=='denied' and approve(other['req'],True)['ok'] is False
        after = list_pending()
        assert not after['list'] and after['recent'][0]['state']=='denied'
        access = dict(deniedWithoutAccess=True, viewerWriteDenied=True, malformedPreserved=True,
                      approvedOnce=True, duplicateRejected=True, deniedRetained=True,
                      counts=[len(before['list']),len(after['list'])])
        for _ in range(30):
            fresh = page.request.get(base+'/api/state', headers=headers).json()
            if fresh.get('configRevisionHint') == saved['revision']:
                break
            time.sleep(.25)
        assert fresh.get('configRevisionHint') == saved['revision']
        result = page.evaluate("""async ({code,viewer})=>{
          const {createClient}=await import('/nova/client.js');
          const {readCardEvidence}=await import('/nova/card-audit.mjs');
          const routes={},fields=[];
          for(const role of ['edit','view']){
            const paths=role==='edit'?['/api/state','/api/v6/matches']:['/api/analyze'];
            const {api}=createClient(role==='edit'?{}:{getToken:()=>viewer});
            const read=async (...args)=>{
              const r=await api(...args);
              if(role==='view' && args[0].startsWith('/api/analyze') &&
                (r.code!==code || 'paper' in r || !r.paperHidden))throw Error('paper permission');
              return r;
            };
            const {cards}=await readCardEvidence({api:read,role,code,onlyPaths:paths,signal:new AbortController().signal});
            for(const c of cards){
              for(const r of c.routes)if(paths.includes(r.path))routes[r.path]=r.reason;
              for(const f of c.fields)if(paths.includes(f.route)){
                fields.push([c.cardId,f.route,f.field,f.state]);
              }
            }
          }
          return {routes,fields};
        }""",dict(code=quotes[0]['code'],viewer=status['token']))
        assert len(result['routes']) == 3 and result['fields']
        result.update(day=day, configRevision=saved['revision'], closeScan=meta, viewerPaperMasked=True, access=access)
    if business:
        assert meta and meta['day'] == day
        result = page.evaluate("""async day=>{
          const {createClient}=await import('/nova/client.js');
          const {readCardEvidence}=await import('/nova/card-audit.mjs');
          const {api}=createClient(),watch='/api/fast-stock-moves/watch',work='/api/research/evidence-workbench';
          const data=await api('/api/strategy/dashboard?scope=close&day='+day);
          const {code,name,price}=data.items[0];
          const condition={direction:'above',price,approachDistance:0,expiresAt:Date.now()+86400000};
          const post=(path,body)=>api(path,{method:'POST',body});
          const raw='精选评分前5且股价低于20元';
          await post(watch,{code,enabled:true,condition});
          await post(work,{action:'save-template',raw,requestId:crypto.randomUUID(),expectedRevision:0});
          const reload=await api(watch),templates=(await api(work+'?mode=templates')).result.templates;
          const row=reload.items.find(x=>x.code===code);
          if(!name||row?.name!==name||Object.keys(condition).some(k=>condition[k]!==row?.condition?.[k])||
            templates.length!==1||templates[0].raw!==raw)throw Error('business readback mismatch '+JSON.stringify([code,name,row]));
          const paths=[watch,work],routes={},fields=[];
          const {cards}=await readCardEvidence({api,code,onlyPaths:paths,role:'edit',signal:new AbortController().signal});
          for(const c of cards){
            for(const r of c.routes)if(paths.includes(r.path))routes[r.path]=r.reason;
            for(const f of c.fields)if(paths.includes(f.route))fields.push([c.cardId,f.route,f.field,f.state]);
          }
          return {routes,fields,watch:row,raw,snapshotId:data.snapshotId};
        }""", day)
        assert len(result['routes']) == 2 and result['snapshotId'] == meta['snapshotId']
        page.locator('#inCode').fill(quotes[0]['code'])
        page.locator('#btnStock').click()
        expect(page.locator('#metaKline')).to_contain_text('实报成交额', timeout=30000)
        result['chart'] = page.locator('#metaKline').text_content()
        assert not errors, errors
        return dict(day=day, **result)
    if delta:
        assert meta
        result = page.evaluate("""async code=>{
          const {createClient}=await import('/nova/client.js');
          const {readCardEvidence}=await import('/nova/card-audit.mjs');
          const {api}=createClient(),paths=['paper/ledger','research/news-evidence','research/shortline',
            'research/agent-status','lock/devices','auction-resonance','wash-trend','intraday-strong','kline']
            .map(x=>'/api/'+x);
          let bar=null;
          async function read(url,opts){
            const v=await api(url,opts);
            if(url.startsWith('/api/kline?')){
              const {source,amountMethod,amountUnit,receivedAt}=v.dataQuality;
              const {date,close,volume,amount}=v.rows.at(-1);
              bar={code:v.code,date,close,volume,amount,source,amountMethod,amountUnit,receivedAt};
            }
            return v;
          }
          const {cards}=await readCardEvidence({api:read,code,role:'edit',onlyPaths:paths,signal:new AbortController().signal});
          const routes={},fields=[];
          for(const c of cards){
            for(const r of c.routes)if(paths.includes(r.path))routes[r.path]=r.reason;
            for(const f of c.fields)if(paths.includes(f.route))fields.push([c.cardId,f.route,f.field,f.state]);
          }
          if(Object.keys(routes).length!==paths.length)throw Error('missing read');
          return {routes,fields,bar};
        }""", quotes[0]['code'])
        assert not errors, errors
        return dict(day=day, **result)
    if scan:
        report = check_scan(page, base, day, quotes)
        assert not errors, errors
        return report
    stocks = []
    if meta:
        linked = {}
        for kind, key in [('matches', 'matched'), ('scores', 'scored')]:
            if kind == 'scores':
                page.goto(base + '/nova/index.html#/lab/strategies')
            node = page.locator('[data-close-scan="' + kind + '"]').first
            total = meta['counts'][key]
            expect(node).to_contain_text('已读 ' + str(min(50, total)) + '/' + str(total), timeout=60000)
            for offset in range(50, total, 50):
                node.get_by_text('加载更多', exact=True).click()
                expect(node.locator('details')).to_have_count(min(offset+50, total), timeout=20000)
            titles = node.locator('summary').all_text_contents()
            codes = [re.search(r'(?<!\d)\d{6}(?!\d)', title)[0] for title in titles]
            assert len(set(codes)) == total == len(titles)
            if kind == 'scores':
                assert all(title.startswith(str(i+1)+' · ') for i, title in enumerate(titles))
            linked[kind] = dict(rows=total, pages=(total+49)//50, first=titles[:3])
            if total:
                node.locator('summary').first.click()
                expect(node.locator('details').first).to_contain_text(day)
                if kind == 'scores':
                    expect(node.locator('details').first).to_contain_text('今日换手')
                for width in [390, 1440]:
                    page.set_viewport_size(dict(width=width, height=900))
                    page.wait_for_function('document.documentElement.scrollWidth <= innerWidth')
    if meta:
        page.goto(base + '/nova/index.html#/lab/learning')
        page.get_by_text('已有学习进度', exact=True).first.click()
        page.get_by_text('核对收盘样本标签', exact=True).first.click()
        page.get_by_text('下一根前复权日线涨幅').first.wait_for()
    if pools:
        assert not errors, errors
        return dict(**result, linked=linked)
    if meta and os.environ.get('V6_BACKGROUND_EVIDENCE_DIR'):
        page.goto(base + '/nova/index.html#/pulse/etf')
        page.get_by_text('查看深交所月报原表').first.wait_for(state='attached')
    for row in ([] if meta else quotes):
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
    if meta:
        assert not errors, errors
        if os.environ.get('V6_REVIEW_POOL_FILE'):
            assert any('封板率' in line for line in cards[39]), cards[39]
        routes = {}
        fields = []
        for card in cards:
            match = re.search(r'字段符合 (\d+)/(\d+)', card[0])
            if match:
                fields.append(tuple(map(int, match.groups())))
            for line in card[1:]:
                parts = line.split(' · ')
                if (line.startswith('/api/') and len(parts) > 1 and
                        parts[1].startswith(('已读取', '业务条件', '回包未通过', 'HTTP ', '请求失败'))):
                    assert routes.setdefault(parts[0], parts[1]) == parts[1]
        passed = sum(v == '已读取' for v in routes.values())
        actual = sum(a for a, _ in fields)
        assert len(routes) == 68 and sum(b for _, b in fields) == 297
        totals = dict(read=passed, outstandingRoutes=len(routes)-passed, exactFields=actual,
                      outstandingFields=297-actual, contractedCards=len(fields))
        return dict(coverage=coverage, totals=totals, linked=linked, closeScan=meta, cards=cards, widths=[1440, 390])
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
    parser.add_argument('--pools', action='store_true', help='Read dated matches, dashboard and permission-bound fields')
    parser.add_argument('--business', action='store_true', help='Verify editor saves against a real ranked security')
    parser.add_argument('--delta', action='store_true', help='Only read the affected close, ledger and research contracts')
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
                report = verify(browser, base, password, quotes, args.breadth, args.scan, args.delta, args.business, args.pools)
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
