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


# The optional stage renderer accepts data only. Geometry and motion are finite
# descriptions, so --check never imports an engine or executes an author script.
def path_points(points, name, dimensions, minimum=3, maximum=128, closed=False):
    rows = items(points, name, minimum, maximum)
    for row in rows:
        vector(row, name, dimensions)
    for a, b in zip(rows, rows[1:] + rows[:int(closed)]):
        check(math.dist(a, b) > 1e-7, f"{name} 相邻点不可重复，闭合时不要再写起点")
    return rows


def polygon(points, name):
    points = path_points(points, name, 2, maximum=256, closed=True)
    area = sum(a * d - b * c for (a, b), (c, d) in zip(points, points[1:] + points[:1]))
    check(abs(area) > 1e-9, f"{name} 面积不能为零")
    return len(points)


def direction(value, key):
    vector(value, key)
    check(math.hypot(*value) > 1e-7, f"{key} 方向不能为零")


def motion(spec, budget):
    kind = spec.get("kind") if isinstance(spec, dict) else None
    options = {"spin": "axis pivot", "swing": "axis pivot angle",
               "slide": "offset", "route": "path follow"}
    check(kind in tuple(options), "motion.kind 支持 spin、swing、slide 或 route")
    fields(spec, "kind period reverse " + options[kind])
    number(spec.get("period"), "period", .25, 3600)
    if "reverse" in spec:
        check(type(spec["reverse"]) is bool, "reverse 须为布尔值")
        check(kind != "slide", "slide 用 offset 的正负控制方向")
    if kind in ("spin", "swing"):
        direction(spec.get("axis"), "axis")
        if "pivot" in spec:
            vector(spec["pivot"], "pivot")
        if kind == "swing":
            number(spec.get("angle"), "angle", .01, 180)
    if kind == "slide":
        direction(spec.get("offset"), "offset")
    if kind == "route":
        path = path_points(spec.get("path"), "motion.path", 3, closed=True)
        check(path[0] == [0, 0, 0], "motion.path 是相对位移，应从 [0,0,0] 开始")
        follow = spec.get("follow", False)
        check(type(follow) is bool, "follow 须为布尔值")
        if follow:
            check(all(math.hypot(b[0]-a[0], b[2]-a[2]) > 1e-7
                      for a, b in zip(path, path[1:] + path[:1])),
                  "follow 需要在水平面内有连续前进方向，竖直路径请关闭跟随")
    budget["joints"] += 1


def stage_pieces(rows, budget, location, depth=0, minimum=1):
    for i, piece in enumerate(items(rows, location, minimum, 2000)):
        path = f"{location}[{i}]"
        try:
            stage_piece(piece, budget, depth, path)
        except ValueError as exc:
            if str(exc).startswith(path + "."):
                raise
            raise ValueError(f"{path}.{exc}") from exc


