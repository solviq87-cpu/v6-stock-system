"""Verify server-side expiry separately from the UI timer, local devices only."""
from datetime import datetime, timezone
from pathlib import Path
import json
import re
import secrets
import shutil
import sys
import tempfile
import time
from verify_external50 import ROOT, TRANSPORT, LOCK, PHONE, MASK, server, request, inbox


def verify(root):
    for name in ('public','src','config','scripts','strategies','server'):
        shutil.copytree(ROOT/name,root/name)
    for path in (*ROOT.glob('*.js'),ROOT/'package.json'):
        shutil.copyfile(path,root/path.name)
    (root/'fixture.cjs').write_text(TRANSPORT)
    setup,password=secrets.token_hex(18),secrets.token_hex(18)
    def post(name,body,key=None):
        return request(port,LOCK+name,'POST',body,key)[1]
    def get(name,key):
        return request(port,LOCK+name,token=key)[1]
    with server(root,setup) as port:
        assert post('setup',dict(password=password,role='edit',setupToken=setup))['ok']
        owner=post('unlock',dict(role='edit',password=password,fp=secrets.token_hex(12)))['deviceToken']
        assert post('bind-phone',dict(currentPassword=password,phone=PHONE),owner)['masked']==MASK
    (root/'fixture-mode').write_text('accept')
    with server(root,setup,private=True) as port:
        start=datetime.now(timezone.utc)
        fp=secrets.token_hex(12)
        identity=dict(role='edit',password=password,fp=fp)
        initial=get('devices',owner)['items']
        issue=dict(identity,purpose='new-device')
        _,ticket,headers=request(port,LOCK+'forgot','POST',issue)
        assert ticket['ok']
        cookie=headers['Set-Cookie'].split(';')[0]
        for _ in range(100):
            if inbox(root):break
            time.sleep(.05)
        digits=re.search(r'本次验证码：([0-9]{6})',inbox(root)[0])[1]
        check=dict(purpose='new-device',ticket=ticket['ticket'],fp=fp,code=digits)
        grant=request(port,LOCK+'verify-code','POST',check,cookie=cookie)[1]
        assert grant['ok'] and 0<grant['expiresIn']<=300
        submission=dict(identity,otpToken=grant['otpToken'])
        def needs_proof(body,origin):
            result=request(port,LOCK+'trust','POST',body,cookie=origin)[1]
            assert result.get('code')=='OTP_REQUIRED' and not result.get('deviceToken') and not result.get('token')
        needs_proof(submission,None)
        needs_proof(dict(submission,fp=secrets.token_hex(12)),cookie)
        print('Temporary grant bound to original device',start.isoformat())
        time.sleep(grant['expiresIn']+1)
        needs_proof(submission,cookie)
        assert {d['id'] for d in get('devices',owner)['items']}=={d['id'] for d in initial}
        return dict(start=start.isoformat(),end=datetime.now(timezone.utc).isoformat(),
                    ttl=grant['expiresIn'],differentOriginDenied=True,differentDeviceDenied=True,
                    originalExpiredDenied=True,rosterPreserved=True,localOnly=True)


if __name__=='__main__':
    with tempfile.TemporaryDirectory() as folder:
        report=verify(Path(folder))
    with open(sys.argv[1],'x') as out:
        json.dump(report,out,indent=2)
        out.write('\n')
