"""Compile one offline work. Only trusted templates in this skill contain code."""
import argparse
import base64
from functools import lru_cache
from itertools import combinations
import hashlib
import html
import json
import re
from pathlib import Path

ASSETS = Path(__file__).resolve().parents[1] / "assets"


def unique_fields(pairs):
    record = {}
    for key, value in pairs:
        if key in record:
            raise ValueError(f"重复字段 {key}")
        record[key] = value
    return record


def reject_constant(token):
    raise ValueError(f"不支持非有限数值 {token}")


def fields(record, required, optional=()):
    if not isinstance(record, dict):
        raise ValueError("需要 JSON 对象")
    missing = set(required) - record.keys()
    extra = record.keys() - set(required) - set(optional)
    if missing:
        raise ValueError("缺少字段 " + ", ".join(sorted(missing)))
    if extra:
        raise ValueError("不支持的字段 " + ", ".join(sorted(extra)))


def validate_text(spec, limits):
    for key, limit in limits.items():
        value = spec[key]
        if not isinstance(value, str) or not value.strip() or len(value) > limit:
            raise ValueError(f"{key} 请填写 1 至 {limit} 个字符")
        if re.search(r"[\ud800-\udfff]", value):
            raise ValueError(f"{key} 含不完整的 Unicode 字符")
        if any(ord(char) < 32 for char in value):
            raise ValueError(f"{key} 请使用单行文本")
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_-]*", spec["id"]):
        raise ValueError("id 请用英文字母或数字开头，可附加短横线与下划线")


def combinations_for(lengths, target):
    """Inventory is finite. Reordering or swapping equal pieces adds no solution."""
    return {tuple(sorted(parts))
            for count in range(1, len(lengths) + 1)
            for parts in combinations(lengths, count)
            if sum(parts) == target}


def possible(lengths, target):
    return bool(combinations_for(lengths, target))