def stage_piece(piece, budget, depth, path):
    check(depth < 8, "组的嵌套层数过多")
    common = "shape center rotate motion "
    sizes = {"box": 3, "sphere": 1, "ellipsoid": 3, "cylinder": 2,
             "cone": 2, "frustum": 3, "torus": 2, "tube": 1, "extrude": 1}
    options = {"box": "bevel", "sphere": "segments", "ellipsoid": "segments",
               "cylinder": "segments", "cone": "segments", "frustum": "segments",
               "torus": "segments", "tube": "path closed segments",
               "lathe": "profile segments", "extrude": "outline holes bevel", "group": "pieces repeat",
               "loft": "rings segments", "mesh": "points faces flat"}
    shape = piece.get("shape") if isinstance(piece, dict) else None
    check(shape in tuple(options), "stage 不支持该 shape")
    extra = "" if shape == "group" else "color finish "
    if shape in sizes:
        extra += "size "
    fields(piece, common + extra + options[shape])
    if "center" in piece:
        vector(piece["center"], "局部 center")
    if "rotate" in piece:
        vector(piece["rotate"], "rotate", 3, -360, 360)
    if "motion" in piece:
        motion(piece["motion"], budget)
    budget["objects"] += 1
    if shape == "group":
        count = 1
        if "repeat" in piece:
            pattern = piece["repeat"]
            fields(pattern, "count step axis angle")
            count = pattern.get("count")
            check(type(count) is int and 2 <= count <= 256, "repeat.count 应为 2 到 256 的整数")
            if "step" in pattern:
                direction(pattern["step"], "repeat.step")
                vector([v * (count - 1) for v in pattern["step"]], "repeat 总位移")
            if "angle" in pattern or "axis" in pattern:
                direction(pattern.get("axis"), "repeat.axis")
                angle = number(pattern.get("angle"), "repeat.angle", -359.99999, 359.99999)
                check(abs(angle) > 1e-7, "repeat.angle 不能为零")
            check("step" in pattern or "angle" in pattern, "repeat 应提供 step 或 axis 与 angle")
        before = budget.copy()
        stage_pieces(piece.get("pieces"), budget, path + ".pieces", depth + 1)
        for key, value in before.items():
            budget[key] += (count - 1) * (budget[key] - value)
        return

    color(piece.get("color"))
    finish = piece.get("finish", "matte")
    check(finish in ("matte", "metal", "ceramic", "grain", "enamel", "lamp", "leaf"),
          "finish 支持 matte、metal、ceramic、grain、enamel、lamp 或 leaf")
    if finish == "lamp":
        budget["lamps"] += 1
    if shape in sizes:
        size = piece.get("size")
        vector(size, "size", sizes[shape], .001, 1000)
    steps = piece.get("segments", 24)
    check(type(steps) is int and 6 <= steps <= 128, "segments 应为 6 至 128 的整数")
    bevel = piece.get("bevel", 0)
    if "bevel" in piece:
        number(bevel, "bevel", 0, 500)
        check(2 * bevel < min(size), "bevel 应小于最短尺寸的一半")
    if shape == "box":
        cost = 300 if bevel else 12
    elif shape in ("sphere", "ellipsoid"):
        cost = 2 * steps * max(4, steps // 2)
    elif shape == "torus":
        check(size[0] > size[1], "torus 的主半径应大于管半径")
        cost = steps * 24
    elif shape == "tube":
        closed = piece.get("closed", False)
        check(type(closed) is bool, "closed 须为布尔值")
        rows = path_points(piece.get("path"), "tube.path", 3, 3 if closed else 2, closed=closed)
        cost = 20 * max(steps, 4 * len(rows))
    elif shape == "lathe":
        rows = path_points(piece.get("profile"), "profile", 2, 2)
        check(all(x >= 0 for x, y in rows) and any(x > 0 for x, y in rows),
              "profile 首列为非负半径，至少一处大于零")
        cost = 2 * steps * (len(rows) - 1)
    elif shape == "loft":
        rows = items(piece.get("rings"), "rings", 2, 128)
        for row in rows:
            vector(row, "rings", 6)
            check(row[1] >= .001 and row[2] >= .001, "rings 的两个半径不可小于 0.001")
        check(all(a[0] < b[0] for a, b in zip(rows, rows[1:])), "rings 的高度必须递增")
        cost = 2 * steps * len(rows)
    elif shape == "mesh":
        points = items(piece.get("points"), "points", 3, 24000)
        for point in points:
            vector(point, "points")
        if "flat" in piece:
            check(type(piece["flat"]) is bool, "flat 须为布尔值")
        faces = items(piece.get("faces"), "faces", 1, 36000)
        for face in faces:
            items(face, "faces", 3, 3)
            check(all(type(i) is int and 0 <= i < len(points) for i in face) and len(set(face)) == 3,
                  "faces 应为三个互异、从零开始且不越界的顶点编号")
            a, b, c = (points[i] for i in face)
            x, y, z = (n - m for n, m in zip(b, a))
            u, v, w = (n - m for n, m in zip(c, a))
            check(math.hypot(y*w - z*v, z*u - x*w, x*v - y*u) > 1e-12,
                  "faces 含零面积三角形")
        cost = len(faces)
        budget["vertices"] += len(points)
    elif shape == "extrude":
        count = polygon(piece.get("outline"), "outline")
        holes = items(piece.get("holes", []), "holes", 0, 16)
        count += sum(polygon(hole, "holes") for hole in holes)
        cost = (14 if bevel else 6) * count
    else:
        cost = steps * 4
    budget["triangles"] += cost


def shot(spec, ids=None, alternate=False):
    tour = ids is not None
    fields(spec, "yaw pitch span offset" + (" label part move hold light arc" if tour else ""))
    number(spec.get("yaw"), "yaw", -360, 360)
    number(spec.get("pitch"), "pitch", -90, 90)
    if "span" in spec:
        number(spec["span"], "span", .001, 10000)
    if "offset" in spec:
        vector(spec["offset"], "offset")
    if not tour:
        return
    string(spec.get("label"), "label", 54)
    if "part" in spec:
        check(identifier(spec["part"]) in ids, "镜头 part 应为已有部件的 id")
    number(spec.get("move"), "move", .5, 60)
    number(spec.get("hold"), "hold", 0, 120)
    number(spec.get("arc", 0), "arc", 0, 45)
    if "light" in spec:
        check(alternate, "有 light 的镜头需要先设置 alternate")
        number(spec["light"], "light", 0, 1)


def stage_spec(stage, ids, budget):
    fields(stage, "surface backdrop height palette light alternate scenery tour tourStart play")
    check(stage.get("backdrop", "gradient") in ("gradient", "clouds", "stars"),
          "backdrop 支持 gradient、clouds 或 stars")
    surface = stage.get("surface", "matte")
    check(surface in ("matte", "mirror", "water", "none"), "surface 支持 matte、mirror、water 或 none")
    if "height" in stage:
        check(surface != "none", "无地面时请省略 height")
        number(stage["height"], "height")
    if "play" in stage:
        check(type(stage["play"]) is bool, "play 须为布尔值")
    if "light" in stage:
        direction(stage["light"], "light")
        check(stage["light"][1] > 0, "主光 light 需从上方照来")
    for key in ("palette", "alternate"):
        if key not in stage:
            continue
        palette = stage[key]
        fields(palette, "sky horizon floor fill sun accent glow" + (" name" if key == "alternate" else ""))
        for name, value in palette.items():
            if name == "glow":
                number(value, "glow", 0, 2)
            elif name != "name":
                color(value)
        if key == "alternate":
            string(palette.get("name"), "alternate.name", 12)
            check(any(k != "name" and v != stage.get("palette", {}).get(k)
                      for k, v in palette.items()), "alternate 至少应改变一个光色设置")
    stage_pieces(stage.get("scenery", []), budget, "stage.scenery", minimum=0)
    if "tourStart" in stage:
        check("tour" in stage, "tourStart 需要先设置导览镜头")
        number(stage["tourStart"], "tourStart", 0, 3600)
    if "tour" in stage:
        for i, row in enumerate(items(stage["tour"], "tour", 1, 24)):
            try:
                shot(row, ids, "alternate" in stage)
            except ValueError as exc:
                raise ValueError(f"stage.tour[{i}].{exc}") from exc
    for name, limit in (("triangles", 480000), ("objects", 5000), ("joints", 150),
                        ("lamps", 400), ("vertices", 560000)):
        check(budget[name] <= limit, f"{name} 估算 {budget[name]} 超出 {limit}，请按可见尺寸简化细节")


def validate(work):
    fields(work, "id title grade task note unit theme view parts questions observations stage")
    detailed = "stage" in work
    counts = dict(triangles=0, objects=0, joints=0, lamps=0, vertices=0)
    heading(work)
    string(work.get("task"), "task", 180)
    string(work.get("note"), "note", 160)
    string(work.get("unit"), "unit", 15)
    check(work.get("theme", "studio") in ("studio", "sea"), "theme 支持 studio 或 sea")
    check(not (detailed and "theme" in work), "精细场景请用 stage.palette 和 surface 设置环境，省略 theme")
    view = work.get("view", {})
    fields(view, "yaw pitch")
    number(view.get("yaw", -22), "yaw", -360, 360)
    number(view.get("pitch", 14), "pitch", -90, 90)
    names = set()
    ids = set()
    budget = 0
    kinds = {"box": 3, "sphere": 1, "cylinder": 2, "cone": 2, "frustum": 3}
    for index, part in enumerate(items(work.get("parts"), "parts", 1 if detailed else 2, 24)):
        fields(part, "id name description center explode pieces" + (" focus motion" if detailed else ""))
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
        if detailed:
            if "focus" in part:
                shot(part["focus"])
            if "motion" in part:
                motion(part["motion"], counts)
            stage_pieces(part.get("pieces"), counts, f"parts[{index}].pieces")
            continue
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
    if detailed:
        stage_spec(work["stage"], ids, counts)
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
    detail = ""
    if "stage" in work:
        detail = f"精细场景，{len(work['stage'].get('tour', []))} 个导览镜头，"
    return (f"3D 原稿校验通过，{detail}{len(work['parts'])} 个部件，{mode}，"
            f"{len(work.get('questions', []))} 道点选题，{len(observations)} 项空间观察，"
            f"其中 {checked} 项已核对预期值。浏览器未实测。")


def page(title, data, detailed):
    assets = ASSETS / "stage" if detailed else ASSETS
    template = (assets / "index.html").read_text(encoding="utf-8")
    if detailed:
        shaders = {name: (assets / (name + ".glsl")).read_text(encoding="utf-8")
                   for name in ("model.vert", "model.frag", "surface.vert", "surface.frag")}
        chunks = ["(function(){'use strict';", "const shaders=" + json.dumps(shaders) + ";"]
        for name in ("three.min", "model", "occlusion", "camera", "render", "software", "icons", "viewer"):
            chunks.append((assets / (name + ".js")).read_text(encoding="utf-8"))
        script = "\n".join(chunks + ["})();"])
        check("</script" not in script.lower(), "脚本中含意外的结束标签")
    else:
        script = (assets / "runtime.js").read_text(encoding="utf-8")
    digest = base64.b64encode(sha256(script.encode()).digest()).decode("ascii")
    css = (assets / "style.css").read_text(encoding="utf-8")
    return template.format(title=escape(title), css=css, script=script, digest=digest, data=data)


def build(source, target):
    check(target.suffix.lower() == ".html", "输出文件名应以 .html 结尾")
    work = read_work(source)
    data = json.dumps(work, ensure_ascii=False, allow_nan=False,
                      sort_keys=True, separators=(",", ":")).replace("<", "\\u003c")
    output = page(work["title"], data, "stage" in work)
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
