"""Cross-check original read permissions independently of data readiness."""
import hashlib
from verify_brief58 import main, local_pair
from verify_runtime218 import prepare

ROUTES = {
    'RT024': ('learn-fused', 'E'),
    'RT052': ('reference-strategy-stats', 'V'),
    'RT075': ('research/learning-runtime', 'E'),
    'RT091': ('risk-workbench', 'E'),
}


def stores(root):
    files = [root/'holdings.json', root/'.holdings_ops.json']
    for folder in ('accounts', 'data/risk-evidence', 'private-research'):
        files.extend((root/folder).rglob('*'))
    return {p.relative_to(root): hashlib.sha256(p.read_bytes()).digest()
            for p in files if p.is_file() and not p.name.endswith('.lock')}


def verify(browser, base, password, root):
    page, _, _, visitor, origin, edit = local_pair(browser, base, password)
    view = dict(origin, Authorization='Bearer '+visitor)
    events = root/'wash-events'
    events.write_text('')
    before = stores(root)
    # Use a same-origin static asset so the product shell does not start background jobs.
    page.goto(base+'/nova/ui.js')
    checks = []
    for task, (path, role) in ROUTES.items():
        url = base+'/api/'+path
        methods = ['GET', 'POST'] if task == 'RT075' else ['GET']
        for method in methods:
            target = url+('?account=pool&code=600884' if task == 'RT091' else '')
            def call(headers, endpoint=target):
                return page.request.fetch(endpoint, headers=headers, method=method,
                                          data=dict(probeModel=True) if method == 'POST' else None)
            def check_good(response):
                assert response.status == 200 and 'no-store' in response.headers['cache-control'], task
                d = response.json()
                assert d['ok'] and str(root) not in str(d)
                if task == 'RT024':
                    assert d['report']['fusedN'] == 0 and not d['report']['ready']
                    return 'no-samples'
                if task == 'RT052':
                    assert d['explicitUnique'] is None and len(d['items']) == 4
                    assert all(x['count'] is None for x in d['items'].values())
                    return 'unavailable-counts'
                r = d['result']
                assert r['readOnly'] and r['canTrade'] is False
                if task == 'RT075':
                    assert r['overall'] == 'needs-data' and r['model']['status'] == 'disabled'
                    return r['overall']
                assert r['writesAccount'] is False and r['summary']['unknown'] > 0
                assert r['summary']['status'] == 'incomplete-evidence'
                return r['summary']['status']

            for auth in [origin, view] if role == 'E' else [origin]:
                response = call(auth)
                denied = response.json()
                assert (denied.get('locked') or response.status == 403) and not denied.get('ok')
                assert not set(denied).intersection(('items','result','report','emp','la','risks','closeReview'))
            if role == 'V':
                assert 'closeReview' not in call(view).json()
            start = check_good(call(edit))
            wrong = page.request.fetch(url, method='PUT' if len(methods)>1 else 'POST', headers=edit, data={})
            assert wrong.status == 405 and wrong.headers.get('allow') == ', '.join(methods), task
            duplicate = call(edit, url+'?code=600884&code=600000')
            bad = page.request.fetch(target, method=method, headers=edit, data={'account':'pre'})
            for res, status in [(wrong,405),(duplicate,400),(bad,400)]:
                assert res.status == status and not res.json()['ok'], (task, method, status, res.status)
                assert set(res.json()) <= {'ok','error'}, task
            def attempt():
                return page.evaluate("""async ([url,method,headers])=>{
                  try{
                    const res=await fetch(url,{method,headers,cache:'no-store',
                     body:method==='GET'?undefined:JSON.stringify({probeModel:true})});
                    const data=await res.json();
                    return {status:res.status,ok:data.ok};
                  }catch(e){return {error:e.name}}
                }""", [target, method, {'Authorization':edit['Authorization'],'Content-Type':'application/json'}])
            page.context.set_offline(True)
            try:
                offline = attempt()
                assert offline == {'error':'TypeError'}
            finally:
                page.context.set_offline(False)
            online = attempt()
            assert online == dict(status=200, ok=True), (task, method, online)
            recovered = check_good(call(edit))
            if role == 'V':
                assert check_good(call(view)) == recovered
            assert recovered == start and before == stores(root) and not events.read_text()
            checks.append(dict(task=task, path='/api/'+path, method=method, role=role,
                               anonymous='denied', viewer='denied' if role=='E' else 'restricted-read',
                               unsupported=wrong.status, duplicate=duplicate.status, badBody=bad.status,
                               offline=offline, online=online, recovered=recovered, noStore=True, trackedStoresUnchanged=True))
    return dict(checks=checks, pushCalls=0, live=False)


if __name__ == '__main__':
    main(verify, prepare)
