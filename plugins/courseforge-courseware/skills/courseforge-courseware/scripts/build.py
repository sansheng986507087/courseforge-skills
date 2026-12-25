"""Compile one offline work. Only trusted templates in this skill contain code."""
import argparse
import base64
import hashlib
import html
import json
import re
from pathlib import Path

ASSETS = Path(__file__).resolve().parents[1] / "assets"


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
        if any(ord(char) < 32 for char in value):
            raise ValueError(f"{key} 请使用单行文本")
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_-]*", spec["id"]):
        raise ValueError("id 请用英文字母或数字开头，可附加短横线与下划线")


# Each triple is [minimum, opening value, maximum], in whole units.
MODELS = {
    "shear": {"base": (2, 12), "height": (1, 8), "shift": (0, 10)},
    "steps": {"count": (1, 12), "stride": (1, 10)},
}


def validate(spec):
    fields(spec, ("id", "title", "lead", "model", "ranges"), ("grade",))
    spec.setdefault("grade", "数学实验室")
    validate_text(spec, {"id": 80, "title": 26, "lead": 70, "grade": 20})
    model = spec["model"]
    if not isinstance(model, str) or model not in MODELS:
        raise ValueError("model 可选 " + "、".join(MODELS))
    ranges = spec["ranges"]
    fields(ranges, MODELS[model])
    for key, (low, high) in MODELS[model].items():
        values = ranges[key]
        if (not isinstance(values, list) or len(values) != 3
                or not all(type(n) is int and low <= n <= high for n in values)
                or not values[0] <= values[1] <= values[2] or values[0] == values[2]):
            raise ValueError(f"{key} 需要 [最小值, 初值, 最大值]，在 {low} 到 {high} 之间，且可调")
    if model == "shear" and ranges["shift"][2] > ranges["base"][0]:
        raise ValueError("单次剪拼要求最大偏移不超过最小底长")


def asset(name):
    return (ASSETS / name).read_text(encoding="utf-8")


def render(spec):
    validate(spec)
    data = json.dumps(spec, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    data = data.replace("<", "\\u003c").replace(">", "\\u003e").replace("&", "\\u0026")
    code = asset(spec["model"] + ".js") + "\n" + asset("runtime.js")
    digest = base64.b64encode(hashlib.sha256(code.encode("utf-8")).digest()).decode("ascii")
    slots = {
        "TITLE": html.escape(spec["title"]),
        "DATA": data,
        "DIGEST": digest,
        "CSS": asset("style.css"),
        "CODE": code,
    }
    return re.sub(r"\{\{([A-Z]+)\}\}", lambda match: slots[match[1]], asset("index.html"))


def main():
    parser = argparse.ArgumentParser(description="将数学实验原稿构建为单文件动态课件")
    parser.add_argument("work", type=Path, help="UTF-8 JSON 原稿")
    parser.add_argument("output", type=Path, help="新的 .html 文件")
    options = parser.parse_args()
    try:
        if options.output.suffix.lower() != ".html":
            raise ValueError("请使用 .html 扩展名")
        spec = json.loads(options.work.read_text(encoding="utf-8-sig"))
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
