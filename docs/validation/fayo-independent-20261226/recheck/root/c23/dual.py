"""Isolated browser reading the native learnall database through the editor route. Do not pass an existing server."""
from pathlib import Path
from urllib.parse import urlsplit
import json,subprocess,hashlib,sys,socket,shutil,re
import verify_brief58 as harness
from playwright.sync_api import expect
from owner import login
assert {x[1] for x in socket.if_nameindex()}=={'lo'}
S=Path(harness.__file__).resolve().parents[1]
F=Path(sys.argv[2]).resolve()
DB=F/'source/learnall.json'
def h(b):return hashlib.sha256(b).hexdigest()
def sha(f):return h(f.read_bytes())
model=json.loads(DB.read_bytes())
proof=json.loads((F/'read.json').read_bytes())
assert proof['currentFingerprint']==sha(DB)
assert all(sha(S/n)==s for n,s in proof['sources'].items())
pin=subprocess.check_output(['git','rev-parse','HEAD'],cwd=S,text=True).strip()
assert pin in ('3e29ad446a3b3f053d8090ed46a85015617723fe','522f98cebfd7adff52c422fb73255dfe01823e55','649386b78cd12f41f0698da6368d01a2973d6f23')
def isolated(launch):
    def start(root,*args,**kwargs):
        assert not (root/'learnall.json').exists()
        shutil.copyfile(DB,root/'learnall.json')
        kwargs['measure_wash']=False
        return launch(root,*args,**kwargs)
    return start
def evidence(browser,base,password,root):
    files=['server.js','analysis.js','learnall.js','public/nova/tianshu.html','public/nova/phoenix-business-readouts.mjs']
    hashes={f:sha(root/f) for f in files}
    assert all(sha(S/f)==hashes[f] for f in files)
    key=login(browser,base,password)
    out=[]
    for w in (390,1440):
        early=pin.startswith('3e29')
        mobile=w==390
        page=browser.new_page(viewport={'width':w,'height':909},service_workers='block',is_mobile=mobile,has_touch=mobile)
        page.set_default_timeout(18000)
        errors=[]; calls=[]; blocked=[]
        def allowed(route):
            req=route.request
            address=urlsplit(req.url)
            if req.url.startswith(base+'/') and (req.method=='GET' or address.path=='/api/lock/pending-list'):return route.continue_()
            blocked.append(req.method)
            route.abort()
        page.route('**/*',allowed)
        page.on('pageerror',lambda e:errors.append(type(e).__name__))
        page.on('request',lambda req:calls.append((req.method,urlsplit(req.url).path)))
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','edit')")
        page.goto(base+('/m' if mobile else '/'),wait_until='domcontentloaded')
        page.emulate_media(reduced_motion='reduce')
        expect(page.locator('#identityName')).to_contain_text('当前会话',timeout=25000)
        expect(page.locator('body')).to_have_attribute('data-mode','live')
        if mobile:page.locator('#bottomMore').click()
        nav=page.locator('#sideDrawer' if mobile else '.desk-side')
        group=nav.locator('.dgroup:has([data-go=more])')
        if 'open' not in group.get_attribute('class').split():group.locator('.dgroup-head').click()
        group.locator('[data-go=more]').click()
        page.locator('#cardIndex [data-catalog=C23]').click()
        box=page.locator('#cardData-C23')
        button=page.locator('[data-card-load=C23]:visible').first
        with page.expect_response(lambda r:urlsplit(r.url).path=='/api/learnall-status' and r.request.method=='GET') as rs:
            button.click()
        r=rs.value
        assert r.status==200 and r.url.startswith(base+'/')
        d=r.json()
        total=0
        for f in ('n','hits','hitsZt','ver'):assert d[f]==model[f]
        assert d['ok'] is True and [d['codes'],d['days'],d['labelThr']]==[proof['codes'],82,3]
        for k,f in [('up3','rulesUp3'),('zt','rulesZt')]:
            for groupType in ('single','pair'):
                actual=d[f][groupType]
                assert actual==[{c:a[c] for c in ('txt','n','rate','lift')} for a in model['rules'][k][groupType][:10]]
                total+=len(actual)
        expect(box).to_contain_text('学习日报 · 当前规律',timeout=20000)
        text=box.inner_text()
        selected=[float(v) for v in re.findall(r'命中率\s*([0-9.]+)%',text)]
        expected=[]
        for i in range(5):
            for f in ['rulesUp3','rulesZt']:
                if i<len(d[f]['single']) and len(expected)<5:
                    expected.append(d[f]['single'][i])
        if not early:
            assert len(expected)==5 and all('样本 '+str(x['n'])+' · 命中率 '+format(x['rate'],'.1f')+'%' in text for x in expected)
            assert '次日近涨停（含盘中）' in text and '次日涨幅≥3%' in text
        panel=box.evaluate("""el=>{let s=[...el.querySelectorAll('dt')].find(d=>d.textContent.includes('当前规律'))?.nextElementSibling;
          return {window:innerWidth,doc:document.documentElement.scrollWidth,box:el.clientWidth,content:el.scrollWidth,
             ruleWidth:s?.clientWidth??null,ruleContent:s?.scrollWidth??null,ruleHeight:s?.clientHeight??null,
             ruleNeeded:s?.scrollHeight??null,role:s?.tagName??null};}""")
        assert not errors and not blocked
        assert all(path!='/api/test-push' and (m=='GET' or path=='/api/lock/pending-list') for m,path in calls)
        out.append(dict(width=w,status=r.status,headersOnly=r.headers.get('content-type'),httpBodyHash=h(r.body()),
            ruleRowsVerified=total,heldOut=False,window=panel,errors=errors,withheld=len(blocked),
            renderedRates=selected[:5],maxRenderedRate=max(selected) if selected else None,
            priorDisplay=early,exactFiveChecked=not early,allTrafficLocal=True))
        page.close()
    assert sha(root/'learnall.json')==proof['currentFingerprint']
    return dict(candidate=pin,browser=browser.version,scope='Disposable editor, archived learning input. No active collector, no sending, no production or physical device.',hashes=hashes,model=proof['currentFingerprint'],results=out)
harness.main(evidence,isolated)
