#!/usr/bin/env python3
"""Validate and bind a narrated or silent offline math lesson. Python 3.9+."""
import argparse
import base64
from fractions import Fraction
import io
import json
import math
import re
import wave
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MAX_WAV = 32 * 1024 * 1024


def require(ok, hint):
    if not ok:
        raise ValueError(hint)


def string(value, limit=100, label="文字"):
    require(isinstance(value, str) and value.strip() and len(value) <= limit,
            f"{label}需为 1 至 {limit} 字的非空字符串")
    value.encode("utf-8")
    return value.strip()


def integer(value, low, high, name):
    require(type(value) is int and low <= value <= high, f"{name} 需要 {low} 至 {high} 的整数")
    return value


def key(value):
    require(isinstance(value, str) and re.fullmatch(r"[A-Za-z][A-Za-z0-9_-]{0,39}", value),
            "标识需用字母开头，最多 40 个字母、数字、下划线或连字符")
    return value


def fields(obj, allowed):
    require(isinstance(obj, dict), "每个题目、课稿和步骤都应为对象")
    extra = obj.keys() - set(allowed.split())
    require(not extra, "未识别的字段 " + ", ".join(sorted(extra)))


def unique(pairs):
    result = {}
    for name, val in pairs:
        require(name not in result, f"重复字段 {name}")
        result[name] = val
    return result


def read(path):
    return json.loads(path.read_text(encoding="utf-8"), object_pairs_hook=unique)


def linear(entry):
    """Generate equivalent equations using exact fractions, including signed coefficients."""
    fields(entry, "id kind a b c tab title narration visual")
    a, b, c = [integer(entry.get(k), -999, 999, k) for k in "abc"]
    require(a != 0, "一元一次方程中 a 不能为 0")
    x = Fraction(c - b, a)
    require(a * x + b == c, "验算失败")

    def fmt(v):
        return str(v).replace("-", "−")

    def signed(v):
        return ("+ " if v >= 0 else "− ") + str(abs(v))

    def operand(v):
        return f"({fmt(v)})" if v < 0 or getattr(v, "denominator", 1) != 1 else fmt(v)

    coef = {1: "", -1: "−"}.get(a, fmt(a))
    doc = {"lhs": coef + "x", "eq": "=", "const": signed(b), "rhs": fmt(c),
           "cancelL": signed(-b), "cancelR": signed(-b), "rest": fmt(c-b),
           "unknown": "x", "answer": fmt(x), "divisor": "÷ " + operand(a),
           "trial": fmt(a) + " × " + operand(x)}
    play = []

    def add(title, note, tokens, target, effect="circle"):
        play.append(dict(title=title, note=note, ids=tokens.split(), target=target, effect=effect))

    const = " const" if b else ""
    add("看原式", f"先看含有 x 的一项。x 的系数是 {fmt(a)}。", f"lhs{const} eq rhs", "lhs")
    if b:
        op = ("减去" if b > 0 else "加上") + str(abs(b))
        add("两边同减" if b > 0 else "两边同加", f"为了抵消左边的常数，两边都{op}。",
            "lhs const cancelL eq rhs cancelR", "cancelR", "highlight")
        add("化简", f"左边常数相加为 0，右边得到 {fmt(c-b)}。", "lhs eq rest", "rest", "underline")
    if a != 1:
        add("两边同除", f"左右两边同时除以 {fmt(a)}，左边只剩 x。",
            "unknown eq rest divisor", "divisor", "highlight")
    add("求解", f"所以 x 等于 {fmt(x)}。", "unknown eq answer", "answer")
    add("验算", f"把 {fmt(x)} 代回原式，左边算得 {fmt(c)}，与右边相等。", f"trial{const} eq rhs", "rhs", "underline")
    narration = entry.get("narration")
    if narration is not None:
        require(isinstance(narration, list) and len(narration) == len(play), "narration 必须与推导步骤一一对应")
        for clip, voice in zip(play, narration):
            fields(voice, "audio track duration_ms")
            clip.update(voice)
    visual = entry.get("visual")
    require(visual in (None, "bars"), "未知方程示意图")
    if visual:
        require(1 <= a <= 8 and 0 <= b < c and c <= 48 and x.denominator == 1,
                "等长条需要正整数解、1 至 8 个未知量、非负常数和不超过 48 的正整数总量")
    options = [x-1, x, x+1]
    shift = (a+b+c) % 3
    options = options[shift:] + options[:shift]
    choices = [[f"x = {fmt(v)}", f"正确，代入后等式两边都等于 {fmt(c)}。" if v == x else
                f"代入时，左边得到 {fmt(a*v+b)}，和右边的 {fmt(c)} 不相等。"] for v in options]
    return dict(kind="linear", id=entry["id"], title=entry.get("title", "哪个数让等式成立？"),
                tab=entry.get("tab", "解方程"), lead="解方程  " + " ".join(doc[k] for k in play[0]["ids"]),
                doc=doc, play=play, question="算一算，x 等于多少？", choices=choices,
                correct=options.index(x), review=1)


