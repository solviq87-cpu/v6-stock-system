"""Exercise the original import flow through both frozen navigation layouts."""
from pathlib import Path
import json,sys
from verify_brief58 import main,local_pair,expect
from verify_workbook55 import build_workbook,run

def verify(browser,base,password,root):
    _,viewer,token,visitor,_,_=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    sample=root/'local-input.xlsx'
    source=build_workbook(Path(sys.argv[2]),sample)
    report=root/'workbook-proof.json'
    run(browser,base,password,sample,source,report,native=True,editor_token=token)
    result=json.loads(report.read_text())
    viewer.add_init_script("localStorage.setItem('qd_device',"+json.dumps(visitor)+");localStorage.setItem('qd_role','view')")
    viewer.goto(base+'/nova/index.html#/lab/sources?focus=workbook',wait_until='domcontentloaded')
    expect(viewer.get_by_text('此功能需要编辑身份',exact=True)).to_be_visible()
    expect(viewer.get_by_label('股票清单文件',exact=True)).to_have_count(0)
    assert not events.read_text(),events.read_text()
    return dict(result,viewerDenied=True,notifications=0,routes=['/','/m'])
if __name__=='__main__':main(verify)
