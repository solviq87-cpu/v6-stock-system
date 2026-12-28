"""Viewer boot must not request private settings or assume live push defaults."""
from urllib.parse import urlsplit
import json
from verify_brief58 import main,local_pair,expect

PRIVATE=set('holdings holdings/ops decision-center/account-summary decision-center/pick-review learnall-status learn-fused learn-status push-log investment-assistant/history config fast-stock-moves/watch settings/feishu investment-assistant system/readiness research/capabilities research/agent-status research/learning-runtime research/deep/capital-policy research/news-evidence risk-workbench'.split())


def verify(browser,base,password,root):
    e,v,key,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    proofs=[]
    for p,token,role in [(v,visitor,'view'),(e,key,'edit')]:
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','"+role+"')")
        errors,reads,writes,config=[],[],[],[]
        def receive(response):
            path=urlsplit(response.url).path
            if path=='/api/config' and response.request.method=='GET':
                data=response.json()
                config.append((data['writable'],data['investmentAssistant']['enabled']))
        def request(req):
            path=urlsplit(req.url).path
            if path.startswith('/api/'):
                (reads if req.method=='GET' else writes).append(path[5:])
        p.on('pageerror',lambda err:errors.append(str(err)))
        p.on('request',request)
        p.on('response',receive)
        p.goto(base+('/m' if role=='view' else '/'),wait_until='domcontentloaded')
        stamp=p.locator('#prefStamp')
        expect(p.locator('#identityName')).to_contain_text('当前会话 · 只读身份' if role=='view' else '当前会话 · 编辑身份',timeout=30000)
        p.wait_for_timeout(600)
        print(role,len(config),reads.count('config'),sorted(set(reads)&PRIVATE),writes,errors,stamp.text_content(),flush=True)
        p.remove_listener('response',receive)
        assert not errors and not writes and {'state','diag','lock/status'}<=set(reads)
        toggle=p.locator('#prefOn')
        if role=='view':
            assert not set(reads)&PRIVATE
            expect(stamp).to_have_text('仅编辑可见')
            expect(toggle).to_be_disabled()
            assert toggle.evaluate('e=>e.indeterminate') and not p.locator('#prefCap').input_value()
            expect(p.locator('#capUsage')).to_have_text('未知')
        else:
            assert len(config)==1 and {'config','holdings','risk-workbench','research/learning-runtime'}<=set(reads)
            writable,enabled=config[0]
            assert toggle.is_checked()==enabled and toggle.is_disabled()==(not writable)
            expect(stamp).to_have_text('自动推送开启' if enabled else '自动推送已关闭')
        proofs.append(dict(role=role,width=p.viewport_size['width'],privateRoutes=len(set(reads)&PRIVATE),
            configReads=len(config),diagnostics=True,settingsMatched=True,writes=len(writes),errors=len(errors)))
        if role=='edit':
            assert writable and not enabled
            url=base+'/api/config'
            def read():
                return p.request.get(url,headers=headers).json()
            initial=read()
            a=initial['investmentAssistant']
            assert str(a['cooldownMinutes']) in p.locator('#prefDigest').input_value()
            assert a['quietHours']['start'] in p.locator('#prefQuiet').input_value()
            assert p.locator('#prefChannel').is_disabled()
            p.locator('#deskDash button[data-go=push]').first.click()
            cap=p.locator('#prefCap')
            def save(value,status):
                cap.fill(str(value))
                p.once('dialog',lambda d:d.accept())
                with p.expect_response(lambda r:r.url==url and r.request.method=='GET') as refresh:
                    with p.expect_response(lambda r:r.url==url and r.request.method=='POST') as reply:
                        p.locator('#prefForm button[type=submit]').click()
                print('write',reply.value.status,flush=True)
                assert reply.value.status==status
                assert reply.value.request.post_data_json['investmentAssistant']=={'maxOrdinaryPerDay':value}
                current=refresh.value.json()
                expect(cap).to_have_value(str(current['investmentAssistant']['maxOrdinaryPerDay']))
                return current
            first=save(0,200)
            assert first['investmentAssistant']==dict(a,maxOrdinaryPerDay=0)
            other=p.request.post(url,headers=headers,data=dict(expectedRevision=first['revision'],investmentAssistant=dict(maxOrdinaryPerDay=19))).json()
            assert other['ok']
            conflict=save(17,409)
            assert conflict['revision']==other['revision'] and conflict['investmentAssistant']==dict(a,maxOrdinaryPerDay=19)
            assert read()['investmentAssistant']==conflict['investmentAssistant'] and writes==['config','config'] and not errors
            assert p.request.get(url,headers=dict(origin,Authorization='Bearer '+visitor)).json()['ok'] is False
        p.close()
    assert not events.read_text()
    return dict(paths=proofs,pushCalls=0,capZero=True,conflict=409,conflictingCapPreserved=True,unchangedQuietAndCooldown=True,viewerConfigDenied=True,scope='isolated clean install, no real account')


if __name__=='__main__':
    main(verify)
