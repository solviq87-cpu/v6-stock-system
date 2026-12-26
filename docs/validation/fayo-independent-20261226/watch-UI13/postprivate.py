from localcontrols import *
out=reporting()|dict(scopes=[],views=[],api=[],resumes=[])
def api(whom,key,body):
 d,m,h=call(port,'/api/test-push',key,body)
 m.update(whom=whom);out['api'].append(m)
 assert not d.get('ok')and 'gatewayStatus'not in d
def logs(key,epoch):
 d,m,h=call(port,'/api/push-log',key)
 entries=d.get('log')or[]
 rows=[z for z in entries if '自检'in str(z)]
 m.update(phase=epoch,rows=len(entries),probes=len(rows),logFields=sorted(set().union(*(x.keys()for x in rows))),outcomes=[{k:z[k]for k in ('detail','status','result','gatewayStatus','state','channel','deliveryStatus')if k in z}for z in rows],history=sha(json.dumps(rows,ensure_ascii=False,sort_keys=True).encode()),messages=len(fixed.inbox(root)))
 out['resumes'].append(m)
 return m
def guard(route):
 q=route.request
 if q.method=='POST'and q.url==base+'/api/test-push'and q.post_data_json.get('confirm')is True:return route.continue_()
 route.fallback()
def open_check(role,w):
 r=dict(at=now());out['views'].append(r)
 p=page_make(b,base,devices[role],w,role,r)
 p.route('**/api/test-push',guard)
 menu(p,w==390);p.locator('[data-catalog=C07]').click()
 btn=p.locator('#testPush');text=p.locator('#view-push .notice.red').first.inner_text()
 r.update(label=btn.inner_text(),enabled=btn.is_enabled(),visible=btn.is_visible(),warning=text[:245])
 return p,btn,r
def one(p,btn,r,mode,expected):
 (root/'fixture-mode').write_text(mode)
 before=len(fixed.inbox(root));btn.click();expect(p.locator('#modalTitle')).to_have_text('测试推送确认')
 v=dict(at=now(),mode=mode,expected=expected,role=r['role'],width=r['width'],before=before);out['scopes'].append(v)
 v['confirmation']=p.locator('#modalOk').inner_text()
 p.locator('#modalCancel').click();expect(p.locator('#modalBack')).not_to_be_visible()
 v['canceled']=len(fixed.inbox(root))-before;assert v['canceled']==0
 btn.click()
 with p.expect_response(lambda z:z.url==base+'/api/test-push'and z.request.method=='POST',timeout=14000)as wait:
  p.locator('#modalOk').dblclick()
 z=wait.value;d=z.json();v.update(http=z.status,bodySHA256=sha(z.body()),fields=sorted(d),noStore='no-store'in z.headers.get('cache-control',''),ok=d.get('ok'),gatewayStatus=d.get('gatewayStatus'),channel=d.get('channel'),masked=bool(d.get('mask'))and fixed.HOOK_ID not in str(d),tip=d.get('tip'),external=False)
 assert fixed.HOOK_ID not in str(d)
 expect(p.locator('#modalBack')).not_to_be_visible()
 try:expect(p.locator('#toast')).to_contain_text(re.compile('受理|未知|拒绝|失败|重复|推送|重发|通道|核对'),timeout=5500)
 except Exception:v['toastNotObserved']=True
 v['toast']=p.locator('#toast').inner_text()[:160]
 assert fixed.HOOK_ID not in v['toast']
 v['after']=len(fixed.inbox(root));v['increment']=v['after']-before
 v['logRows']=p.locator('#logRows tr').count();v['knownFields']={k:k in d for k in ['ok','gatewayStatus','channel','mask','tip']}
 print(r['width'],mode,v['http'],v['gatewayStatus'],v['increment'],v['toast'][:61])
 save('private.json',out)
 assert v['gatewayStatus']==expected and v['ok']==(expected=='accepted')and v['increment']==1
with tempfile.TemporaryDirectory(dir=TMP)as home,sync_playwright()as pl:
 b=pl.chromium.launch(executable_path=shutil.which('chromium'),args=['--disable-background-networking'])
 try:
  root,setup,password=prepare(home);devices=init(root,setup,password,b)
  for w in [1440,390]:
   with fixed.server(root,setup,private=True)as port:
    base='http://127.0.0.1:'+str(port);start=logs(devices['edit'],str(w)+'-start')
    api('viewer',devices['view'],{'confirm':True});api('declined',devices['edit'],{'confirm':False})
    p,btn,r=open_check('view',w)
    assert not(r['visible']and r['enabled']);p.close()
    p,btn,r=open_check('edit',w);assert r['visible']and r['enabled']
    for mode,expected in [('accept','accepted'),('reject','rejected'),('disconnect','unknown')]:
     one(p,btn,r,mode,expected)
    r['posts']=sum(x['path']=='/api/test-push' and x['method']=='POST'for x in r['read'])
    assert r['posts']==3 and not r['blocked']
    p.close()
    logs(devices['edit'],str(w)+'-end')
  with fixed.server(root,setup,private=True)as port:
   base='http://127.0.0.1:'+str(port)
   logs(devices['edit'],'restarted')
   for w in [1440,390]:
    p,bt,r=open_check('edit',w)
    expect(p.locator('#logRows')).to_be_visible()
    r['readback']=p.locator('#logRows tr').count();r['rowStates']=[t[:114]for t in p.locator('#logRows tr').all_inner_texts()if '自检'in t or '私密'in t][:8]
    assert fixed.HOOK_ID not in str(r['rowStates']);p.close()
   last=logs(devices['edit'],'readback')
   assert last['messages']==6
  out['done']=True
 finally:b.close();out['end']=now();save('private.json',out)
