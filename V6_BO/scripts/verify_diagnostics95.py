"""SYS15. Exercise the running diagnostics view using a real local fetch failure and controlled canaries."""
from verify_brief58 import main,local_pair
from playwright.sync_api import expect
import json,secrets

def verify(browser,base,password,root):
    page,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    file=root/'client_errors.jsonl'
    page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
    page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
    url=base+'/nova/index.html#/settings/diagnostics'
    def status(expected):
        with page.expect_response(base+'/api/diag') as response:
            page.goto(url,wait_until='domcontentloaded') if page.url!=url else page.reload(wait_until='domcontentloaded')
        panel=page.locator('[data-client-journal]')
        expect(panel).to_contain_text(expected,timeout=15000)
        return response.value.json()['clientDiagnostics']
    before=status('暂无记录')
    assert before['saved']==0 and before['fault'] is None
    marker=secrets.token_hex(20)
    # Fetch failure against a deliberately closed local port; no external request.
    result=page.evaluate("""async marker=>{
      let error;
      try{await fetch('http://127.0.0.1:1/unavailable');}catch(e){error=e;}
      if(!error)throw Error('expected local failure');
      const payload={msg:error.message+' Cookie: id='+marker+'; other='+marker,
        stack:error.stack+'\\nAuthorization: Bearer '+marker,where:'settings/diagnostics',ua:navigator.userAgent,
        url:location.origin+location.pathname+'?token='+marker};
      const response=await fetch('/api/client-error',{method:'POST',body:JSON.stringify(payload),headers:{'Content-Type':'application/json'}});
      return response.json();
    }""",marker)
    assert result['ok'] and marker not in file.read_text()
    saved=json.loads(file.read_text())
    assert saved['where']=='settings/diagnostics' and saved['stack'] and 'REDACTED' in saved['msg']
    backup=file.with_suffix('.protected')
    file.rename(backup)
    file.mkdir()
    rejected=page.request.post(base+'/api/client-error',headers=headers,data={'msg':'controlled failure'}).json()
    assert not rejected['ok']
    failed=status('最近写入失败')
    assert failed['failed']==1 and failed['fault']=='append'
    file.rmdir()
    backup.rename(file)
    recovered=page.request.post(base+'/api/client-error',headers=headers,data={'msg':'storage readback','where':'settings/diagnostics'}).json()
    assert recovered['ok']
    after=status('最近写入成功')
    assert after['saved']==2 and after['failed']==1 and after['fault'] is None
    assert len(file.read_text().splitlines())==2 and not events.read_text()
    assert marker not in json.dumps(after) and 'stack' not in after
    return dict(task='SYS15',scope='isolated-local-failure',route='/api/client-error',view='settings/diagnostics',
                before=before,failed=failed,after=after,where=saved['where'],lines=2,credentialsRetained=False,pushCalls=0)
if __name__=='__main__':
    main(verify)
