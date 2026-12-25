"""Generate an offline, accessible category comparison from one JSON source."""
import argparse
import html
import json
import math
import re
from decimal import Decimal
from fractions import Fraction
from pathlib import Path

ASSETS = Path(__file__).resolve().parents[1] / "assets"


def require(condition, message):
    if not condition:
        raise ValueError(message)


def text(obj, key, limit=180):
    value = obj.get(key)
    require(isinstance(value, str) and 0 < len(value.strip()) <= limit,
            f"{key} 须为 1 至 {limit} 字的非空文本")
    return value.strip()


def unique(pairs):
    obj = dict(pairs)
    require(len(obj) == len(pairs), "JSON 有重复字段，请核对")
    return obj


def exact_number(value):
    require(type(value) in (int, Decimal) and 0 <= value <= 10**9,
            "数值须为 0 至 10 亿，缺测请写 null")
    if isinstance(value, Decimal):
        require(value.as_tuple().exponent >= -12, "请使用不超过 12 位小数的数值")
    return Fraction(value)


def normalize(data):
    require(isinstance(data, dict), "原稿须为 JSON 对象")
    model = {k: text(data, k, n) for k, n in (
        ("id", 72), ("title", 70), ("audience", 48), ("measure", 30),
        ("unit", 12), ("source", 400), ("period", 100), ("method", 500))}
    require(re.fullmatch(r"[a-z][a-z0-9_-]*", model["id"]), "id 请用小写英文开头，可含数字、下划线、短横线")
    digits = data.get("digits", 0)
    require(type(digits) is int and 0 <= digits <= 4, "digits 应为 0 至 4 的整数")
    model["digits"] = digits
    model["itemName"] = text(data, "itemName", 12) if "itemName" in data else "一项"
    scale = 10 ** digits

    def rounded(number):
        # Round half up once per category, after addition. Keep integers in JavaScript.
        return math.floor(number * scale + Fraction(1, 2))

    rows = data.get("rows")
    require(isinstance(rows, list) and 2 <= len(rows) <= 60, "rows 需要 2 至 60 个类别")
    model["rows"] = []
    labels = set()
    for idx, row in enumerate(rows, 1):
        require(isinstance(row, dict), f"第 {idx} 行须为对象")
        label = text(row, "label", 64)
        group = (f"{len(row['clips'])} 段录音"
                 if "group" not in row and isinstance(row.get("clips"), list)
                 else text(row, "group", 48))
        require(label not in labels, f"类别重复了，请检查 {label}")
        labels.add(label)
        item = {"label": label, "group": group}
        require(("value" in row) != ("clips" in row), f"{label} 请只提供 value 或 clips 中的一项")
        if "clips" in row:
            clips = row["clips"]
            require(model["unit"] == "秒" and isinstance(clips, list) and 1 <= len(clips) <= 500,
                    f"{label} 的 clips 应含 1 至 500 段录音，单位必须是秒")
            total = Fraction()
            item["clips"] = []
            for n, clip in enumerate(clips, 1):
                require(isinstance(clip, dict) and all(type(clip.get(k)) is int and
                        0 < clip[k] <= 10**12 for k in ("frames", "rate")),
                        f"{label} 第 {n} 段请提供有效的正整数帧数 frames 和采样率 rate")
                length = Fraction(clip["frames"], clip["rate"])
                total += length
                item["clips"].append(dict(frames=clip["frames"], rate=clip["rate"], ticks=rounded(length)))
            require(total <= 10**9, f"{label} 合计过大，请换算单位")
            item["ticks"] = rounded(total)
        elif row["value"] is None:
            item["ticks"] = None
        else:
            item["ticks"] = rounded(exact_number(row["value"]))
        model["rows"].append(item)
    require(any(x["ticks"] is not None for x in model["rows"]), "全部缺测，请补充可用于比较的数据")
    return model


def build(data):
    model = normalize(data)
    payload = json.dumps(model, ensure_ascii=False, separators=(",", ":"))
    payload = payload.replace("<", "\\u003c").replace(">", "\\u003e").replace("&", "\\u0026")
    fragments = {
        "TITLE": html.escape(model["title"]),
        "STYLE": (ASSETS / "chart.css").read_text(encoding="utf-8"),
        "SCRIPT": (ASSETS / "chart.js").read_text(encoding="utf-8"),
        "MODEL": payload,
    }
    template = (ASSETS / "page.html").read_text(encoding="utf-8")
    return re.sub(r"@@([A-Z]+)@@", lambda m: fragments[m[1]], template)


def main():
    parser = argparse.ArgumentParser(description="从本地数据制作离线条形图")
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    try:
        require(args.output.suffix.lower() == ".html", "输出须为新的 .html 文件")
        data = json.loads(args.source.read_text(encoding="utf-8-sig"), parse_float=Decimal,
                          object_pairs_hook=unique)
        page = build(data).encode("utf-8")
        args.output.parent.mkdir(exist_ok=True, parents=True)
        with args.output.open("xb") as out:
            out.write(page)
    except FileExistsError:
        parser.error("输出文件已经存在，请另取文件名")
    except (OSError, ValueError, ArithmeticError) as exc:
        parser.error(str(exc))


if __name__ == "__main__":
    main()
