import importlib.util,io,json,pathlib,unittest,zipfile
spec=importlib.util.spec_from_file_location('index',pathlib.Path(__file__).with_name('acceptance-index.py'));M=importlib.util.module_from_spec(spec);spec.loader.exec_module(M)
class Acceptance(unittest.TestCase):
 def seed(self):
  sha='a'*40;base='b'*40
  runs={n:{'id':i+1,'path':'.github/workflows/'+p,'head_sha':sha,'repository':{'full_name':M.REPO},'head_repository':{'full_name':M.REPO},'status':'completed','conclusion':'success'} for i,(n,p) in enumerate(M.WORKFLOWS.items())}
  jobs={'V6 CI':[{'name':n,'status':'completed','conclusion':'success' if n in ['verify','verify-web'] else 'skipped'} for n in M.FULL],'V6 UI Browser Geometry':[{'name':'visual-geometry','status':'completed','conclusion':'success'}],'V6 PR Commit Coverage':[{'name':'commit-status-coverage','status':'completed','conclusion':'success'}]}
  reports={s:{'result':'success','validationPhase':'acceptance','sourceSha':'c'*40,'baseSha':base,'level':'L0'} for s in ['backend','browser']}
  return runs,jobs,reports,{'head':sha,'base':base,'draft':False}
 def test_scope_and_full(self):
  a=self.seed();self.assertTrue(M.decision(*a)['mergeAllowed']);self.assertFalse(M.decision(*a)['deployAllowed'])
  for r in a[2].values(): r['level']='L4'
  self.assertFalse(M.decision(*a)['mergeAllowed'])
  for j in a[1]['V6 CI']:j['conclusion']='success'
  self.assertTrue(M.decision(*a)['mergeAllowed'])
 def test_failures_and_identity(self):
  for state in ['failure','cancelled','skipped',None]:
   with self.subTest(state=state):
    a=self.seed();a[0]['V6 CI']['conclusion']=state;self.assertFalse(M.decision(*a)['mergeAllowed'])
  for key,value in [('draft',True),('base','d'*40),('head','e'*40)]:
   a=self.seed();a[3][key]=value;self.assertFalse(M.decision(*a)['mergeAllowed'])
  a=self.seed();a[2]['backend']['validationPhase']='draft-preflight';self.assertFalse(M.decision(*a)['mergeAllowed'])
  a=self.seed();a[2]['browser']['sourceSha']='e'*40;self.assertFalse(M.decision(*a)['mergeAllowed'])
  a=self.seed();a[1]['V6 CI'].pop();self.assertFalse(M.decision(*a)['mergeAllowed'])
 def packed(self,name,data):
  b=io.BytesIO()
  with zipfile.ZipFile(b,'w') as z:z.writestr(name,data)
  return b.getvalue()
 def test_archive_data_only(self):
  self.assertEqual(M.report_zip(self.packed('report-backend.json','{"result":"success"}'),'backend')['result'],'success')
  for name in ['../escape.json','report-browser.json']:
   with self.assertRaises(ValueError):M.report_zip(self.packed(name,'{}'),'backend')
  with self.assertRaises(ValueError):M.report_zip(self.packed('report-backend.json','x'*131073),'backend')
 def test_strict_json(self):
  for data in ['{"level":"L4","level":"L0"}','{"v":NaN}']:
   with self.assertRaises(ValueError):M.strict_json(data)
 def test_single_job_retry_uses_its_artifact_without_retesting_other_passed_jobs(self):
  prefix='ci-result-backend-'+'a'*40
  items=[{'id':1,'name':prefix,'expired':False,'size_in_bytes':100,'created_at':'2026-12-04T17:13:00Z'},{'id':2,'name':prefix,'expired':False,'size_in_bytes':100,'created_at':'2026-12-04T17:26:00Z'}]
  old={'started_at':'2026-12-04T17:12:00Z','completed_at':'2026-12-04T17:14:00Z'};new={'started_at':'2026-12-04T17:25:00Z','completed_at':'2026-12-04T17:27:00Z'}
  self.assertEqual(M.select_report(items,old,'backend')['id'],1)
  self.assertEqual(M.select_report(items,new,'backend')['id'],2)
  self.assertIsNone(M.select_report(items,None,'backend'))
  self.assertIsNone(M.select_report(items+[dict(items[1],id=3)],new,'backend'))
if __name__=='__main__':unittest.main(verbosity=2)
