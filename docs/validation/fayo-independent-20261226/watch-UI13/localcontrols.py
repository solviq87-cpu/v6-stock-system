"""Run only from retest.sh. Offline fixture and fake transport are the checked-in originals."""
from pathlib import Path
import sys,secrets
from common import *
from catalog import menu
import verify_external50 as fixed
from concurrent.futures import ThreadPoolExecutor
def prepare(t):
 root=Path(t)
 for n in ('public','src','config','scripts','strategies','server'):shutil.copytree(BO/n,root/n)
 for v in (*BO.glob('*.js'),BO/'package.json'):shutil.copyfile(v,root/v.name)
 (root/'fixture.cjs').write_text(fixed.TRANSPORT)
 (root/'fixture-mode').write_text('accept')
 assert 'Outbound sockets disabled' in fixed.TRANSPORT and 'local-fixture-private'in fixed.TRANSPORT
 assert (root/'server.js').read_bytes()==(BO/'server.js').read_bytes()
 return root,secrets.token_hex(22),secrets.token_hex(24)
def init(root,setup,password,b):
 devices={}
 with fixed.server(root,setup)as port:
  d=fixed.request(port,fixed.LOCK+'setup','POST',dict(password=password,role='edit',setupToken=setup))[1]
  assert d['ok']
  base='http://127.0.0.1:'+str(port)
  ed,vi,token,guest,*_=local_pair(b,base,password,devices=devices)
  ed.close();vi.close()
 return devices
def program():
 return {k:sha((BO/k).read_bytes())for k in ['scripts/verify_external50.py','server.js','public/nova/tianshu.html','public/nova/operations.js','src/server/private-probe-request.js','_release_api.js']}
def call(port,path,key=None,body=None,cookie=None):
 s,d,h=fixed.request(port,path,'GET'if body is None else'POST',body,key,cookie)
 return d,dict(at=now(),path=path,status=s,noStore='no-store'in h.get('Cache-Control',''),fields=sorted(d),ok=d.get('ok'),code=d.get('code'),locked=d.get('locked')),h
def pair(fn):
 from threading import Barrier
 barrier=Barrier(2)
 def job(i):barrier.wait(timeout=5);return fn(i)
 with ThreadPoolExecutor(max_workers=2)as pool:return list(pool.map(job,[0,1]))
def reporting():
 return dict(sha=SHA,at=now(),program=program(),browser='Playwright chromium, CSS widths only',net='loopback only in separate network namespace. Original local fixture in verify_external50, synthetic transport and roles',externalSend=False,realAccount=False,realDevice=False,deploy=False)
