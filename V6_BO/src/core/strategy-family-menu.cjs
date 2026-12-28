'use strict';
// Chapter 4 research crosswalk. Keys are references into the existing
// registry and related research paths. They are never evaluator inputs.
const {isDeepStrictEqual} = require('node:util');
const {loadStrategyCatalog} = require('./wb129-strategy-pools.cjs');
const {buildStrategyRegistry, existingResearchRulePaths} = require('./strategy-registry-coverage');
const {PATTERNS} = require('./radar-pattern-execution');
const source = require('../../strategies/research36.json');

// [title, QS44 chapters, original 36 ids, other source keys, Radar id/name,
// fourteen condition numbers, original pool keys, missing evidence or veto]
const menu = {
  'S-A': ['市场环境过滤', ['09','10'], ['adaptive'], [], [], [], ['scan'],
    '指数、等权宽度、资金参与及情绪须同时可知。缺项或状态切换暂停判断。'],
  'S-B': ['主线共振', ['08','10'], ['sector_resonance','industry_leader','leader_divergence'],
    ['linked:sector_market_relative20','playbook:leader_sector'], [], [5], ['buzhang'],
    '须有市场允许和当期板块扩散，分开检验同期与领先，行业强弱不能证明共振增益。'],
  'S-C': ['趋势温和连阳', ['04','11'], ['ma_trend','price_volume'],
    ['gpt:trend','quality:obv_volume_accumulation20'], [], [3], ['steady','smallyang'],
    '均线或单日放量未证明温和连阳。阳线串缺失、过热或量价不同日均不能确认。'],
  'S-D': ['均线收敛再扩张', ['11','14'], ['bollinger'],
    ['adaptive:ma_cross','sma15_30_aroon25'], [['fourteen/ma-glue-break','均线粘合']], [3], ['pre'],
    '需完整收窄到向上扩张的轨迹、错峰验证及风险许可。布林带和金叉仅作关联对照。'],
  'S-E': ['窄幅平台突破', ['04','11'], ['platform','new_high','chip_breakout'],
    ['gpt:breakout','playbook:platform_breakout','adaptive:donchian_breakout','linked:donchian20_liquidity',
     'linked:narrow_range_expansion','opensource:vnpy_boll_cci_atr'],
    [['research/web-box-break-close','箱体突破'],['fourteen/volume-left-peak','倍量过左峰']], [10,13], ['ztpre'],
    '平台只用此前窗口。收盘、平台宽度、量价和执行空间须确认，冲高回落或逼近涨停不得放行。'],
  'S-F': ['缩量回踩再承接', ['04','11'], ['pullback','restart','turnover'],
    ['playbook:trend_pullback'], [['research/old-duck-head','老鸭头']], [], ['wash'],
    '需先升后缩量回落并有实际承接，原低点和波幅失效证据缺失时不能判断洗盘。'],
  'S-G': ['趋势延续与强弱切换', ['10','11'], ['macd','relative_strength'],
    ['gpt:momentum','playbook:momentum_acceleration','quality:linear_trend_quality20','macd12_26_9_sma30'],
    [['analysis/strong-trend-shape','强势趋势']], [], ['trend','shortline'],
    '高低点和相对强度多期限差须共同验证，阶段权重试验须先登记。'],
  'S-H': ['竞价与连续交易确认', ['04','19'], ['auction','weak_to_strong','late_confirm'], [],
    [], [6,7,8,14], ['auction','intraday'],
    '虚拟撮合、竞价终值与开盘后真实承接分开，日线或尾盘证据不能回填早盘机会。'],
  'S-I': ['涨停后延续与炸板风险', ['04','20'], ['first_board','first_pullback','one_to_two'],
    ['playbook:first_board_quality','playbook:first_to_second','playbook:second_to_third','playbook:reseal_strength'],
    [], [4,9,11], ['relay-first','relay-second','relay-next','limits','preseal'],
    '封板、回封、板块和次日后效须各有时点证据。封死涨停不能当作买入成交。'],
  'S-J': ['公告事件研究', ['07','14'], ['earnings_event','repurchase','news','dragon_tiger'],
    [], [], [12], ['movement'],
    '须核首发、实质进展、修订和异常量价，传闻或采集时点不能替代首次披露。'],
  'S-K': ['板块轮动与扩散', ['05','08'], ['rotation','etf','fund_persistence'],
    ['playbook:money_flow_continuation'], [], [], [],
    '须用当期成员核广度、集中和重叠。未获样本外证据不能推断领先。'],
  'S-L': ['低波与流动性防御', ['04','20'], ['roe','cashflow','value_growth','dividend_lowvol','earnings_accel'],
    ['gpt:quality','playbook:low_vol_quality'], [], [1,2], [],
    '须核下行波动、回撤、盘口流动性及基本面风险。低波不证明可成交。'],
  'S-M': ['超跌反转', ['06','11'], ['oversold','engulfing'],
    ['gpt:reversal','adaptive:bollinger_reentry','opensource:vnpy_atr_rsi','quality:rsv14_reversal_confirmation'],
    [['research/n-reversal','N字反转']], [], [],
    '须有市场及板块回稳和跌后承接。趋势继续下跌为反证。'],
  'S-N': ['多策略共振与冲突裁决', ['12','16'], ['multifactor'],
    ['native:fourteen','native:bazi','native:python'], [], [], ['ranked','quant','conditions','matches'],
    '按原独立方法去重，风险优先。共用特征或同源命中不能增加投票权。'],
  'S-O': ['组合风险刹车与退出', ['18','20'], [], [], [], [], ['focused'],
    '组合层须核持仓相关、行业集中、冷静期、跳空及退出可行性。单股命中不替代账户回执。'],
  'S-P': ['反过拟合与退化保护', ['14','24','26'], [], [], [], [], [],
    '研究层须核时序、预注册、试验消耗、独立留出、净化与回退。历史复算不得充当前向验证。']
};
function index(rows, key) {
  const out = new Map(rows.map(row => [key(row), row]));
  if (out.size !== rows.length || out.has(undefined)) throw Error('duplicate-or-missing-id');
  return id => {
    if (!out.has(id)) throw Error('source-identity-missing');
    return out.get(id);
  };
}
function strategyFamilyMenu(root) {
  const blocked = {canTrade:false, canTrain:false, autoPromotion:false, familyValidated:false};
  try {
    const c = loadStrategyCatalog(root);
    if (!source.researchOnly || source.canTrade !== false || c.rules36.version !== source.version ||
        c.rules36.productionEnabled || !isDeepStrictEqual(c.rules36.strategies, source.strategies))
      throw Error('rule-source-mismatch');
    const rule = index(c.rules36.strategies, x=>x.id);
    const registry = buildStrategyRegistry();
    const {publicRules, adaptiveRules} = existingResearchRulePaths();
    const entry = index([...registry.entries, ...publicRules, ...adaptiveRules],
      x=>x.declaredKey || x.alias || x.sourceId);
    const radar = index(PATTERNS, x=>x.id);
    const condition = index(c.fourteen.conditions, x=>x.i);
    const pool = index(c.pools22.rows, x=>x.key);
    return Object.fromEntries(Object.entries(menu).map(([id, [title, qs44, ids, others, patterns, groups, pools, limits]]) => {
      const references = [...ids.map(x=>'research36:'+x), ...others].map(key => {
        const e = entry(key);
        const ref = {key, sourceId:e.sourceId, sourceRef:e.sourceRef || 'V6_BO/src/core/adaptive-market-lab.js',
          scope:e.tier || 'related-research'};
        if (e.tier !== 'research36') return {...ref, label:e.label || key};
        const r = rule(e.sourceId);
        if (e.sourceVersion !== source.version || r.family !== e.family || !r.experimental || !r.invalidation)
          throw Error('rule-contract-mismatch');
        return {...ref, label:r.name, originalFamily:r.family, version:e.sourceVersion,
          enabled:r.enabled, predicates:r.rules, invalidation:r.invalidation};
      });
      const radarPatterns = patterns.map(([key,name]) => {
        if (!c.sixForms.names.includes(name) || !c.sixForms.domainNames.includes(name)) throw Error('pattern-missing');
        return {name,...radar(key)};
      });
      const fourteen = groups.map(condition);
      if (fourteen.some(x=>!x.name)) throw Error('condition-missing');
      return [id, {title, status:'related-sources-only', qs44, dtl:registry.originalConditions,
        registryCompleteness:registry.completeness, references, radarPatterns, fourteen,
        pools:pools.map(k=>{const {key,name} = pool(k); return {key,name};}), limits, ...blocked}];
    }));
  } catch (err) {
    // Archives without matching original configuration retain their legacy
    // module manifest, never a partial crosswalk presented as verified.
    return Object.fromEntries(Object.entries(menu).map(([id, [title]]) =>
      [id, {title,status:'unknown',reason:err.code || 'catalog-inconsistent', ...blocked}]));
  }
}
module.exports = {strategyFamilyMenu};
