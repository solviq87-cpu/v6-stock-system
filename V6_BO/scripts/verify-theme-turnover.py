"""Historical projection through the actual review component, without fabricating prior-only rows."""
import json
from pathlib import Path
from verify_brief58 import main,local_pair,expect

def verify(browser,base,password,root):
    editor,viewer,*_=local_pair(browser,base,password)
    original=Path(__file__).resolve().parents[2]/'docs/validation/fayo-1149-daily-themes.json'
    c=json.loads(original.read_text())['comparison']
    expected=[[v['name'],str(v['prior']),str(v['today']),str(v['today']-len(v['continued'])),
               str(v['prior']-len(v['continued'])),'、'.join(v['continued']) or '无'] for v in c['rows']]
    widths=[]
    for page in (editor,viewer):
        page.goto(base+'/nova/index.html',wait_until='domcontentloaded')
        result=page.evaluate("""async c=>{
            const {themeTurnoverView}=await import('/nova/market.js');
            const view=themeTurnoverView(c);
            document.body.replaceChildren(view);
            return {text:view.firstChild.textContent,rows:Array.from(view.querySelectorAll('tbody tr'),
                row=>Array.from(row.cells,cell=>cell.textContent))};
        }""",c)
        assert result['rows']==expected and '前日独有 未提供' in result['text']
        assert '不代表资金迁移' in result['text']
        widths.append(page.viewport_size['width'])
    return dict(componentReplay=True,source=original.name,day=c['day'],priorDay=c['priorDay'],widths=widths,
                summary=result['text'],rows=expected,priorOnly=None,capitalFlowsVerified=False)

if __name__=='__main__':
    main(verify)
