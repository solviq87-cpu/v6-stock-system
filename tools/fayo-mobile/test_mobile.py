"""Offline regression tests. No live GitHub/OpenAI requests or credentials."""
import base64, copy, http.client, json, threading, time, unittest
import mobile as m

P='V6_BO/src/core/performance-statistics.js'
T='V6_BO/tests/performance-statistics.test.js'
BASE='a'*40
TREE='b'*40
COMMIT='c'*40
STATE='solviq87-cpu/fayo-mobile-ledger-test'
OLD='module.exports = 1;\n'
NEW='module.exports = 2;\n'

class FakeGH:
    def __init__(self):
        self.head=BASE;self.conflicts=set();self.writes=[];self.published=[];self.private=True
        self.raw=m.jbytes({'version':1,'calls':[]})+b'\n';self.fail_write=False
        self.sources={P:OLD,T:'// synthetic test\n'}
    def dev(self):return self.head
    def tree(self,commit):return TREE,{p:{'sha':m.blobsha(v.encode()),'size':len(v.encode())} for p,v in self.sources.items()}
    def blocked(self):return self.conflicts.copy(),1
    def read(self,e,creds):return next(v for v in self.sources.values() if m.blobsha(v.encode())==e['sha'])
    def publish(self,base,jid,updated):
        if base!=self.head:raise m.Stop('dev moved')
        if set(updated)&self.conflicts:raise m.Stop('conflict')
        self.published.append((base,jid,updated.copy()))
        return {'branch':'fayo-mobile/'+jid,'commit':COMMIT,'base':base,'pr':1,'full_ci':'NOT_VERIFIED','production':'UNCHANGED'}
    def get(self,path='',repo=m.REPO,method='GET',data=None):
        assert repo==STATE
        if not path:return {'private':self.private,'full_name':STATE,'default_branch':'main'}
        if method=='GET':return {'type':'file','encoding':'base64','content':base64.b64encode(self.raw).decode(),'sha':m.blobsha(self.raw)}
        assert method=='PUT' and path=='contents/ledger.json'
        if self.fail_write or data['sha']!=m.blobsha(self.raw):raise m.Stop('CAS failure')
        self.raw=base64.b64decode(data['content']);self.writes.append(json.loads(self.raw));return {'content':{'sha':m.blobsha(self.raw)}}

class FakeModels:
    def __init__(self,verdict='REVIEW_READY',empty=False):self.calls=[];self.verdict=verdict;self.empty=empty
    def call(self,role,instructions,data,schema,output):
        self.calls.append(role)
        if role=='developer':return {'summary':'修正结果','changes':[] if self.empty else [{'path':P,'before_sha':m.blobsha(OLD.encode()),'content':NEW}],'unresolved':[]}
        return {'verdict':self.verdict,'summary':'独立审查','findings':[],'suggested_tests':['真实 CI']}

def wait(w):
    until=time.monotonic()+5
    while w.snapshot()['busy'] and time.monotonic()<until:time.sleep(.01)
    if w.snapshot()['busy']:raise AssertionError('worker timed out')
    return w.snapshot()

def scanned(gh=None,models=None):
    gh=gh or FakeGH();models=models or FakeModels();ledger=m.Ledger(gh,STATE,3000000)
    w=m.Workbench(gh,ledger,models,());w.launch(w.scan_repo,'SCANNING',{});v=wait(w)
    assert v['stage']=='SCAN_READY',v
    return w,gh,models,{'scan_id':v['scan']['id'],'task':'修复公开统计逻辑','files':[P],'tests':[T],'consent':True}

