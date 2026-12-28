"""MD07/12 partial evidence. Re-encode the four checked values from existing
Tencent receipts, then inject separately labelled negative controls offline."""
from datetime import datetime,timedelta,timezone
from pathlib import Path
import json,subprocess
from unittest.mock import patch
from verify_pages85 import prepare as with_scan,wait_for_scan,local_pair,main,expect

def load(name):
    return json.loads((Path(__file__).resolve().parents[2]/'docs/validation'/('fayo-1149-'+name+'.json')).read_text())
first=load('transport-clocks')['index']
again=load('governor-resume')['ref']['index']
def packet(raw,case):
    lines=[]
    for key,row in raw['items'].items():
        if key=='sh' and case=='partial':continue
        fields=['']*40
        fields[2:5]=[row['code'][2:],str(row['price']),str(row['previousClose'])]
        stamp=row['quoteAt']
        if key=='sh':
            if case=='older':stamp-=1000
            if case=='conflict':fields[4]=str(row['previousClose']+1)
            if case=='advance':stamp+=1000
        fields[30]=datetime.fromtimestamp(stamp/1000,timezone(timedelta(hours=8))).strftime('%Y%m%d%H%M%S')
        lines.append('v_'+row['code']+'="'+'~'.join(fields)+'";')
    return dict(text=''.join(lines),receivedAt=raw['items']['sh']['receivedAt'])

def prepare(launch):
    original=subprocess.Popen
    def start(cmd,*args,**kwargs):
        if cmd==['node','server.js']:
            root=Path(kwargs['cwd'])
            with (root/'server.js').open('a') as f:f.write("""
;em.requestQuoteBytes=async (url,opts)=>{
 if(!url.endsWith('/q=sh000001,sz399001,sz399006,sh000688')||!opts?.withReceipt)throw Error('offline');
 const p=JSON.parse(require('fs').readFileSync('index-packet'));
 return {bytes:Buffer.from(p.text),receivedAt:p.receivedAt};
};
""")
        return original(cmd,*args,**kwargs)
    def wrapped(*args,**kwargs):
        with patch.object(subprocess,'Popen',start):return with_scan(launch)(*args,**kwargs)
    return wrapped

def verify(browser,base,password,root):
    edit,view,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    scan=wait_for_scan(edit,base,token)['closeScan']
    assert first['closeDay']==again['closeDay']==scan['day']
    for k in first['items']:
        assert all(first['items'][k][a]==again['items'][k][a] for a in ('price','previousClose','quoteAt','code'))
    url=base+'/api/reference-indexes'
    results=[]
    for case in ['first','repeat','partial','older','conflict','replay','advance']:
        raw=first if case=='first' else again
        (root/'index-packet').write_text(json.dumps(packet(raw,case)))
        if case in ('first','older','conflict','replay'):
            page=edit if case in ('first','older') else view
            role,key=('edit',token) if page==edit else ('view',visitor)
            page.add_init_script("localStorage.setItem('qd_device','"+key+"');localStorage.setItem('qd_role','"+role+"')")
            page.goto('about:blank')
            page.goto(base+'/nova/index.html#/pulse/sectors')
            with page.expect_response(url) as response:
                page.get_by_text('查看四大指数原始回执',exact=True).click(timeout=12000)
            body=response.value.json()
            expect(page.locator('.fy-index-receipt-row')).to_have_count(4 if case=='first' else 3)
            if case!='first':
                label='源端时点早于已核对记录' if case=='older' else '同一源端时点数值冲突，等待更新'
                expect(page.get_by_text('上证指数 · '+label,exact=True)).to_be_visible()
        else:body=edit.request.get(url,headers=headers).json()
        state=edit.request.get(base+'/api/state',headers=headers).json()
        dash=state['reviewDashboard']
        stamp=dash.get('indexObservedAt')
        print(case,body.get('rejected'),stamp,flush=True)
        if case in ('conflict','replay'):
            assert not dash.get('indices') and stamp is None and body['rejected']=={'sh':'clock-conflict'}
        else:
            assert len(dash['indices'])==4 and stamp==(again if case=='advance' else first)['items']['sh']['receivedAt']
            assert dash['indices'][0]['quoteAt']==first['items']['sh']['quoteAt']+(1000 if case=='advance' else 0)
        results.append(dict(case=case,control=case not in ('first','repeat'),missing=body['missing'],
                            rejected=body['rejected'],publishedAt=stamp))
    assert not events.read_text()
    return dict(snapshot=scan['snapshotId'],rows=results,live=False,scope='offline re-encoded Tencent values with labelled controls')

if __name__=='__main__':main(verify,prepare)
