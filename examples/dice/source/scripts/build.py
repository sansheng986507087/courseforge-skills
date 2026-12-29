"""Generate an offline, accessible comparison, time series or part-to-whole chart from one JSON source."""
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
    require(not re.search(r"[\x00-\x08\x0b-\x1f\ud800-\udfff]", value),
            f"{key} 含无法显示的字符")
    return value.strip()


def reject_constant(value):
    raise ValueError(f"JSON 不接受非有限数值 {value}")


def unique(pairs):
    obj = dict(pairs)
    require(len(obj) == len(pairs), "JSON 有重复字段，请核对")
    return obj


def exact_number(value, signed=False):
    minimum = -10**9 if signed else 0
    require((type(value) is int or (isinstance(value, Decimal) and value.is_finite()))
            and minimum <= value <= 10**9,
            f"数值须介于 {minimum} 与 10 亿之间，缺测请写 null")
    if isinstance(value, Decimal):
        require(value.as_tuple().exponent >= -12, "请使用不超过 12 位小数的数值")
    return Fraction(value) if value else Fraction()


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
    mode = data.get("mode", "compare")
    require(mode in ("compare", "trend", "share"), "mode 应为 compare、trend 或 share")
    model["mode"] = mode
    model["quiz"] = data.get("quiz", True)
    require(type(model["quiz"]) is bool, "quiz 应为布尔值 true 或 false")
    if mode == "share":
        require(data.get("denominator") in ("all", "visible"), "构成图须指定 denominator 为 all 或 visible")
        model["denominator"] = data["denominator"]
    else:
        require("denominator" not in data, "只有构成图使用 denominator")
    if mode == "trend":
        model["timeUnit"] = text(data, "timeUnit", 12)
    else:
        require("timeUnit" not in data, "只有趋势图使用 timeUnit")
    scale = 10 ** digits

    def rounded(number):
        # Round half up once per category, after addition. Keep integers in JavaScript.
        ticks = math.floor(abs(number) * scale + Fraction(1, 2))
        return -ticks if number < 0 else ticks

    rows = data.get("rows")
    require(isinstance(rows, list) and 2 <= len(rows) <= 60, "rows 需要 2 至 60 个类别")
    model["rows"] = []
    labels = set()
    displayed = {}
    zero_lost = False
    ties_created = False
    for idx, row in enumerate(rows, 1):
        require(isinstance(row, dict), f"第 {idx} 行须为对象")
        label = text(row, "label", 64)
        raw = None
        if mode == "trend":
            require(type(row.get("at")) is int and 0 <= row["at"] <= 10**12,
                    f"{label} 需要用非负整数 at 标明相对起点的时间")
            require(not model["rows"] or row["at"] > model["rows"][-1]["at"],
                    f"{label} 的时间 at 必须严格递增")
        else:
            require("at" not in row, "只有趋势图使用 at")
        group = ("同一序列" if mode == "trend" and "group" not in row else
                 f"{len(row['clips'])} 段录音"
                 if "group" not in row and isinstance(row.get("clips"), list)
                 else text(row, "group", 48))
        require(label not in labels, f"类别重复了，请检查 {label}")
        labels.add(label)
        item = {"label": label, "group": group}
        if mode == "trend":
            item["at"] = row["at"]
            require(not model["rows"] or group == model["rows"][0]["group"],
                    "趋势图只能接收同一个分组的一条序列，多组请分图")
        require(("value" in row) != ("clips" in row), f"{label} 请只提供 value 或 clips 中的一项")
        if "clips" in row:
            require(mode == "compare", "clips 用于时长比较，趋势和构成请给同一口径的 value")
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
            raw = total
            item["ticks"] = rounded(total)
        elif row["value"] is None:
            require(mode != "share", f"{label} 缺测，不能把不完整的合计当分母")
            item["ticks"] = None
        else:
            raw = exact_number(row["value"], signed=mode == "trend")
            item["ticks"] = rounded(raw)
            if mode == "share":
                require(raw * scale == item["ticks"], f"{label} 舍入会改变分母，请提高 digits 或换单位")
        ticks = item["ticks"]
        if ticks is not None:
            zero_lost |= ticks == 0 and raw != 0
            ties_created |= displayed.setdefault(ticks, raw) != raw
        model["rows"].append(item)
    require(any(x["ticks"] is not None for x in model["rows"]), "全部缺测，请补充可用于比较的数据")
    if mode == "share":
        require(sum(row["ticks"] for row in model["rows"]) > 0, "构成图分母必须大于零")
    if mode == "trend":
        require(sum(row["ticks"] is not None for row in model["rows"]) >= 2, "趋势图至少需要两个有效时点")
    if zero_lost or ties_created:
        notes = []
        if zero_lost:
            notes.append("非零读数舍入后显示为零")
        if ties_created:
            notes.append("不同原始读数舍入后显示为并列")
        model["precisionNote"] = "精度提醒，" + "，".join(notes) + "。请增加显示位数或换算单位。"
    if "baseline" in data:
        label = text(data, "baseline", 64)
        require(mode == "compare" and any(r["label"] == label and r["ticks"] is not None
                                         for r in model["rows"]), "baseline 必须指向比较图中有读数的类别")
        model["baseline"] = label
    return model


