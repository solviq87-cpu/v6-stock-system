"""Use the editor's original desk, with local authorization and no account or notice channel."""
import json
from verify_brief58 import expect, local_pair, main


def verify(browser, base, password, root):
    page, _, token, visitor, origin, edit = local_pair(browser, base, password)
    events = root/'wash-events'
    events.write_text('')
    checks = []
    for endpoint in ['live-market', 'decision-pipeline']:
        url = base+'/api/research/'+endpoint
        for auth in (origin, dict(origin, Authorization='Bearer '+visitor)):
            denied = page.request.post(url, headers=auth, data={}).json()
            assert denied.get('locked') and not set(denied).intersection(('ranked','breadth','result','candidateInputScope'))
        assert page.request.get(url, headers=edit).status == 405
        rejected = []
        for query, payload, status in [('?code=600000&code=600884', {}, 400), ('', 'null', 400),
                                      ('', '{', 400), ('', {'scores':[]}, 422), ('', {'history':{}}, 400),
                                      ('', {'candidates':[]}, 400), ('', {'now':1}, 400),
                                      ('', {'minCoverage':0}, 422), ('', {'minCoverage':1.01}, 422),
                                      ('', {'scoreDate':'2026-02-29'}, 422), ('', 'x'*8193, 413)]:
            result = page.request.post(url+query, headers=edit, data=payload)
            assert result.status == status and set(result.json()) == {'ok','error'}, (endpoint,status,result.status)
            assert 'no-store' in result.headers['cache-control']
            rejected.append(result.status)
        checks.append(dict(endpoint=endpoint,denied=['anonymous','view'],wrongMethod=405,rejected=rejected))
    page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
    page.goto(base+'/nova/index.html#/lab/desk', wait_until='domcontentloaded')
    button = page.get_by_role('button',name='运行决策链',exact=True)
    panel = page.locator('.fy-signal-research-bench').filter(has=button)
    page.wait_for_function('''() => { const label = document.querySelector('.fy-signal-research-bench [data-research-state]'); return label && !['idle','loading'].includes(label.dataset.researchState); }''', timeout=12000)
    page.on('dialog',lambda d:d.accept())
    page.route(url,lambda r:r.abort(),times=1)
    with page.expect_event('requestfailed',predicate=lambda r:r.url==url):
        button.click()
    expect(button).to_be_enabled()
    with page.expect_response(url,timeout=60000) as retry:
        button.click()
    data = retry.value.json()
    expect(button).to_be_enabled()
    assert not events.read_text()
    if not data.get('ok'):
        assert data.get('verifiedLive') is False
        assert retry.value.status == 503 and data.get('sourceFailed') == 'eastmoney-market-snapshot', (retry.value.status,data.get('error'))
        expect(panel).to_contain_text('当前决策未判定')
        assert 'ranked' not in data and 'candidateInputScope' not in data
    return dict(checks=checks,pushCalls=0,aborted=True,retry=retry.value.status,ok=data.get('ok'),
                keys=sorted(data),sourceFailed=data.get('sourceFailed'),upstreamStatus=data.get('upstreamStatus'),scope=data.get('candidateInputScope'),live=False)


if __name__=='__main__':
    main(verify)
