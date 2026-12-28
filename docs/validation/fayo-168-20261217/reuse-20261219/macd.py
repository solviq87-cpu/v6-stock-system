"""Offline comparison only. Run with Polars available and POLARS_MAX_THREADS=4."""
import json, time
import polars as pl
with open('../../fayo-strategy-comparison-20261128/source-receipt.json') as f:
    prices = [r['close'] for r in json.load(f)['stock']['bars']]
t0 = time.perf_counter()
df = pl.DataFrame({'close': prices * 5582, 'batch': [i for i in range(5582) for _ in prices]})
setup = (time.perf_counter()-t0)*1000
def ema(col, span):
    return pl.col(col).ewm_mean(span=span,adjust=False).over('batch')
query = (df.lazy().with_columns((ema('close',12)-ema('close',26)).alias('dif'))
         .with_columns(ema('dif',9).alias('dea')).group_by('batch')
         .agg(pl.col('dif','dea').last(),pl.col('dif','dea').get(-2).name.prefix('prev_'))
         .with_columns(((pl.col('dif')>pl.col('dea')) & (pl.col('prev_dif')<=pl.col('prev_dea'))).alias('gold'),
                       ((pl.col('dif')>0)&(pl.col('dea')>0)).alias('aboveWater'),
                       pl.col('dif','dea','prev_dif','prev_dea').round(3)))
times = []
for i in range(24):
    start = time.perf_counter()
    result = query.collect()
    times.append(round((time.perf_counter()-start)*1000,3))
    assert result.height == 5582 and result.drop('batch').unique().rows() == [(0.253,0.271,0.277,0.275,False,True)]
print(json.dumps(dict(polars=pl.__version__, threads=pl.thread_pool_size(),setup=setup,times=times[3:])))
