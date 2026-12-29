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


def validate(work):
    fields(work, "id title grade duration steps scene camera question")
    heading(work)
    duration = number(work.get("duration"), "duration", .5, 3600)
    steps = validate_steps(work.get("steps"), duration)
    if "camera" in work:
        validate_camera(work["camera"], duration)
    scene = work.get("scene")
    check(isinstance(scene, dict), "请填写 scene")
    if scene.get("type") == "paper":
        fields(scene, "type paper startY curve")
        check(len(steps) == 5 and steps[-1]["at"] < duration,
              "折纸模式需按准备、折叠、裁剪、展开、观察共 5 步设置，并在最后留出观察时间")
        color(scene.get("paper"))
        y = number(scene.get("startY"), "startY", 1, 398)
        for line in items(scene.get("curve"), "curve", 1, 30):
            for i, v in enumerate(items(line, "曲线段", 6, 6)):
                number(v, "曲线坐标", 0 if i % 2 == 0 else 1, 199 if i % 2 == 0 else 399)
        check(line[4] == 0 and line[5] > y, "轮廓终点应回到折线 x=0，并低于起点")
        check(any(max(line[::2]) > 0 for line in scene["curve"]), "轮廓不能全部落在折线上")
    elif scene.get("type") == "timeline":
        fields(scene, "type background layers")
        color(scene.get("background"))
        for layer in items(scene.get("layers"), "layers", 1, 200):
            validate_layer(layer, duration)
    else:
        raise ValueError("scene.type 支持 paper 或 timeline")
    if "question" in work:
        q = work["question"]
        fields(q, "prompt choices correct explanation replay")
        string(q.get("prompt"), "prompt", 160)
        answers = items(q.get("choices"), "choices", 2, 6)
        for answer in answers:
            string(answer, "选项", 80)
        check(len({" ".join(answer.split()) for answer in answers}) == len(answers), "选项不能重复")
        check(type(q.get("correct")) is int and 0 <= q["correct"] < len(answers),
              "correct 应为从 0 开始的正确选项序号")
        string(q.get("explanation"), "explanation", 240)
        if "replay" in q:
            validate_replay(q["replay"], duration)


def validate_steps(steps, duration):
    previous = -1
    items(steps, "steps", 2, 30)
    for i, step in enumerate(steps):
        fields(step, "at label caption observeAt")
        at = number(step.get("at"), "at", 0, duration)
        check(at > previous and (i != 0 or at == 0), "第一步从 0 秒开始，后续时间必须严格递增")
        string(step.get("label"), "label", 24)
        string(step.get("caption"), "caption", 200)
        previous = at
    for i, step in enumerate(steps):
        if "observeAt" in step:
            time = number(step["observeAt"], f"steps[{i}].observeAt", step["at"], duration)
            check(i == len(steps) - 1 or time < steps[i + 1]["at"],
                  f"steps[{i}].observeAt 不能跳入下一步")
    return steps


def validate_replay(replay, duration):
    fields(replay, "from to hint")
    start = number(replay.get("from"), "replay.from", 0, duration)
    end = number(replay.get("to"), "replay.to", 0, duration)
    check(start < end, "replay.from 必须早于 replay.to")
    string(replay.get("hint"), "replay.hint", 120)


def validate_camera(keys, duration):
    previous = -1
    for i, key in enumerate(items(keys, "camera", 1, 120)):
        fields(key, "at x y zoom ease")
        at = number(key.get("at"), f"camera[{i}].at", 0, duration)
        check(at > previous and (i != 0 or at == 0), "camera 从 0 秒开始，后续时间必须严格递增")
        previous = at
        zoom = number(key.get("zoom"), f"camera[{i}].zoom", 1, 6)
        for axis, half in (("x", 400), ("y", 260)):
            pos = number(key.get(axis), f"camera[{i}].{axis}", 0, 2 * half)
            check(abs(pos - half) <= half - half / zoom + 1e-9,
                  f"camera[{i}].{axis} 让取景框越出画布，请调整中心或放大倍率")
        check(key.get("ease", "smooth") in ("linear", "smooth", "hold"),
              f"camera[{i}].ease 支持 linear、smooth 或 hold")


def validate_layer(layer, duration):
    shapes = {"rect": "width height radius", "circle": "radius",
              "ellipse": "rx ry", "path": "d", "text": "text size"}
    check(isinstance(layer, dict) and layer.get("shape") in tuple(shapes),
          "每一层需选 rect、circle、ellipse、path、text 之一")
    shape = layer["shape"]
    fields(layer, "shape fill stroke strokeWidth keys " + shapes[shape])
    if layer.get("fill") != "none":
        color(layer.get("fill"))
    if "stroke" in layer:
        color(layer["stroke"])
        number(layer.get("strokeWidth", 2), "strokeWidth", .1, 200)
    else:
        check("strokeWidth" not in layer and layer.get("fill") != "none", "无填充的图层请设置 stroke")
    for name in shapes[shape].split():
        if name == "d":
            path = string(layer.get("d"), "d", 10000)
            check(re.fullmatch(r"[Mm][0-9MmLlHhVvCcSsQqTtAaZz+.,\s-]+", path),
                  "请填写以 M 或 m 开头的 SVG 路径，坐标写十进制数")
        elif name == "text":
            string(layer.get("text"), "text", 100)
        elif shape == "rect" and name == "radius":
            number(layer.get(name, 0), name, 0)
        else:
            number(layer.get(name), name, .1)
    last = -1
    for key in items(layer.get("keys"), "keys", 1, 500):
        fields(key, "at x y angle sx sy opacity ease")
        at = number(key.get("at"), "at", 0, duration)
        check(at > last, "图层关键帧的 at 必须严格递增")
        last = at
        number(key.get("x"), "x")
        number(key.get("y"), "y")
        number(key.get("angle", 0), "angle", -36000, 36000)
        for name in ("sx", "sy"):
            number(key.get(name, 1), name, -100, 100)
        number(key.get("opacity", 1), "opacity", 0, 1)
        check(key.get("ease", "smooth") in ("linear", "smooth", "hold"),
              "ease 支持 linear、smooth 或 hold")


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
    points = sum("observeAt" in step for step in work["steps"])
    clip = work.get("question", {}).get("replay")
    replay = f"{clip['from']} 到 {clip['to']} 秒" if clip else "无"
    return (f"动画原稿校验通过，{work['duration']} 秒，{len(work['steps'])} 步，"
            f"{points} 个指定观察时刻，{len(work.get('camera', []))} 个镜头关键帧，"
            f"回看片段{replay}。浏览器未实测。")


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