class PolicyTests(unittest.TestCase):
    def test_source_allowlist(self):
        self.assertTrue(m.allowed(P));self.assertTrue(m.allowed(T,True))
        for path in ['server.js','V6_BO/src/core/auth.js','V6_BO/src/core/../a.js','V6_BO/src/core/trading-risk.js','V6_BO/config/x.js']:
            self.assertFalse(m.allowed(path),path)
    def test_secret_checks(self):
        for text in ['synthetic-secret-value','sk-proj-'+'x'*30,'github_pat_'+'x'*30]:
            with self.assertRaises(m.Stop):m.safe(text,1000,('synthetic-secret-value',))
        self.assertEqual(m.safe('risk-market.js',100),'risk-market.js')
    def test_valid_full_file_and_empty_proposal(self):
        result={'summary':'修正','changes':[{'path':P,'before_sha':m.blobsha(OLD.encode()),'content':NEW}],'unresolved':[]}
        p=m.proposal({P:OLD},{P:m.blobsha(OLD.encode())},result,());self.assertEqual(p['updated'],{P:NEW});self.assertIn('+module.exports = 2;',p['diff'])
        result['changes']=[];self.assertFalse(m.proposal({P:OLD},{P:m.blobsha(OLD.encode())},result,())['updated'])
    def test_reject_wrong_sha_scope_duplicate_and_dangerous_code(self):
        c={'path':P,'before_sha':m.blobsha(OLD.encode()),'content':NEW}
        for changes in [[dict(c,before_sha=BASE)],[dict(c,path=T)],[c,c],[dict(c,content='module.exports=process.env;\n')],[dict(c,content='fetch("https://example.com");\n')]]:
            with self.assertRaises(m.Stop):m.proposal({P:OLD},{P:c['before_sha']},{'summary':'x','changes':changes,'unresolved':[]},())
    def test_private_ledger_and_cumulative_budget(self):
        gh=FakeGH();ledger=m.Ledger(gh,STATE,280000)
        cid=ledger.reserve('developer',{'task':'test'},1000);ledger.finish(cid,'completed')
        prior=ledger.status();self.assertGreater(prior['reserved'],0)
        other=m.Ledger(gh,STATE,280000);self.assertEqual(other.status(),prior)
        with self.assertRaises(m.Stop):other.reserve('developer',{'task':'test'},12000)
        gh.private=False
        with self.assertRaises(m.Stop):other.status()
    def test_write_failure_prevents_api_call(self):
        gh=FakeGH();gh.fail_write=True;calls=[];ledger=m.Ledger(gh,STATE,3000000)
        def transport(*args):calls.append(args);raise AssertionError('must not send')
        model=m.Models('fake',ledger,(),'fixture',transport)
        with self.assertRaises(m.Stop):model.call('developer','test',{'task':'test'},m.DEV,1000)
        self.assertEqual(calls,[])
    def test_unknown_network_failure_retains_budget(self):
        gh=FakeGH();ledger=m.Ledger(gh,STATE,3000000)
        def failed(*args):raise m.Stop('network failure')
        with self.assertRaises(m.Stop):m.Models('fake',ledger,(),'fixture',failed).call('developer','test',{'task':'test'},m.DEV,1000)
        self.assertEqual(json.loads(gh.raw)['calls'][0]['status'],'sent-or-unknown');self.assertGreater(ledger.status()['reserved'],0)
    def test_actual_ledger_completed_model_parse(self):
        gh=FakeGH();ledger=m.Ledger(gh,STATE,3000000)
        expected={'summary':'x','changes':[],'unresolved':[]}
        def transport(url,key,method,payload,timeout,limit):
            self.assertEqual(url,'https://api.openai.com/v1/responses');self.assertEqual(method,'POST');self.assertFalse(payload['store']);self.assertEqual(json.loads(gh.raw)['calls'][0]['status'],'sent-or-unknown')
            return {'status':'completed','output':[{'type':'message','content':[{'type':'output_text','text':json.dumps(expected)}]}]}
        self.assertEqual(m.Models('fake',ledger,(),'fixture',transport).call('developer','test',{'task':'test'},m.DEV,1000),expected)
        self.assertEqual(json.loads(gh.raw)['calls'][0]['status'],'completed')

