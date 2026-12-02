"""Check the two-way task index and the wording and batching of the recovered scope offline."""
import csv
import json
import re
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def read_tsv(name):
    with (ROOT / name).open(encoding="utf-8", newline="") as source:
        return list(csv.DictReader(source, delimiter="\t"))


def verify():
    original = read_tsv("original-items.tsv")
    tasks = read_tsv("tasks.tsv")
    by_id = {row["总号"]: row for row in tasks}
    expected_tasks = {f"{i:02}" for i in range(1, 41)}
    assert len(tasks) == len(by_id) and by_id.keys() == expected_tasks
    allowed = {"未开始", "部分", "代码完成待验", "完整工程通过", "存在缺陷阻塞"}
    assert all(row["工程状态"] in allowed and row["真实设备"] and row["正式运行"] for row in tasks)

    expected = {
        "1": {f"{n:02}.{i}" for n in range(1, 13) for i in range(1, 7)},
        "2": {f"{n:02}-{i:02}" for n in range(1, 11) for i in range(1, 7)},
        "3": {f"{n:02}.{i}" for n in range(1, 13) for i in range(1, 9)},
    }
    for chapter, count in (("六", 12), ("八", 30), ("十一", 15), ("十三", 20)):
        expected["3"].update(f"{chapter}.{i}" for i in range(1, count + 1))
    group_fields = {
        "1": "第一组对应原编号",
        "2": "第二组对应原编号",
        "3": "第三组确认关联编号/范围",
    }
    source_lines = (ROOT / "source-group3.md").read_text().splitlines()
    seen = {group: set() for group in expected}
    batches = {group: Counter() for group in expected}
    edges = set()
    for row in original:
        group, item = row["组"], row["原编号"]
        assert item in expected[group] and item not in seen[group], (group, item)
        seen[group].add(item)
        batch = int(re.match(r"\d+", row["核对批次"]).group())
        batches[group][batch] += 1
        if group == "3":
            loc = re.fullmatch(r"source-group3\.md#L(\d+)", row["原条目定位"])
            assert loc, item
            assert source_lines[int(loc[1]) - 1] == f'{item} {row["原台账任务名或所列范围"]}', item
        for task in row["统一40对应号"].split("、"):
            assert task in by_id, (group, item, task)
            reverse = by_id[task][group_fields[group]]
            assert task == "31" or item in reverse.split(), (group, item, task)
            edges.add((task, group, item))
    assert seen == expected
    assert batches == {
        "1": Counter({**dict.fromkeys(range(1, 8), 10), 8: 2}),
        "2": Counter(dict.fromkeys(range(1, 7), 10)),
        "3": Counter({**dict.fromkeys(range(1, 9), 20), 9: 13}),
    }
    for task, row in by_id.items():
        if task == "31":
            continue  # The master scope audit includes every item in each group.
        for group, field in group_fields.items():
            for item in row[field].split():
                if item in expected[group]:
                    assert (task, group, item) in edges
    print(json.dumps({"master": len(tasks), "original": {g: len(v) for g, v in seen.items()},
                      "batches": batches, "mappedEdges": len(edges), "wordingChecked": len(expected["3"]),
                      "certifiesEngineeringOrProduction": False}, ensure_ascii=False))


if __name__ == "__main__":
    verify()
