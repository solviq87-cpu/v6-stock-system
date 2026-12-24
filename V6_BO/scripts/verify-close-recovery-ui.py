"""Read an isolated recovered daily file in a new application process."""
import hashlib,json,shutil,sys
from pathlib import Path
from verify_brief58 import main,local_pair,expect

def prepare(launch):
    def start(root,*args,**kwargs):
        cache=root/'.kline_cache'
        cache.mkdir()
        shutil.copyfile(sys.argv[2],cache/'600036.json')
        return launch(root,*args,**kwargs)
    return start

def verify(browser,base,password,root):
    edit,view,token,visitor,origin,headers=local_pair(browser,base,password)
    file=root/'.kline_cache/600036.json'
    before=file.read_bytes()
    result=edit.request.get(base+'/api/kline?code=600036&n=100',headers=headers).json()
    q=result.get('dataQuality',{})
    assert result.get('ok') and q.get('rebuiltTail') and q.get('learningEligible') is False,(q,result.get('error'))
    last=result['rows'][-1]
    saved=json.loads(before)
    assert all(last[k]==saved['rows'][-1][k] for k in ('date','open','high','low','close','volume'))
    assert q['receivedAt']==saved['receivedAt']
    panels=[]
    for page,key,role,width in [(edit,token,'edit',1440),(view,visitor,'view',390)]:
        page.set_viewport_size(dict(width=width,height=950))
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        page.goto(base+'/nova/index.html#/pulse/stock')
        # Exercise the real drawer with the regular cache route. A pinned
        # closing scan intentionally uses its own immutable reported series.
        page.evaluate('''async ({role,code,name,day})=>{
            const {createStockDrawer}=await import('/nova/market.js');
            const api=async(url,{signal}={})=>{
                if(!url.startsWith('/api/'))throw Error('unexpected path');
                const res=await fetch(url,{signal,headers:{Authorization:'Bearer '+localStorage.getItem('qd_device')}});
                return res.json();
            };
            const state=await api('/api/state');
            const drawer=createStockDrawer({role,canEdit:role==='edit',state,api,findStock(){return null;},
                onState(){},onStockSelection(){},notify(){},navigate(){}});
            document.body.append(drawer.element);
            await drawer.open(code,{code,name,tradeDate:day});
        }''',dict(role=role,code=saved['code'],name=saved['name'],day=last['date']))
        drawer=page.get_by_role('dialog',name='股票研究面板')
        label='末根按收盘快照校正，不作原始学习样本'
        expect(drawer.get_by_text(label,exact=False)).to_be_visible(timeout=10000)
        assert drawer.evaluate('(d)=>d.scrollWidth<=d.clientWidth+1')
        panels.append(dict(width=width,role=role,label=label))
    assert file.read_bytes()==before
    return dict(scope="fresh isolated process, mounted drawer, authenticated cache route, no pinned scan",savedHash=hashlib.sha256(before).hexdigest(),readOnly=True,panels=panels,
                code=result['code'],quality=q,close=last['close'],date=last['date'])

if __name__=='__main__':
    main(verify,prepare)
