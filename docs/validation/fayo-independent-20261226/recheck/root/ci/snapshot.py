import json,sys,subprocess,datetime,hashlib,pathlib
d=pathlib.Path(__file__).resolve().parent
def get(path):
 return json.loads(subprocess.check_output(['gh','api','repos/solviq87-cpu/v6-stock-system/'+path]))
def take(obj,fn):return {a:obj.get(a) for a in fn.split()}
def now():return datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='seconds')
t=now();snap=get('pulls/1151');head=snap['head']['sha'];issue=get('issues/168')
ql=(issue['body']+'\n').encode();(d/'issue.raw').write_bytes(ql)
res=dict(start=t,pr=take(snap,'html_url updated_at merge_commit_sha state merged mergeable mergeable_state draft comments review_comments'),base=snap['base']['sha'],head=head,branch=snap['head']['ref'],ledger=take(issue,'html_url state updated_at comments'),ledgerWithLF=hashlib.sha256(ql).hexdigest(),runs=[])
for rec in get('actions/runs?per_page=100&head_sha='+head)['workflow_runs']:
 assert rec['head_sha']==head
 m=take(rec,'id run_attempt name event created_at updated_at head_sha status conclusion html_url')
 m['jobs']=[take(j,'id html_url name head_sha status conclusion started_at completed_at') | {'nonSuccessSteps': [take(step,'name status conclusion number') for step in j.get('steps',[]) if step.get('conclusion')!='success']} for j in get('actions/runs/'+str(rec['id'])+'/jobs?per_page=100')['jobs']]
 m['artifacts']=[take(a,'id name digest size_in_bytes expired created_at expires_at')|{'link':rec['html_url']+'/artifacts/'+str(a['id'])} for a in get('actions/runs/'+str(rec['id'])+'/artifacts?per_page=100')['artifacts']]
 res['runs'].append(m)
res['end']=now()
(d/sys.argv[1]).write_text(json.dumps(res,ensure_ascii=False,indent=2)+'\n')
print(head,res['end'],res['ledgerWithLF'],[(r['name'],r['conclusion'])for r in res['runs']])
