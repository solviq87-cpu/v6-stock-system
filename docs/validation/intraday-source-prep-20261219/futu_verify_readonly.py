#!/usr/bin/env python3
"""富途 OpenD 盘中行情只读验证（离线准备，交易时段在家里 Windows 运行）。

红线：只读行情；不导入交易上下文、不解锁交易、不下单、不改账户。
默认 dry-run 只打印计划；加 --run 才连接本机 OpenD(127.0.0.1:11111)。
前提：OpenD 已由用户本人登录，境内 IP 直连（不用境外 VPN 出口，
A 股 LV1 境内/国际按登录 IP 区分）。结果写 futu_verify_result.json，
不含账号/密码/token。API 名称以运行时 hasattr 探测为准，不臆造。
"""
import argparse, json, time
from datetime import datetime

CODES = ["SH.600000", "SZ.000001", "SH.000001"]  # 重点股样本，可改
PLAN = [
    "snapshot: get_market_snapshot 重点股, 记录 update_time 与本地时刻差(延迟)",
    "capital_flow: 探测 get_capital_flow 等资金流方法是否存在并只读调用样本股",
    "plate: get_plate_list/get_plate_stock 板块与成分(板块异动候选)",
    "subscribe: QUOTE 订阅 30 秒计数推送间隔(涨速/15秒时效证据)",
    "rate: 快照批量 10/50 只耗时与限频报错原文",
]

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--run", action="store_true", help="真正连接本机 OpenD(默认只打印计划)")
    ap.add_argument("--host", default="127.0.0.1")
    ap.add_argument("--port", type=int, default=11111)
    a = ap.parse_args()
    if not a.run:
        print("DRY-RUN 计划:\n- " + "\n- ".join(PLAN))
        print("确认 OpenD 本人登录+境内直连后: python futu_verify_readonly.py --run")
        return
    from futu import OpenQuoteContext, RET_OK, SubType, Market, Plate  # 仅行情
    R = {"run_at": datetime.now().isoformat(timespec="seconds"), "tests": {}}
    def rec(name, ok, detail):
        R["tests"][name] = {"ok": bool(ok), "detail": str(detail)[:2000]}
        print(f"[{'OK' if ok else 'FAIL'}] {name}: {str(detail)[:300]}")
    ctx = OpenQuoteContext(host=a.host, port=a.port)
    try:
        t0 = time.time()
        ret, data = ctx.get_market_snapshot(CODES)
        rec("snapshot", ret == RET_OK,
            f"耗时{time.time()-t0:.2f}s " + (data[["code","last_price","update_time"]].to_dict("records") if ret == RET_OK else data))
        # 资金流方法探测: 名称未证实, 存在才调用, 结果原文记录
        for m in ("get_capital_flow", "get_capital_distribution"):
            fn = getattr(ctx, m, None)
            if fn is None:
                rec(m, False, "方法不存在(版本差异), 记录待查官方文档")
                continue
            try:
                ret, data = fn(CODES[0])
                rec(m, ret == RET_OK, data.head(3).to_dict("records") if ret == RET_OK and hasattr(data, "head") else data)
            except Exception as e:
                rec(m, False, f"调用异常: {e}")
        ret, plates = ctx.get_plate_list(Market.SH, Plate.ALL)
        rec("plate_list", ret == RET_OK, f"板块数={len(plates)}" if ret == RET_OK else plates)
        # 订阅推送间隔(涨速/时效)
        from futu import StockQuoteHandlerBase
        stamps = []
        class H(StockQuoteHandlerBase):
            def on_recv_rsp(self, rsp_str):
                ret, data = super().on_recv_rsp(rsp_str)
                if ret == RET_OK:
                    stamps.append(time.time())
                return ret, data
        ctx.set_handler(H())
        ret, msg = ctx.subscribe(CODES[:2], [SubType.QUOTE])
        if ret == RET_OK:
            time.sleep(30)
            gaps = [round(stamps[i+1]-stamps[i], 2) for i in range(len(stamps)-1)]
            rec("subscribe_30s", len(stamps) > 0, f"推送{len(stamps)}次 间隔样本{gaps[:10]}")
            ctx.unsubscribe(CODES[:2], [SubType.QUOTE])
        else:
            rec("subscribe_30s", False, msg)
    finally:
        ctx.close()
        open("futu_verify_result.json", "w", encoding="utf-8").write(
            json.dumps(R, ensure_ascii=False, indent=2))
        print("DONE -> futu_verify_result.json")

if __name__ == "__main__":
    main()
