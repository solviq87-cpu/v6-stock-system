"""Offline original local verification controls for FD067-70/73-76. No account reset, third party access, or real credentials."""
from localcontrols import *
out=reporting()|dict(scopes=[],http=[],previousHarness='verify_external50.py stops before these tests on release fixture missing at. Independent local requests below.')
def auth(verb,case,key=None,body=None,cookie=None):
 d,m,h=call(port,fixed.LOCK+verb,key,body,cookie)
 m.pop('code',None);m['case']=case
 m['body']={k:d[k]for k in ('expiresIn','resendAfter','deliveryStatus','deliveryChannel','bound','ownershipVerified')if k in d}
 if 'masked'in d:m['body']['maskMatches']=d['masked']in [fixed.MASK,'120******24']if d.get('masked')else None
 if d.get('code') in ['OTP_REQUIRED','INVALID_CODE','OTP_EXPIRED','READ_ONLY']:m['reason']=d.get('code')
 out['http'].append(m)
 return d,h
def issue(kind,key):
 n=len(fixed.inbox(root));q=dict(purpose=kind)
 if kind=='reset-password':q['phone']=fixed.PHONE
 r,h=auth('forgot','local issue '+kind,key,q)
 assert r.get('ok') and r['deliveryChannel']=='private-feishu' and 0<r['resendAfter']<=60 and 0<r['expiresIn']<=300
 cookie=h.get('Set-Cookie','').split(';')[0]or None
 for i in range(150):
  if len(fixed.inbox(root))>n:break
  time.sleep(.06)
 assert len(fixed.inbox(root))==n+1
 match=re.search('本次验证码：([0-9]{6})',fixed.inbox(root)[-1]);assert match
 query=dict(purpose=kind,ticket=r['ticket'])
 for i in range(80):
  state,_,_=call(port,fixed.LOCK+'otp-delivery',key,query,cookie)
  if state.get('deliveryStatus')=='accepted':break
  time.sleep(.05)
 rr,_=auth('otp-delivery','queue read '+kind,key,query,cookie)
 assert rr.get('deliveryStatus')=='accepted'
 verify=dict(query,code=match[1])
 assert not auth('verify-code','not this origin '+kind,viewer,verify)[0].get('ok')
 result=pair(lambda i:auth('verify-code','simultaneous '+kind+' '+str(i),key,verify,cookie)[0])
 accepted=[v for v in result if v.get('ok')]
 assert len(accepted)==1 and 0<accepted[0]['expiresIn']<=r['expiresIn']
 out['scopes'].append(dict(purpose=kind,acceptedOnce=len(accepted)==1,localIncrement=len(fixed.inbox(root))-n,verifiedLifetime=accepted[0]['expiresIn']))
 return accepted[0]
with tempfile.TemporaryDirectory(dir=TMP)as t,sync_playwright()as pw:
 b=pw.chromium.launch(executable_path=shutil.which('chromium'),args=['--disable-background-networking'])
 try:
  root,setup,password=prepare(t);dev=init(root,setup,password,b);editor=dev['edit'];viewer=dev['view']
  with fixed.server(root,setup)as port:
   body=dict(currentPassword=password,phone=fixed.PHONE)
   assert not auth('bind-phone','view',viewer,body)[0].get('ok')
   sample=auth('bind-phone','isolated initial binding',editor,body)[0];assert sample['ok']and sample['masked']==fixed.MASK and not sample['ownershipVerified']
  with fixed.server(root,setup,private=True)as port:
   assert not auth('forgot','viewer binding',viewer,dict(purpose='bind-phone'))[0].get('ok')
   assert not auth('bind-phone','missing proof',editor,body)[0].get('ok')
   reset=issue('reset-password',None);assert reset.get('resetToken')
   grant=issue('bind-phone',editor)
   q=dict(currentPassword=password,phone='12025550124',otpToken=grant['otpToken'])
   assert not auth('bind-phone','role',viewer,q)[0].get('ok')
   fail=root/'fixture-access-write-failure';fail.touch()
   try:
    err=auth('bind-phone','storage failure',editor,q)[0]
    assert not err['ok'] and '保存失败'in err['error']
    assert auth('phone','before retry',editor)[0]['masked']==fixed.MASK
   finally:fail.unlink()
   saves=pair(lambda i:auth('bind-phone','simultaneous bind '+str(i),editor,q)[0])
   yes=[s for s in saves if s['ok']]
   assert len(yes)==1 and yes[0]['bound']and yes[0]['masked']=='120******24'and yes[0]['ownershipVerified']is False
   assert not auth('bind-phone','replayed',editor,q)[0]['ok']
   assert len(fixed.inbox(root))==2
  with fixed.server(root,setup,private=True)as port:
   assert auth('phone','after restart',editor)[0]['masked']=='120******24'
   assert auth('phone','viewer after restart',viewer)[0]['masked']is None
   assert not auth('bind-phone','old proof after restart',editor,q)[0]['ok']
   assert len(fixed.inbox(root))==2
  out.update(done=True,resetSubmitted=False)
 finally:b.close();out['end']=now();save('fields.json',out)