def summary(model):
    rows = model["rows"]
    mode = model["mode"]
    name = {"compare": "类别比较", "trend": "时间趋势", "share": "构成占比"}[mode]
    missing = sum(row["ticks"] is None for row in rows)
    if not model["quiz"]:
        name += "（纯读数）"
    result = f"数据图表 · {name}，{len(rows)} 行，缺测 {missing} 行"
    if mode == "trend":
        pairs = sum(a["ticks"] is not None and b["ticks"] is not None for a, b in zip(rows, rows[1:]))
        result += f"，可比较的相邻时段 {pairs} 个"
    elif mode == "share":
        scope = "全部" if model["denominator"] == "all" else "当前筛选"
        result += f"，分母取{scope}合计"
    else:
        result += f"，{len({r['group'] for r in rows})} 组"
    if "precisionNote" in model:
        result += "。" + model["precisionNote"].rstrip("。")
    return result


def build(data):
    model = normalize(data)
    payload = json.dumps(model, ensure_ascii=False, separators=(",", ":"))
    payload = payload.replace("<", "\\u003c").replace(">", "\\u003e").replace("&", "\\u0026")
    fragments = {
        "TITLE": html.escape(model["title"]),
        "STYLE": (ASSETS / "chart.css").read_text(encoding="utf-8"),
        "SCRIPT": "\n".join((ASSETS / file).read_text(encoding="utf-8")
                            for file in ("measurements.js", "chart.js")),
        "MODEL": payload,
    }
    template = (ASSETS / "page.html").read_text(encoding="utf-8")
    return re.sub(r"@@([A-Z]+)@@", lambda m: fragments[m[1]], template)


def main():
    parser = argparse.ArgumentParser(description="从本地数据制作离线比较、趋势或构成图")
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path, nargs="?")
    parser.add_argument("--check", action="store_true", help="只检查原稿，不渲染、不创建文件")
    args = parser.parse_args()
    if args.check and args.output is not None:
        parser.error("--check 不接受输出路径")
    if not args.check and (args.output is None or args.output.suffix.lower() != ".html"):
        parser.error("请指定新的 .html 输出路径")
    try:
        data = json.loads(args.source.read_text(encoding="utf-8-sig"), parse_float=Decimal,
                          object_pairs_hook=unique, parse_constant=reject_constant)
        if args.check:
            print("校验通过，" + summary(normalize(data)) + "。图形与交互未实测。")
            return
        page = build(data).encode("utf-8")
        args.output.parent.mkdir(exist_ok=True, parents=True)
        with args.output.open("xb") as out:
            out.write(page)
    except RecursionError:
        parser.error("JSON 嵌套层级过深，请简化原稿")
    except FileExistsError:
        parser.error("输出文件已经存在，请另取文件名")
    except ArithmeticError:
        parser.error("数值超出可处理范围，请核对原稿精度与单位")
    except (OSError, ValueError) as exc:
        parser.error(str(exc))


if __name__ == "__main__":
    main()