def calculable(numbers, target):
    """Use each card once, allow nonnegative intermediates and exact division."""
    @lru_cache(maxsize=None)
    def solve(hand):
        if len(hand) == 1:
            return hand[0] == target
        for i, a in enumerate(hand):
            for j in range(i):
                b = hand[j]
                remain = hand[:j] + hand[j + 1:i] + hand[i + 1:]
                options = {a + b, a * b, abs(a - b)}
                if b and a % b == 0:
                    options.add(a // b)
                if a and b % a == 0:
                    options.add(b // a)
                if any(solve(tuple(sorted((*remain, value)))) for value in options):
                    return True
        return False
    return solve(tuple(sorted(numbers)))


def validate_calculation(spec):
    fields(spec, ("id", "title", "mode", "target", "grade", "levels"), ("practice",))
    spec.setdefault("practice", False)
    validate_text(spec, {"id": 80, "title": 18, "grade": 10})
    target = spec["target"]
    if type(target) is not int or not 1 <= target <= 99:
        raise ValueError("target 请用 1 至 99 的整数")
    if type(spec["practice"]) is not bool:
        raise ValueError("practice 请用布尔值")
    if not isinstance(spec["levels"], list) or not 1 <= len(spec["levels"]) <= 60:
        raise ValueError("levels 需要 1 至 60 组数字")
    for index, hand in enumerate(spec["levels"], 1):
        if not isinstance(hand, list) or len(hand) != 4 or not all(
                type(n) is int and 1 <= n <= 9 for n in hand):
            raise ValueError(f"第 {index} 题需要四个 1 至 9 的整数")
        if not calculable(hand, target):
            raise ValueError(f"第 {index} 题无解，每张牌用一次，减法不能得负数，除法必须整除")


def validate(spec):
    if isinstance(spec, dict) and spec.get("mode") == "calculation":
        return validate_calculation(spec)
    fields(spec, ("id", "title", "lead", "levels"), ("theme", "win"))
    spec.setdefault("theme", "mosaic")
    spec.setdefault("win", "每段都刚刚好！")
    validate_text(spec, {"id": 80, "title": 22, "lead": 45, "win": 32})
    if spec["theme"] not in ("river", "mosaic"):
        raise ValueError("theme 可选 river 或 mosaic")
    levels = spec["levels"]
    if not isinstance(levels, list) or not 1 <= len(levels) <= 12:
        raise ValueError("levels 需要 1 至 12 关")
    for i, level in enumerate(levels, 1):
        fields(level, ("target", "pieces"), ("solutions",))
        target, pieces = level["target"], level["pieces"]
        if type(target) is not int or not 2 <= target <= 12:
            raise ValueError(f"第 {i} 关 target 应为 2 至 12 的整数")
        if (not isinstance(pieces, list) or not 2 <= len(pieces) <= 6
                or not all(type(n) is int and 1 <= n < target for n in pieces)):
            raise ValueError(f"第 {i} 关 pieces 需要 2 至 6 个正整数，各自小于目标")
        required = level.get("solutions", 1)
        if type(required) is not int or required < 1:
            raise ValueError(f"第 {i} 关 solutions 请用正整数")
        count = len(combinations_for(pieces, target))
        if not count:
            raise ValueError(f"第 {i} 关无解，每件只能使用一次")
        if required > count:
            raise ValueError(f"第 {i} 关仅有 {count} 种不同组合，solutions 超过可达数量")


def summary(spec):
    levels = spec["levels"]
    if spec.get("mode") == "calculation":
        return f"四数运算，目标 {spec['target']}，{len(levels)} 组原稿均有非负整数解"
    counts = [len(combinations_for(row["pieces"], row["target"])) for row in levels]
    return f"拼接，{len(levels)} 关，每关可行组合数 " + "、".join(map(str, counts))


def asset(name):
    return (ASSETS / name).read_text(encoding="utf-8")


def render(spec):
    validate(spec)
    data = json.dumps(spec, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    data = data.replace("<", "\\u003c").replace(">", "\\u003e").replace("&", "\\u0026")
    calculation = spec.get("mode") == "calculation"
    code = asset("calculation.js" if calculation else "runtime.js")
    digest = base64.b64encode(hashlib.sha256(code.encode("utf-8")).digest()).decode("ascii")
    slots = {
        "TITLE": html.escape(spec["title"]),
        "DATA": data,
        "DIGEST": digest,
        "CSS": asset("calculation.css" if calculation else "style.css"),
        "CODE": code,
    }
    if calculation:
        target = str(spec["target"])
        heading = spec["title"].removesuffix(target).rstrip() or "拼出"
        slots.update(GRADE=html.escape(spec["grade"]), GOAL=target, HEAD=html.escape(heading))
    else:
        slots["SCENE"] = asset(spec["theme"] + ".svg")
    template = asset("calculation.html" if calculation else "index.html")
    return re.sub(r"\{\{([A-Z]+)\}\}", lambda match: slots[match[1]], template)


def main():
    parser = argparse.ArgumentParser(description="将拼接或四数计算游戏原稿构建为离线 HTML")
    parser.add_argument("work", type=Path, help="UTF-8 JSON 原稿")
    parser.add_argument("output", type=Path, nargs="?", help="新的 .html 文件")
    parser.add_argument("--check", action="store_true", help="只校验原稿，不读模板或写入文件")
    options = parser.parse_args()
    if options.check and options.output is not None:
        parser.error("--check 不接受输出路径")
    if not options.check and options.output is None:
        parser.error("请指定输出路径，或使用 --check 只校验原稿")
    try:
        spec = json.loads(options.work.read_text(encoding="utf-8-sig"),
                          object_pairs_hook=unique_fields, parse_constant=reject_constant)
        if options.check:
            validate(spec)
            print("校验通过，" + summary(spec) + "。画面和操作未实测。")
            return
        if options.output.suffix.lower() != ".html":
            raise ValueError("请使用 .html 扩展名")
        payload = render(spec).encode("utf-8")
        options.output.parent.mkdir(parents=True, exist_ok=True)
        with options.output.open("xb") as stream:
            stream.write(payload)
    except FileExistsError:
        parser.error("目标已存在，请更换文件名")
    except (ValueError, OSError, RecursionError) as error:
        parser.error(str(error))
    print(f"已生成 {options.output.name}")


if __name__ == "__main__":
    main()