class WorkflowTests(unittest.TestCase):
    def test_two_calls_then_explicit_publication_and_no_replay(self):
        w,gh,models,data=scanned();w.launch(w.develop,'PREPARING',data);v=wait(w);self.assertEqual(v['stage'],'REVIEW_READY');self.assertEqual(models.calls,['developer','reviewer']);self.assertEqual(gh.published,[])
        with self.assertRaises(m.Stop):w.launch(w.develop,'PREPARING',data)
        with self.assertRaises(m.Stop):w.launch(w.publish,'PUBLISHING',{'job_id':v['job']['id'],'approve':False})
        publish={'job_id':v['job']['id'],'approve':True};w.launch(w.publish,'PUBLISHING',publish);v=wait(w);self.assertEqual(v['stage'],'PUBLISHED');self.assertEqual(len(gh.published),1)
        with self.assertRaises(m.Stop):w.launch(w.publish,'PUBLISHING',publish)
    def test_blocked_file_removed_from_candidates(self):
        gh=FakeGH();gh.conflicts={P};w,_,models,data=scanned(gh);self.assertNotIn(P,[x['path'] for x in w.snapshot()['scan']['files']]);w.launch(w.develop,'PREPARING',data);self.assertEqual(wait(w)['stage'],'STOPPED');self.assertFalse(models.calls)
    def test_baseline_drift_stops_before_paid_model(self):
        w,gh,models,data=scanned();gh.head=COMMIT;w.launch(w.develop,'PREPARING',data);self.assertEqual(wait(w)['stage'],'STOPPED');self.assertFalse(models.calls)
    def test_no_work_no_review_no_publish(self):
        w,gh,models,data=scanned(models=FakeModels(empty=True));w.launch(w.develop,'PREPARING',data);self.assertEqual(wait(w)['stage'],'NO_WORK');self.assertEqual(models.calls,['developer']);self.assertFalse(gh.published)
    def test_reviewer_rejects_publication(self):
        w,gh,models,data=scanned(models=FakeModels('CHANGES_REQUIRED'));w.launch(w.develop,'PREPARING',data);v=wait(w);self.assertEqual(v['stage'],'CHANGES_REQUIRED')
        with self.assertRaises(m.Stop):w.launch(w.publish,'PUBLISHING',{'job_id':v['job']['id'],'approve':True})
        self.assertFalse(gh.published)
    def test_moved_base_cannot_publish_or_retry(self):
        w,gh,models,data=scanned();w.launch(w.develop,'PREPARING',data);v=wait(w);gh.head=COMMIT
        payload={'job_id':v['job']['id'],'approve':True};w.launch(w.publish,'PUBLISHING',payload);v=wait(w);self.assertEqual(v['stage'],'STOPPED');self.assertTrue(v['possible_branch'].startswith('fayo-mobile/'));self.assertFalse(gh.published)
        with self.assertRaises(m.Stop):w.launch(w.publish,'PUBLISHING',payload)

class HTTPTests(unittest.TestCase):
    def setUp(self):
        gh=FakeGH();self.w=m.Workbench(gh,m.Ledger(gh,STATE,3000000),FakeModels(),());self.origin='https://test.example';self.server=m.make_server('127.0.0.1',0,self.origin,'synthetic-long-password',self.w);self.thread=threading.Thread(target=self.server.serve_forever,daemon=True);self.thread.start()
    def tearDown(self):self.server.shutdown();self.server.server_close();self.thread.join()
    def post(self,path,body={},origin=None,cookie=None):
        con=http.client.HTTPConnection('127.0.0.1',self.server.server_port,timeout=3);headers={'Origin':origin or self.origin,'X-Fayo-Request':'1','Content-Type':'application/json'}
        if cookie:headers['Cookie']=cookie
        con.request('POST','/api/'+path,body=json.dumps(body),headers=headers);r=con.getresponse();out=(r.status,json.loads(r.read()),r.getheader('Set-Cookie'));con.close();return out
    def test_authentication_origin_and_cookie_flags(self):
        self.assertEqual(self.post('status')[0],400);self.assertEqual(self.post('login',{'password':'synthetic-long-password'},'https://evil.example')[0],400);self.assertEqual(self.post('login',{'password':'wrong'})[0],400)
        status,payload,cookie=self.post('login',{'password':'synthetic-long-password'});self.assertEqual(status,200);self.assertIn('Secure',cookie);self.assertIn('HttpOnly',cookie);self.assertIn('SameSite=Strict',cookie);c=cookie.split(';')[0]
        self.assertEqual(self.post('status',cookie=c)[0],200);self.assertEqual(self.post('scan',cookie=c,origin='https://evil.example')[0],400);self.assertEqual(self.post('logout',cookie=c)[0],200);self.assertEqual(self.post('status',cookie=c)[0],400)
    def test_assets_and_health_do_not_expose_credentials(self):
        for p in ['/','/app.js','/style.css','/manifest.webmanifest','/icon.svg','/health']:
            con=http.client.HTTPConnection('127.0.0.1',self.server.server_port,timeout=3);con.request('GET',p);r=con.getresponse();raw=r.read();self.assertEqual(r.status,200,p);self.assertEqual(r.getheader('Cache-Control'),'no-store');self.assertNotIn(b'synthetic-long-password',raw);con.close()

if __name__=='__main__':unittest.main(verbosity=2)
