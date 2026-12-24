"""Read native reports and their component/module coverage in a disposable editor tenant."""
import secrets


def verify(page,base,password,headers,day):
    def get(path,auth=headers):
        return page.request.get(base+path,headers=auth,timeout=60000)
    def post(path,data):
        return page.request.post(base+path,headers=headers,data=data)
    viewer_password=secrets.token_hex(24)
    assert post('/api/lock/setup',dict(role='view',password=viewer_password,currentPassword=password)).json()['ok']
    pending=post('/api/lock/unlock',dict(role='view',fp='FAYO_QA_COVERAGE',password=viewer_password)).json()
    assert pending['pending']
    assert post('/api/lock/pending-approve',dict(req=pending['req'],allow=True)).json()['ok']
    viewer=get('/api/lock/pending-status?req='+pending['req'],{'Origin':base}).json()['token']
    paths=['/api/research/deep','/api/system/readiness']
    report=dict(day=day,fields=[],routes={},checks={})
    for path in paths:
        url=path+'?view=coverage'
        for auth in ({'Origin':base},dict(headers,Authorization='Bearer '+viewer)):
            denied=get(url,auth).json()
            assert denied.get('ok') is not True and 'result' not in denied
        assert get(url+'&view=coverage').status==400
        assert get(url+'&asOf=1').status==400
        assert post(path,{}).status==405
        response=get(url)
        assert response.ok and 'no-store' in response.headers['cache-control'],(path,response.status)
        data=response.json()['result']
        full=get(path).json()['result']
        assert data['readOnly'] and not any(data[k] for k in ('canTrade','canNotify','writesAccount'))
        if 'modules' in data:
            rows=full['research']['modules']
            assert data['revision']==full['revision']
            assert all(m['observations']==len(rows[str(m['task'])]['rows']) and
                       m['gaps']==len(rows[str(m['task'])]['missing']) for m in data['modules'])
        else:
            assert [c['id'] for c in data['components']]==[c['id'] for c in full['components']]
        report['checks'][path]=dict(denied=['anonymous','viewer','duplicate','clock','POST'],receipt=data)
    page.goto(base+'/nova/index.html#/settings/diagnostics')
    cards=page.evaluate("""async ({paths,headers})=>{
      const {readCardEvidence}=await import('/nova/card-audit.mjs');
      const api=async url=>{const r=await fetch(url,{headers});if(!r.ok)throw Error(String(r.status));return r.json()};
      return (await readCardEvidence({code:'002077',api,role:'edit',signal:new AbortController().signal,onlyPaths:paths})).cards
    }""",dict(paths=paths,headers=headers))
    for c in cards:
        for r in c['routes']:
            if r['path'] in paths:
                assert r['reason'].startswith('已读取'),(r['path'],r['reason'])
                report['routes'][r['path']]='已读取'
                report['checks'][r['path']]['facts']=c['facts']
    assert set(report['routes'])==set(paths)
    assert any('主研究档案版本' in f for f in report['checks'][paths[0]]['facts'])
    assert sum('组件' in f for f in report['checks'][paths[1]]['facts'])==1
    return report
