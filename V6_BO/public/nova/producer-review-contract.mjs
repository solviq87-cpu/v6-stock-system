// Shared presentation vocabulary, independent of either card renderer.
export const PRODUCER_LABELS=Object.freeze({'candidate-pool':'精选池','trend-pool':'趋势池',ztPre:'涨停前形态',trendScan:'全市场趋势',steadyUp:'连续收涨',yier:'一进二',lianban:'连板接力'});
export const PRODUCER_WINDOW_STATES=Object.freeze({'pending-close':'等待对应交易日收盘',registered:'已登记',observed:'原价窗口已回验',
 'awaiting-original-evidence':'等待同源原始行情','calendar-unknown':'交易日历未核实',
 'original-evidence-incomplete':'原入选依据不完整','late-observation':'事后登记，非前瞻样本',
 conflict:'原始版本冲突','missing-bar':'缺少原始日线','invalid-bar':'原价证据无效',
 'basis-unknown':'复权口径未核实','volume-unknown':'成交量未知',
 'suspended-or-no-volume':'停牌或无成交','corporate-action-unknown':'公司行为待核验',
 'unverified-original-task':'原任务或窗口凭据待核验','source-unavailable':'原始来源不可用'});
export const producerWindowStatusLabel=status=>Object.hasOwn(PRODUCER_WINDOW_STATES,status)?PRODUCER_WINDOW_STATES[status]:'原窗口状态待核验';

export const SCAN_STAGE_LABELS=Object.freeze({'not-recorded':'尚无可查询的逐股扫描回执','outside-dated-listing':'来源返回，但不在当日沪深北 A 股挂牌名册','listed-without-source-row':'已挂牌，本批未取得行情','outside-received-universe':'该批来源未收到此证券',
   'ambiguous-source-security':'来源中证券身份重复，结果待核实','price-unavailable':'缺少有效价格',
   'not-prescreened':'未进入该批预筛名单','not-scored':'已进入预筛，尚无可用的评分结果',
   scored:'已评分，未进入该批最终精选名单',published:'已进入该批最终精选名单'});
