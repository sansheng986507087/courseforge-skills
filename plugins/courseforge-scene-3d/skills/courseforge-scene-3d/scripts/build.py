"""Build an offline lesson with the Python standard library."""
import argparse
import base64
from hashlib import sha256
from html import escape
import json
import math
from pathlib import Path
import re
import sys

ASSETS = Path(__file__).resolve().parents[1] / "assets"


def check(ok, message):
    if not ok:
        raise ValueError(message)


def string(value, key, maximum=120):
    check(isinstance(value, str) and 0 < len(value.strip()) and len(value) <= maximum,
          f"{key} 须为 1 到 {maximum} 个字符的非空文字")
    return value


def identifier(value):
    check(re.fullmatch(r"[a-zA-Z0-9_-]+", string(value, "id", 64)),
          "id 只能包含英文字母、数字、连字符和下划线")
    return value


def number(value, key, low=-10000, high=10000):
    check(type(value) in (int, float) and low <= value <= high and math.isfinite(value),
          f"{key} 应当是 {low} 到 {high} 之间的数")
    return value


def items(value, name, low, high):
    check(isinstance(value, list) and low <= len(value) <= high, f"{name} 应有 {low} 到 {high} 项")
    return value


def fields(obj, allowed):
    check(isinstance(obj, dict), f"{allowed.split()[0]} 所属的对象格式有误")
    extra = sorted(set(obj) - set(allowed.split()))
    check(not extra, "无法识别字段 " + ", ".join(extra))


def color(value):
    check(re.fullmatch(r"#[0-9A-Fa-f]{6}", string(value, "颜色", 7)),
          "请使用六位十六进制颜色值，例如 #028072")


def unique(pairs):
    result = {}
    for key, value in pairs:
        check(key not in result, f"重复的字段 {key}")
        result[key] = value
    return result


def heading(work):
    identifier(work.get("id"))
    string(work.get("title"), "title", 48)
    if "grade" in work:
        string(work["grade"], "grade", 40)


def vector(values, key, length=3, low=-1000, high=1000):
    for value in items(values, key, length, length):
        number(value, key, low, high)


def validate(work):
    fields(work, "id title grade task note unit theme view parts")
    heading(work)
    string(work.get("task"), "task", 180)
    string(work.get("note"), "note", 160)
    string(work.get("unit"), "unit", 15)
    check(work.get("theme", "studio") in ("studio", "sea"), "theme 支持 studio 或 sea")
    view = work.get("view", {})
    fields(view, "yaw pitch")
    number(view.get("yaw", -22), "yaw", -360, 360)
    number(view.get("pitch", 14), "pitch", -80, 80)
    names = set()
    ids = set()
    budget = 0
    kinds = {"box": 3, "sphere": 1, "cylinder": 2, "cone": 2, "frustum": 3}
    for part in items(work.get("parts"), "parts", 2, 24):
        fields(part, "id name description center explode pieces")
        identifier(part.get("id"))
        string(part.get("name"), "name", 24)
        check(part["name"] not in names and part["id"] not in ids, "部件 name 和 id 均需唯一")
        names.add(part["name"])
        ids.add(part["id"])
        string(part.get("description"), "description", 240)
        vector(part.get("center"), "center")
        vector(part.get("explode"), "explode")
        for item in items(part.get("pieces"), "pieces", 1, 100):
            fields(item, "shape size color center rotate")
            shape = item.get("shape")
            check(shape in tuple(kinds), "shape 应为 box、sphere、cylinder、cone 或 frustum")
            vector(item.get("size"), "size", kinds[shape], .001, 1000)
            color(item.get("color"))
            if "center" in item:
                vector(item["center"], "局部 center")
            if "rotate" in item:
                vector(item["rotate"], "rotate", 3, -360, 360)
            budget += 12 if shape == "box" else (960 if shape == "sphere" else 160)
    check(budget <= 45000, "几何体过多，请简化模型或分成几份作品")
    check(len({tuple(part["explode"]) for part in work["parts"]}) > 1,
          "至少两组部件要有不同的拆开方向或距离")

def build(source, target):
    check(target.suffix.lower() == ".html", "输出文件名应以 .html 结尾")
    work = json.loads(source.read_text(encoding="utf-8-sig"), object_pairs_hook=unique)
    validate(work)
    data = json.dumps(work, ensure_ascii=False, allow_nan=False,
                      sort_keys=True, separators=(",", ":")).replace("<", "\\u003c")
    template = (ASSETS / "index.html").read_text(encoding="utf-8")
    script = (ASSETS / "runtime.js").read_text(encoding="utf-8")
    digest = base64.b64encode(sha256(script.encode()).digest()).decode("ascii")
    css = (ASSETS / "style.css").read_text(encoding="utf-8")
    output = template.format(title=escape(work["title"]), css=css, script=script,
                             digest=digest, data=data)
    encoded = output.encode("utf-8")
    target.parent.mkdir(parents=True, exist_ok=True)
    with target.open("xb") as file:
        file.write(encoded)


def main():
    parser = argparse.ArgumentParser(description="从作品数据构建离线 HTML")
    parser.add_argument("source", type=Path, metavar="work.json")
    parser.add_argument("target", type=Path, metavar="new.html")
    args = parser.parse_args()
    try:
        build(args.source, args.target)
    except FileExistsError:
        parser.error(f"拒绝覆盖已有文件 {args.target}")
    except (OSError, ValueError, RecursionError) as error:
        parser.error(str(error))
    print(args.target)
    return 0


if __name__ == "__main__":
    sys.exit(main())
