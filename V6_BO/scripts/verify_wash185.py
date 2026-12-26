"""Verify same-batch research disclosures on the frozen wash page, with outbound access disabled."""
from verify_brief58 import main,local_pair,expect
from verify_quant184 import prepare
import subprocess, time, json, shutil, hashlib
from unittest.mock import patch

def isolate(original):
    def launch(root,*a,**kw):
        block=root/'offline.cjs'
        block.write_text("""const net=require('node:net');
const connect=net.Socket.prototype.connect;
net.Socket.prototype.connect=function(...args){
  const options=Array.isArray(args[0])?args[0][0]:args[0];
  if(!['localhost','127.0.0.1','::1'].includes(options?.host)) {
    process.nextTick(()=>this.destroy(Error('offline verification')));
    return this;
  }
  return connect.apply(this,args);
};
""")
        real=subprocess.Popen
        def configure(args,**opts):
            return real([args[0],'-r',str(block),*args[1:]],**opts)
        with patch.object(subprocess,'Popen',configure):
            return prepare(original)(root,*a,**kw)
    return launch

def verify(browser,base,password,root):
    edit,view,key,visitor,origin,headers=local_pair(browser,base,password)
    stock=json.loads((root/'stocks_snapshot.json').read_bytes())
    events=root/'wash-events'
    events.write_text('')
    rows=[]
    mobile=browser.new_page(service_workers='block',viewport={'width':390,'height':900},is_mobile=True,has_touch=True)
    for page in (edit,mobile):
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','edit')")
        def wait(method):
            return page.expect_response(lambda r:'/api/wash-trend?' in r.url and r.request.method==method,timeout=60000)
        url=base+'/nova/index.html#/opportunities/wash'
        with wait('GET') as before:page.goto(url)
        for method in ('POST','GET'):
            with wait(method) as q:
                if method=='POST':page.get_by_role('button',name='盘中重算本池',exact=True).click()
                else:page.reload()
            data=q.value.json()
            print(method,data.get('status'),data.get('note'),data.get('snapshotDay'),data.get('error'),flush=True)
            assert data['status']=='partial' and data['completeForScope'] is False
            assert data['count'] is None and data['items']==[]
            assert data['stockSnapshotAt']==stock['at'] and data['stockSnapshotVersion']==stock['snapshotVersion']
            assert all(data[k] is False for k in ('marketFrozen','boardFallback','freezeUnavailable','snapshotRetained'))
            cov=data['washCoverage']
            assert sum(cov['reasons'].values())==cov['unjudged']>0
            receipt=page.locator('[data-pool-receipt="wash"]')
            expect(receipt).to_contain_text('主动重算' if method=='POST' else '读取结果',timeout=15000)
            if not receipt.evaluate('el=>el.open'):receipt.locator('summary').click()
            text=receipt.inner_text()
            assert all(v in text for v in ['范围回退 否','收盘冻结 否','归档缺失 否','保留快照 否','2026-12-21',
             '接口报告数量 待核验',data['note']]),text[:350]
            assert '当前范围已完成筛选，0只' not in page.locator('body').inner_text()
            page.wait_for_function('document.documentElement.scrollWidth<=innerWidth',timeout=5000)
            rows.append(dict(width=page.viewport_size['width'],method=method,text=text,at=int(time.time()*1000),
                data={k:v for k,v in data.items() if not k.startswith('repair')}))
    assert events.read_text()=='scan;scan;',events.read_text()
    return dict(rows=rows,scope='isolated restored public batch, outbound blocked, no trigger on GET',
        inputHash=hashlib.sha256((root/'stocks_snapshot.json').read_bytes()).hexdigest())
if __name__=='__main__':main(verify,isolate)
