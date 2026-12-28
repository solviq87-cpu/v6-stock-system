"""Keep one unchanged non-hit daily file; all other missing histories remain unknown."""
import hashlib,json,os,shutil
from pathlib import Path
from verify_pages85 import prepare,wait_for_scan,main,local_pair,expect
from verify_flow55 import EVIDENCE,MATCHES,is_close_response,checked_receipt

code='000521'

def setup(launch):
    def start(directory,*args,**kwargs):
        daily=directory/'one-daily'
        daily.mkdir()
        shutil.copyfile(Path(os.environ['FAYO_DATA_ROOT'])/'tx'/(code+'.json'),daily/(code+'.json'))
        os.environ['V6_CLOSE_HISTORY_DIR']=str(daily)
        return prepare(launch)(directory,*args,**kwargs)
    return start

def verify(browser,base,password,root):
    prior=json.loads((EVIDENCE/'fayo-1149-close-partial.json').read_bytes())
    sha=hashlib.sha256((root/'one-daily'/(code+'.json')).read_bytes()).hexdigest()
    assert sha==prior['historyFiles'][code]
    edit,view,token,visitor,*_=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    meta=wait_for_scan(edit,base,token)['closeScan']
    assert meta['day']==prior['day'] and meta['counts']['evaluated']==1
    assert meta['counts']['missingHistory']>0 and meta['counts']['matched']==0
    views=[]
    for p,key,role in [(edit,token,'edit'),(view,visitor,'view')]:
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        p.goto(base+('/' if role=='edit' else '/m'),wait_until='domcontentloaded')
        p.locator('[data-go=opp]:visible').first.click()
        with p.expect_response(lambda r:is_close_response(r,MATCHES,meta['day'])) as reply:
            p.locator('#poolTabs [data-pool="10"]').click()
        r=checked_receipt(reply.value,meta)
        assert r['items']==[] and r['totalStocks']==r['totalSignals']==0 and r['totalScanned']==1
        assert r['hasMore'] is False and r['nextCursor'] is None
        panel=p.locator('[data-close-scan="matches"]:visible').first
        expect(panel).to_contain_text('本批复算 1 只 · 已知命中 0 只 · 条件命中 0 次')
        expect(panel).to_contain_text('尚无已核实命中，缺少完整范围回执')
        expect(panel.locator('[data-close-code]')).to_have_count(0)
        views.append(dict(role=role,width=p.viewport_size['width'],message=panel.get_by_role('status').first.text_content()))
    assert not events.read_text()
    return dict(snapshot=meta['snapshotId'],day=meta['day'],counts=meta['counts'],code=code,dailySha256=sha,
                views=views,historicalOnly=True,physicalDevice=False,pushCalls=0)

if __name__=='__main__':main(verify,setup)
