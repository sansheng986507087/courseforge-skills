"""Build a self-contained interactive maths board with local JSXGraph assets."""
import base64
import hashlib
import html
import json
import math
from pathlib import Path
import re

ASSETS = Path(__file__).resolve().parents[1] / "assets" / "mathlab"
LABS = {
    "linear": ("一次函数", ("slope", "intercept", "targetSlope")),
    "bisector": ("垂直平分线", ("a", "b", "offset")),
    "numberline": ("数轴加法", ("start", "delta")),
}


def _fields(item, keys, label):
    if not isinstance(item, dict) or set(keys) != set(item):
        raise ValueError(f"{label} 应只含 " + "、".join(keys))


def _number(value, limit, key, half=False):
    if (type(value) not in (int, float) or not -limit <= value <= limit
            or not math.isfinite(value) or value * (2 if half else 1) % 1):
        step = "0.5 的整倍数" if half else "整数"
        raise ValueError(f"{key} 应为 −{limit} 到 {limit} 之间的{step}")


def validate(spec):
    _fields(spec, ("model", "id", "title", "grade", "lead", "labs"), "数学画板原稿")
    if spec["model"] != "mathlab":
        raise ValueError("数学画板需要 model 为 mathlab")
    for key, maximum in (("id", 80), ("title", 26), ("grade", 20), ("lead", 70)):
        text = spec[key]
        if (not isinstance(text, str) or not text.strip() or len(text) > maximum
                or re.search(r"[\x00-\x1f\x7f-\x9f\ud800-\udfff\u2028\u2029]", text)):
            raise ValueError(f"{key} 需要 1 至 {maximum} 个字符的单行文本")
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_-]*", spec["id"]):
        raise ValueError("id 请用英文字母或数字开头，可附加短横线与下划线")
    labs = spec["labs"]
    if not isinstance(labs, dict) or not labs or not labs.keys() <= LABS.keys():
        raise ValueError("labs 至少需要 linear、bisector、numberline 中的一项")
    for key, lab in labs.items():
        _fields(lab, LABS[key][1], key)
        if key == "linear":
            for field in LABS[key][1]:
                _number(lab[field], 2, field, half=True)
            if lab["targetSlope"] == lab["slope"]:
                raise ValueError("targetSlope 应与初始 slope 不同")
        elif key == "bisector":
            for name in ("a", "b"):
                point = lab[name]
                if not isinstance(point, list) or len(point) != 2:
                    raise ValueError(f"{name} 应为一组 [x, y] 坐标")
                _number(point[0], 3, name + ".x")
                _number(point[1], 2, name + ".y")
            if lab["a"] == lab["b"]:
                raise ValueError("两端点不能重合")
            _number(lab["offset"], 3, "offset", half=True)
        else:
            for field in LABS[key][1]:
                _number(lab[field], 5, field)


def summary(spec):
    return f"{spec['title']}，含" + "、".join(name for key, (name, _) in LABS.items()
                                             if key in spec["labs"])


def render(spec):
    validate(spec)

    def asset(name):
        return (ASSETS / name).read_text(encoding="utf-8")

    library = asset("vendor/jsxgraphcore.js")
    code = library + "\n;\n" + asset("lab.js")
    if "</script" in code.lower():
        raise ValueError("画板脚本包含脚本结束标记")
    data = json.dumps(spec, ensure_ascii=False, sort_keys=True, separators=(",", ":"),
                      allow_nan=False).replace("<", r"\u003c").replace(">", r"\u003e").replace("&", r"\u0026")
    terms = asset("vendor/LICENSE.MIT") + "\n" + asset("vendor/jsxgraphcore.js.LICENSE.txt")
    slots = {
        "TITLE": html.escape(spec["title"]),
        "GRADE": html.escape(spec["grade"]),
        "LEAD": html.escape(spec["lead"]),
        "TERMS": html.escape(terms),
        "DATA": data,
        "DIGEST": base64.b64encode(hashlib.sha256(code.encode()).digest()).decode("ascii"),
        "CSS": asset("lab.css"),
        "CODE": code,
    }
    return re.sub(r"\{\{([A-Z]+)\}\}", lambda m: slots[m[1]], asset("index.html"))
