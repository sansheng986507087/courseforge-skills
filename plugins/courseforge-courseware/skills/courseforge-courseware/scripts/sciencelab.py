"""Build an offline experiment comparing two sliding, non-rotating blocks."""
import base64
import hashlib
import html
import json
from pathlib import Path
import re

ASSETS = Path(__file__).resolve().parents[1] / "assets" / "sciencelab"
LIMITS = {"id": 60, "title": 26, "lead": 70, "grade": 20}


def validate(spec):
    required = set(LIMITS) | {"model", "startFriction", "controlFriction", "initialSpeed"}
    if not isinstance(spec, dict) or spec.get("model") != "sciencelab":
        raise ValueError("摩擦实验需要 model 为 sciencelab 的对象")
    if required - spec.keys():
        raise ValueError("缺少字段 " + "、".join(sorted(required - spec.keys())))
    if spec.keys() - required:
        raise ValueError("不支持的字段 " + "、".join(sorted(spec.keys() - required)))
    for key, limit in LIMITS.items():
        value = spec[key]
        if (not isinstance(value, str) or not value.strip() or len(value) > limit
                or re.search(r"[\x00-\x1f\x7f\ud800-\udfff]", value)):
            raise ValueError(f"{key} 需要 1 至 {limit} 字的非空单行文本")
    if not re.fullmatch(r"[a-z][a-z0-9_-]*", spec["id"]):
        raise ValueError("id 须以小写字母开头，只含小写字母、数字、下划线和短横线")
    for key in ("startFriction", "controlFriction"):
        if type(spec[key]) is not int or not 1 <= spec[key] <= 5:
            raise ValueError(f"{key} 需要 1 至 5 的整数档位")
    speed = spec["initialSpeed"]
    if type(speed) not in (int, float) or speed not in (3, 3.5, 4, 4.5, 5, 5.5):
        raise ValueError("initialSpeed 需为 3 至 5.5 格/秒，步长 0.5")


def summary(spec):
    validate(spec)
    return (f"双轨滑行，A 初始摩擦 {spec['startFriction']} 档，B 固定 {spec['controlFriction']} 档，"
            f"相同初速 {spec['initialSpeed']:g} 格/秒，模拟 3 秒")


def render(spec):
    validate(spec)

    def asset(name):
        return (ASSETS / name).read_text(encoding="utf-8")

    def digest(content):
        return base64.b64encode(hashlib.sha256(content.encode("utf-8")).digest()).decode("ascii")

    data = json.dumps(spec, sort_keys=True, ensure_ascii=False, separators=(",", ":"))
    data = data.replace("<", "\\u003c").replace(">", "\\u003e").replace("&", "\\u0026")
    code = asset("matter.min.js") + "\n" + asset("experiment.js")
    style = asset("style.css")
    values = {
        "TITLE": html.escape(spec["title"]),
        "DATA": data, "CODE": code, "CSS": style,
        "DIGEST": digest(code), "STYLEHASH": digest(style),
        "NOTICE": html.escape(asset("MATTER-LICENSE.txt")),
    }
    return re.sub(r"\{\{([A-Z]+)\}\}", lambda m: values[m[1]], asset("index.html"))
