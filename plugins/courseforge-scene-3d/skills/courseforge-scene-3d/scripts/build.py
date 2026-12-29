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
    check(not re.search(r"[\x00-\x08\x0b-\x1f\ud800-\udfff]", value), f"{key} 含无法显示的字符")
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


# The datum is the same point used for the runtime callout, in assembly space.
def datum(part):
    offset = part["pieces"][0].get("center", [0, 0, 0])
    return [a + b for a, b in zip(part["center"], offset)]


def measurement(start, end, view, kind):
    depth_axis = {"front": 2, "right": 0, "top": 1}[view]
    delta = [b - a for a, b in zip(start, end)]
    depth = delta[depth_axis]
    if kind == "depth":
        return "same" if abs(depth) <= 1e-9 else ("to" if depth > 0 else "from")
    if kind == "alignment":
        plane = [v for i, v in enumerate(delta) if i != depth_axis]
        return math.hypot(*plane) <= 1e-9
    return math.sqrt(sum(v * v for v in delta))


def validate_observations(observations, points):
    for i, row in enumerate(items(observations, "observations", 1, 24)):
        key = f"observations[{i}]"
        fields(row, "from to view kind explanation expected")
        for field in ("from", "to"):
            name = string(row.get(field), f"{key}.{field}", 64)
            check(name in points, f"{key}.{field} 应为已有部件的 id")
        check(row["from"] != row["to"], f"{key} 需要两个不同部件")
        view, kind = row.get("view"), row.get("kind")
        check(view in ("front", "right", "top"), f"{key}.view 支持 front、right 或 top")
        check(kind in ("alignment", "depth", "distance"),
              f"{key}.kind 支持 alignment、depth 或 distance")
        string(row.get("explanation"), f"{key}.explanation", 240)
        if "expected" not in row:
            continue
        expected = row["expected"]
        actual = measurement(points[row["from"]], points[row["to"]], view, kind)
        if kind == "distance":
            number(expected, f"{key}.expected", 0, 7000)
            match = math.isclose(expected, actual, rel_tol=1e-6, abs_tol=1e-9)
        else:
            match = type(expected) is type(actual) and expected == actual
        check(match, f"{key}.expected 与组装定位点不符，按坐标应为 {json.dumps(actual)}")


def validate(work):
    fields(work, "id title grade task note unit theme view parts questions observations")
    heading(work)
    string(work.get("task"), "task", 180)
    string(work.get("note"), "note", 160)
    string(work.get("unit"), "unit", 15)
    check(work.get("theme", "studio") in ("studio", "sea"), "theme 支持 studio 或 sea")
    view = work.get("view", {})
    fields(view, "yaw pitch")
    number(view.get("yaw", -22), "yaw", -360, 360)
    number(view.get("pitch", 14), "pitch", -90, 90)
    names = set()
    ids = set()
    budget = 0
    kinds = {"box": 3, "sphere": 1, "cylinder": 2, "cone": 2, "frustum": 3}
    for part in items(work.get("parts"), "parts", 2, 24):
        fields(part, "id name description center explode pieces")
        identifier(part.get("id"))
        string(part.get("name"), "name", 24)
        display_name = " ".join(part["name"].split())
        check(display_name not in names and part["id"] not in ids, "部件 name 和 id 均需唯一")
        names.add(display_name)
        ids.add(part["id"])
        string(part.get("description"), "description", 240)
        vector(part.get("center"), "center")
        if "explode" in part:
            vector(part["explode"], "explode")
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
    if any("explode" in part for part in work["parts"]):
        check(all("explode" in part for part in work["parts"]),
              "拆解时请给所有部件设置 explode，固定部件用 [0,0,0]。只观察时全部省略")
        check(len({tuple(part["explode"]) for part in work["parts"]}) > 1,
              "至少两组部件要有不同的拆开方向或距离")

    if "observations" in work:
        points = {part["id"]: datum(part) for part in work["parts"]}
        validate_observations(work["observations"], points)

    if "questions" in work:
        for i, question in enumerate(items(work["questions"], "questions", 1, 24)):
            key = f"questions[{i}]"
            check(isinstance(question, dict), f"{key} 应为一个对象")
            fields(question, "prompt answer hint explanation")
            string(question.get("prompt"), f"{key}.prompt", 180)
            answer = string(question.get("answer"), f"{key}.answer", 64)
            check(answer in ids, f"{key}.answer 应为已有部件的 id")
            string(question.get("hint"), f"{key}.hint", 180)
            string(question.get("explanation"), f"{key}.explanation", 240)


def finite(token):
    value = float(token)
    check(math.isfinite(value), "原稿不能包含 NaN、无穷大或溢出的数值")
    return value


def read_work(source):
    work = json.loads(source.read_text(encoding="utf-8-sig"), object_pairs_hook=unique,
                      parse_float=finite, parse_constant=finite)
    validate(work)
    return work


def summary(work):
    observations = work.get("observations", [])
    checked = sum("expected" in row for row in observations)
    mode = "可拆解" if "explode" in work["parts"][0] else "保持组装"
    return (f"3D 原稿校验通过，{len(work['parts'])} 个部件，{mode}，"
            f"{len(work.get('questions', []))} 道点选题，{len(observations)} 项空间观察，"
            f"其中 {checked} 项已核对预期值。浏览器未实测。")


def build(source, target):
    check(target.suffix.lower() == ".html", "输出文件名应以 .html 结尾")
    work = read_work(source)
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
    parser.add_argument("target", type=Path, nargs="?", metavar="new.html")
    parser.add_argument("--check", action="store_true", help="只校验原稿，不加载页面模板或写入文件")
    args = parser.parse_args()
    if args.check and args.target is not None:
        parser.error("--check 只接受原稿，请去掉输出路径")
    if not args.check and args.target is None:
        parser.error("请指定新的 HTML 输出路径，或使用 --check 只校验原稿")
    try:
        if args.check:
            print(summary(read_work(args.source)))
            return 0
        build(args.source, args.target)
    except FileExistsError:
        parser.error(f"拒绝覆盖已有文件 {args.target}")
    except (OSError, ValueError, RecursionError) as error:
        parser.error(str(error))
    print(args.target)
    return 0


if __name__ == "__main__":
    sys.exit(main())
