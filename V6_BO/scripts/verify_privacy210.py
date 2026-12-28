"""R10. Replay public originals with isolated private watches on actual quotes."""
import json,sys,subprocess,tempfile,shutil,hashlib
from pathlib import Path
from verify_radar191 import prepare,main,local_pair,expect
from playwright.sync_api import expect as visible

def setup(original):
    def inject(root,*args,**kwargs):
        with tempfile.TemporaryDirectory() as dest:
            report=subprocess.check_output(['node',str(Path(__file__).with_suffix('.cjs')),sys.argv[2],dest])
            (root/'isolation-proof').write_bytes(report)
            shutil.copytree(Path(dest)/'signal-evidence',root/'data/signal-evidence',dirs_exist_ok=True)
        return original(root,*args,**kwargs)
    return prepare(inject)

def verify(browser,base,password,root):
    proof=json.loads((root/'isolation-proof').read_text())
    def hashes():
        return {p:hashlib.sha256(p.read_bytes()).hexdigest() for p in (root/'data/signal-evidence').glob('*/*/*.json')}
    start=hashes()
    edit,view,key,visitor,origin,headers=local_pair(browser,base,password)
    day='2026-12-21'
    events=root/'wash-events'
    events.write_text('')
    mixed,private=proof['rows']
    secrets=[r[k] for r in proof['rows'] for k in ('root','state')]+['user-price','用户设定价格','私密观察']
    paths=[]
    for page,role,token in [(edit,'edit',key),(view,'view',visitor)]:
        auth=dict(origin,Authorization='Bearer '+token)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','"+role+"')")
        page.set_default_timeout(18000)
        page.goto(base+'/nova/index.html#/opportunities/intraday',wait_until='domcontentloaded')
        panel=page.locator('[data-opportunity-radar]').first
        cards=panel.locator('[data-radar-code]')
        expect(cards).to_have_count(24,timeout=18000)
        count=35 if role=='edit' else 34
        panel.get_by_role('button',name='显示更多雷达记录').click()
        expect(cards).to_have_count(count)
        current=page.request.get(base+'/api/state',headers=auth).json()['opportunityRadar']
        panel.get_by_label('雷达历史日期').fill(day)
        with page.expect_response(lambda r:'/api/opportunity-radar/receiver?day='+day in r.url) as resp:
            panel.get_by_role('button',name='查询历史机会').click()
        assert 'no-store' in resp.value.headers['cache-control']
        history=resp.value.json()['result']
        expect(panel).to_contain_text(day+' · 历史查档')
        if cards.count()==24:panel.get_by_role('button',name='显示更多雷达记录').click()
        expect(cards).to_have_count(count)
        for data in (current,history):
            rows={r['code']:r for r in data['items']}
            assert not data['error'] and len(rows)==count
            scopes=sorted(x['scope'] for x in rows[mixed['code']]['sourceConclusions'])
            assert scopes==(['private','public'] if role=='edit' else ['public'])
            assert (private['code'] in rows)==(role=='edit')
            raw=json.dumps(data,ensure_ascii=False)
            for term in secrets[:4]:assert (term in raw)==(role=='edit')
            if role=='view':assert all(s not in raw for s in secrets)
        card=panel.locator('[data-radar-code="'+mixed['code']+'"]')
        box=card.get_by_text('依据、条件与跟踪历史',exact=True).locator('..')
        if not box.evaluate('el=>el.open'):box.locator('summary').first.click()
        sources=card.get_by_text('各来源的首次发现与策略',exact=True).locator('..')
        if not sources.evaluate('el=>el.open'):sources.locator('summary').first.click()
        visible(card.get_by_text('公开发现 ·',exact=False).first).to_be_visible()
        if role=='edit':visible(card.get_by_text('私密观察 ·',exact=False).first).to_be_visible()
        else:assert all(s not in panel.text_content() for s in secrets)
        paths.append(dict(role=role,width=page.viewport_size['width'],current=count,history=count,mixed=scopes,
                          privateOnly=private['code'] in rows,privateIds=4 if role=='edit' else 0))
    assert hashes()==start and not events.read_text()
    return dict(**proof,paths=paths,unchanged=True,live=False,watchPolicy='isolated-previous-close',pushCalls=0)
if __name__=='__main__':main(verify,setup)
