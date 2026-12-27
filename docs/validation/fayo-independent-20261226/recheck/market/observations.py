"""Operator-selected research windows. Read the venue's dated spreadsheet only."""
from fetch import *
import io,openpyxl
root='https://www.szse.cn/api/report/ShowReport?SHOWTYPE=xlsx&CATALOGID='
def report(kind,a,b=None):
    urls={
       'quotes':('1815_stock_snapshot','trend','txtBeginDate='+a+'&txtEndDate='+str(b)),
       'indices':('1826_snapshot','trend','txtBeginDate='+a+'&txtEndDate='+str(b)),
       'stock':('1815_stock','trend/quo','txtBeginDate='+a),
       'index':('1826','trend/exp','txtBeginDate='+a),
       'fund':('1815_stock','trend/quo','txtBeginDate='+a),
       'industry':('1804_gptj_merge_after','stock/deal','txtQueryDate='+a+'&zqlbdm=GP'),
       'stock2':('1815_stock_snapshot','trend','txtBeginDate='+a+'&txtEndDate='+str(b)+'&txtDMorJC=000795'),
    }
    id,ref,params=urls[kind]
    name=kind+a+(b or '')+'.xlsx'
    exists=Path('raw/'+name+'.meta').exists()
    buf=fetch(name,root+id+'&TABKEY='+('tab2' if kind=='fund' else 'tab1')+'&'+params,'https://www.szse.cn/market/'+ref+'/index.html')
    if not buf:raise SystemExit('unavailable '+name)
    if not buf.startswith(b'PK'):raise SystemExit('not workbook '+name)
    w=openpyxl.load_workbook(io.BytesIO(buf),read_only=True)
    w.active.reset_dimensions()
    data=w.active.values
    for i,row in enumerate(data):
        if i<=1:print(row,flush=True)
    print(name,i+1,row,flush=True)
    if not exists:time.sleep(10)
if __name__=='__main__':
 for arg in sys.argv[1:]:
    report(*arg.split(','))