def local(root, value, suffix):
    name = Path(string(value, 220, "文件名"))
    path = (root / name).resolve()
    require(not name.is_absolute() and path.is_relative_to(root.resolve())
            and path.suffix.lower() == suffix and path.is_file(), f"请使用作品目录内的 {suffix} 文件")
    return path


def timing(path, clip):
    data = read(path)
    require(isinstance(data, dict), "时间稿须为对象")
    text = string(data.get("text"), 400, "旁白正文")
    ms = integer(data.get("duration"), 100, 120000, "旁白毫秒数")
    require(abs(ms - 1000 * clip["dur"]) <= 70, "旁白时长与 WAV 不符")
    marks = data.get("words")
    require(isinstance(marks, list) and marks, "缺少逐字时间标记")
    clean, last, pos = [], -1, 0
    units = text.encode('utf-16-le')
    length = len(units)//2
    for w in marks:
        require(isinstance(w, dict), "时间标记需为对象")
        value = string(w.get("text"), 100, "标记文本")
        stamp = integer(w.get("ms"), 0, ms, "标记时间")
        token = value.encode("utf-16-le")
        start = integer(w.get("start", units.find(token, pos*2)//2), pos, length, "起点")
        end = integer(w.get("end", start + len(token)//2), start+1, length, "终点")
        require(last <= stamp and units[start*2:end*2] == token, "字词时间或正文位置不一致")
        clean.append({"ms": stamp, "start": start})
        last, pos = stamp, end
    clip.update(caption=text, marks=clean)


def soundtrack(root, steps, check):
    fmt, size, frames = None, 0, []
    for s in steps:
        name = s.pop("audio", None)
        track = s.pop("track", None)
        ms = s.pop("duration_ms", None)
        if ms is not None:
            integer(ms, 500, 120000, "步骤毫秒数")
        require(track is None or name is not None, "使用 track 需提供同一段 audio")
        raw = None
        if name is not None:
            path = local(root, name, ".wav")
            require(path.stat().st_size <= MAX_WAV, "录音过长，请分成较短的课")
            with wave.open(str(path), "rb") as part:
                current = part.getparams()[:3]
                require(fmt is None or fmt == current, "同一题的音频采样格式必须相同")
                fmt = current
                require(fmt[0] in (1, 2) and fmt[1] == 2 and 8000 <= fmt[2] <= 48000, "请使用 16 位 PCM WAV")
                n = part.getnframes()
                s["dur"] = n / fmt[2]
                require(.1 <= s["dur"] <= 120, "单段录音须在 0.1 至 120 秒内")
                raw = part.readframes(n)
                require(len(raw) == n * fmt[0] * fmt[1], "录音不完整")
                require(ms is None or abs(s["dur"]*1000-ms) <= 70, "duration_ms 与 WAV 不符")
            size += len(raw)
            require(size <= MAX_WAV, "每题录音请控制在 32 MiB 内")
            if track is not None:
                timing(local(root, track, ".json"), s)
        else:
            s["dur"] = (ms if ms is not None else max(4000, 220*len(s["note"]))) / 1000
        frames.append(raw)
    channels, width, hz = fmt or (1, 2, 1000)
    offset = 0
    buf = io.BytesIO()
    with wave.open(buf, "wb") as out:
        out.setparams((channels, width, hz, 0, "NONE", "not compressed"))
        for s, raw in zip(steps, frames):
            n = round(s["dur"]*hz)
            silence = round(.32*hz)
            s["start"] = offset / hz
            offset += n + silence
            if fmt:
                require(offset * channels * width <= MAX_WAV, "每题音频含留白请控制在 32 MiB 内")
                if not check:
                    out.writeframes(raw or bytes(channels * width * n))
                    out.writeframes(bytes(channels * width * silence))
    audio = "data:audio/wav;base64," + base64.b64encode(buf.getvalue()).decode("ascii") if fmt and not check else ""
    return offset / hz, audio


def lesson(entry, root, check):
    require(isinstance(entry, dict), "例题需为对象")
    key(entry.get("id"))
    kind = entry.get("kind")
    require(kind in ("linear", "steps", "bisector"), "未知板书类型")
    item = dict(id=entry["id"], kind=kind)
    if kind == "linear":
        params = entry
        entry = linear(entry)
        if params.get("visual") == "bars":
            item["bars"] = [params[k] for k in "abc"]
    fields(entry, "id kind title tab lead doc play question choices correct review" +
           (" distance angle unit" if kind == "bisector" else ""))
    for label, length in [("tab", 6), ("title", 60), ("lead", 160), ("question", 120)]:
        item[label] = string(entry.get(label), length, label)
    doc = entry.get("doc")
    require(isinstance(doc, dict) and doc, "doc 应列出板书对象")
    doc = {key(k): string(v, 36, "板书片段") for k, v in doc.items()}
    steps = entry.get("play")
    require(isinstance(steps, list) and 1 <= len(steps) <= 12, "play 应有 1 至 12 步")
    if kind == "bisector":
        require(set(doc) == set("ABMP") and len(set(doc.values())) == 4
                and all(re.fullmatch(r"[A-Za-z][0-9]?", value) for value in doc.values()),
                "几何图的 doc 须为 A、B、M、P 分别提供互异的点名")
        item["distance"] = integer(entry.get("distance"), 1, 9999, "线段长度")
        item["angle"] = integer(entry.get("angle", 0), -25, 25, "底边倾角")
        item["unit"] = string(entry.get("unit", "单位"), 4, "长度单位")
        angle = math.radians(item["angle"])
    clips = []
    for s in steps:
        fields(s, "title note ids audio track duration_ms" +
               (" point" if kind == "bisector" else " effect target"))
        clip = dict(s)
        clip["title"] = string(s.get("title"), 7, "小节名")
        clip["note"] = clip["caption"] = string(s.get("note"), 140, "步骤讲解")
        clip["marks"] = []
        ids = s.get("ids")
        valid = {"base", "midpoint", "normal", "radii"} if kind == "bisector" else doc
        require(isinstance(ids, list) and ids and all(key(k) in valid for k in ids), "步骤引用了未定义对象")
        require(len(set(ids)) == len(ids), "同一步骤的片段标识不能重复")
        if kind == "bisector":
            point = s.get("point")
            require(isinstance(point, list) and len(point) == 2, "每步应提供 point 的两个分量")
            u, v = [integer(n, -135, 135, "动点位置") for n in point]
            require(abs(u * math.sin(angle) + v * math.cos(angle)) <= 75,
                    "动点超出画板垂直范围，请调整位置或倾角")
            if len(clips) == len(steps) - 1:
                require(set(ids) == valid, "末步拖动验证需显示所有几何对象")
        else:
            require(len(ids) <= 12 and sum(len(doc[k]) for k in ids) <= 42, "一行太长，请拆分为两步")
            require(s.get("target", ids[0]) in ids, "强调目标应在当前行")
            require(s.get("effect", "none") in ("none", "circle", "underline", "highlight", "strike"), "未知笔迹")
            clip["target"] = s.get("target", ids[0])
        clips.append(clip)
    choices = entry.get("choices")
    require(isinstance(choices, list) and 2 <= len(choices) <= 5, "请选择 2 至 5 个选项")
    require(all(isinstance(c, list) and len(c) == 2 for c in choices), "选项需包含答案、解释")
    answers = [[string(c[0], 70), string(c[1], 160)] for c in choices]
    require(len({c[0] for c in answers}) == len(answers), "选项重复")
    item.update(doc=doc, play=clips, choices=answers, correct=integer(entry.get("correct"), 0, len(answers)-1, "正确选项"),
                review=integer(entry.get("review", 0), 0, len(clips)-1, "回看步骤"))
    item["total"], item["audio"] = soundtrack(root, clips, check)
    return item


def compile_work(path, check=False):
    raw = read(path)
    fields(raw, "id title lessons")
    entries = raw.get("lessons")
    require(isinstance(entries, list) and 1 <= len(entries) <= 8, "每份课可含 1 至 8 道题")
    models = [lesson(e, path.parent, check) for e in entries]
    for k in ["id", "tab"]:
        require(len({item[k] for item in models}) == len(models), f"题目 {k} 重复")
    return dict(id=key(raw.get("id")), title=string(raw.get("title"), 14, "课程名"), lessons=models)


def render(work):
    def asset(name):
        return (ROOT / "assets" / name).read_text(encoding="utf-8")
    page = asset("index.html").replace("/*styles*/", asset("board.css"))
    kinds = {item["kind"] for item in work["lessons"]}
    for component, needed in (("steps", bool(kinds & {"steps", "linear"})),
                              ("bars", any("bars" in item for item in work["lessons"])),
                              ("bisector", "bisector" in kinds), ("board", True)):
        page = page.replace("/*" + component + "*/", asset(component + ".js") if needed else "")
    data = json.dumps(work, ensure_ascii=False, separators=(",", ":")).replace("<", r"\u003c")
    return page.replace("/*data*/", data)


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("source", type=Path)
    cli.add_argument("output", type=Path, nargs="?")
    cli.add_argument("--check", action="store_true")
    args = cli.parse_args()
    if args.check == bool(args.output):
        cli.error("--check 仅接收课稿，装订时请给出课稿和新的 HTML 文件名")
    try:
        work = compile_work(args.source, args.check)
        if args.check:
            print("课稿校验通过，浏览器表现未实测")
            return
        require(args.output.suffix.lower() == ".html", "输出需为 .html 文件")
        document = render(work)
        with args.output.open("x", encoding="utf-8") as f:
            f.write(document)
        print(f"已装订 {len(work['lessons'])} 道题到 {args.output}")
    except (ValueError, OSError, RuntimeError, EOFError, wave.Error) as err:
        cli.error(str(err) or "请检查课稿和旁白文件")


if __name__ == "__main__":
    main()
