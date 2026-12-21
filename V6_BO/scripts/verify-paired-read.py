"""RT008. Only repeat the affected read, never backfill a prior whole-run score."""
from verify_pages85 import main,prepare,local_pair,wait_for_scan
import json

def verify(browser,base,password,root):
    page,_,token,*_=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    scan=wait_for_scan(page,base,token)['closeScan']
    day=scan['day']
    page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
    page.goto(base+'/nova/index.html#/settings/diagnostics',wait_until='domcontentloaded')
    path='/api/close-review-evidence'
    bad=page.request.get(base+path+'?view=paired&date='+day,headers={'Origin':base,'Authorization':'Bearer '+token})
    assert bad.status==400
    result=page.evaluate("""async path=>{
     const {readCardEvidence}=await import('/nova/card-audit.mjs');
     const {createClient}=await import('/nova/client.js');
     const {retainedReviewUrl}=await import('/nova/close-scan-panel.mjs');
     const client=createClient(),calls=[];
     const api=async(url,options)=>{
      if(!url.startsWith(path))return client.api(url,options);
      try{const value=await client.api(url,options);calls.push([url,200]);return value;}
      catch(e){calls.push([url,e.status]);throw e}
     };
     const r=await readCardEvidence({api,role:'edit',code:'600884',signal:new AbortController().signal,onlyPaths:[path]});
     let rejected=0;
     for(const [date,view] of [['2026-02-30','paired'],[r.date,'other'],[r.date+'&date=2','relay']]){
      try{retainedReviewUrl(date,view)}catch{rejected++}
     }
     return {calls,rejected,relay:retainedReviewUrl(r.date,'relay'),views:r.cards.map(c=>[c.cardId,c.routes.find(x=>x.path===path)?.reason])};
    }""",path)
    print(result,flush=True)
    assert result['rejected']==3 and result['relay']==path+'?view=relay&retained=1&date='+day
    assert len(result['calls'])==1 and result['calls'][0][0]==path+'?view=paired&retained=1&date='+day
    assert result['calls'][0][1] in (404,503) and result['views'] and all('已读取' not in reason for _,reason in result['views'])
    assert not events.read_text()
    return dict(day=day,snapshot=scan['snapshotId'],oldStatus=bad.status,notifications=0,**result)

if __name__=='__main__':main(verify,prepare)
