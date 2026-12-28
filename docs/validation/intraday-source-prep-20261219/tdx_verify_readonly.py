#!/usr/bin/env python3
"""通达信盘中字段只读验证（离线准备，交易时段在家里 Windows 运行）。

两条路线分开，禁止混淆：
A) 客户端 tqcenter（本地通达信客户端桥）: 目标字段 Zangsu(涨速)/
   Zjl_HB(主力净流入)免费状态下是否返回——未证实，本脚本只探测。
B) TdxAiData 后台 Key: 付费积分按量扣，默认禁止运行；须用户明确
   批准并记录积分前后余额才可加 --aidata，且 Key 只放本机环境，
   不进聊天/代码/结果文件。
默认 dry-run 只打印计划。只读，不交易。
"""
import argparse, json, time
from datetime import datetime

PLAN = [
    "A tqcenter: 探测模块与方法清单(不臆造 API 名)",
    "A 样本股 600000/000001 快照: Zangsu/Zjl_HB/板块字段是否非空",
    "A 连续采样 60 秒: 字段更新间隔与时刻(15秒时效证据)",
    "B TdxAiData: 默认不跑(付费积分); 批准后先记积分余额再单股小样本",
]

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--run", action="store_true", help="运行 A 路线探测(需本机通达信客户端已开)")
    ap.add_argument("--aidata", action="store_true", help="B 路线(付费积分, 须另行批准, 本脚本仍拒绝自动执行)")
    a = ap.parse_args()
    if a.aidata:
        print("拒绝: TdxAiData 按积分付费, 须用户明确批准+记录积分余额后人工小样本, 不自动跑。")
        return
    if not a.run:
        print("DRY-RUN 计划:\n- " + "\n- ".join(PLAN))
        print("交易时段开客户端后: python tdx_verify_readonly.py --run")
        return
    R = {"run_at": datetime.now().isoformat(timespec="seconds"), "tests": {}}
    def rec(name, ok, detail):
        R["tests"][name] = {"ok": bool(ok), "detail": str(detail)[:2000]}
        print(f"[{'OK' if ok else 'FAIL'}] {name}: {str(detail)[:300]}")
    try:
        import tqcenter  # 客户端桥模块名以本机安装为准
        names = [n for n in dir(tqcenter) if not n.startswith("_")]
        rec("tqcenter_import", True, f"公开成员{len(names)}: {names[:40]}")
        # 方法名未证实: 只列候选, 不盲调未知签名
        cand = [n for n in names if any(k in n.lower() for k in
                ("snapshot", "quote", "market", "sector", "plate", "zangsu", "zjl"))]
        rec("tqcenter_candidates", bool(cand), cand)
        rec("fields_zangsu_zjl", False,
            "待按候选方法签名人工单股调用后填: 字段名/值/时刻/是否免费返回")
    except Exception as e:
        rec("tqcenter_import", False, f"导入失败(客户端未开或模块名不同): {e}")
    open("tdx_verify_result.json", "w", encoding="utf-8").write(
        json.dumps(R, ensure_ascii=False, indent=2))
    print("DONE -> tdx_verify_result.json")

if __name__ == "__main__":
    main()
