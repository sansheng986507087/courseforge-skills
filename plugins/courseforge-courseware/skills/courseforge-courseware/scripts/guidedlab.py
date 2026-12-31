"""Package parameterized instruments and a timed, data-only science lesson."""
import base64
import hashlib
import html
import importlib.util
import io
import json
import math
import re
import wave
from functools import lru_cache
from pathlib import Path

ASSETS = Path(__file__).resolve().parents[1] / "assets" / "guidedlab"
RANGES = {
    "incline": [("angle", "斜面倾角", "°", 0, 45, .1)],
    "refraction": [("angle", "入射角", "°", 0, 85, .1)],
    "circuit": [("voltage", "电压", "V", 0, 24, .1), ("r1", "电阻 R₁", "Ω", 1, 100, .1),
                ("r2", "电阻 R₂", "Ω", 1, 100, .1)],
    "spring": [("mass", "质量", "g", 0, 1000, 1), ("stiffness", "劲度系数", "N/m", 10, 100, .1)],
}
SWITCHES = {"refraction": "reverse", "circuit": "parallel"}
CONFIG = {
    "incline": ("mass", "gravity", "staticMu", "kineticMu"),
    "refraction": ("lowIndex", "highIndex", "lowName", "highName"),
    "spring": ("gravity",), "circuit": (),
}


@lru_cache(maxsize=2)
def helper(name):
    path = Path(__file__).with_name(name + ".py")
    loader = importlib.util.spec_from_file_location("_cf_" + name, path)
    module = importlib.util.module_from_spec(loader)
    loader.loader.exec_module(module)
    return module


def fields(obj, required, optional=()):
    if not isinstance(obj, dict):
        raise ValueError("需要 JSON 对象")
    missing = set(required) - obj.keys()
    extra = obj.keys() - set(required) - set(optional)
    if missing or extra:
        raise ValueError("请补上 " + ", ".join(sorted(missing)) if missing
                         else "不支持字段 " + ", ".join(sorted(extra)))


def line(value, length, name, empty=False):
    if (not isinstance(value, str) or (not value.strip() and not (empty and value == ""))
            or len(value) > length or re.search(r"[\x00-\x1f\ud800-\udfff]", value)):
        raise ValueError(f"{name} 需要 {0 if empty else 1}–{length} 字的单行文本")
    return value


def identifier(value):
    if not re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9_-]*", line(value, 64, "id")):
        raise ValueError("id 使用字母数字开头，可加短横线或下划线")
    return value


def number(n, a, b, label):
    if type(n) not in (float, int) or not a <= n <= b:
        raise ValueError(f"{label} 需要 {a} 至 {b} 之间的数")
    return n


def series(items, low, high, name):
    if not isinstance(items, list) or not low <= len(items) <= high:
        raise ValueError(f"{name} 需要 {low}–{high} 项")
    return items


def variables(controls):
    keys = set()
    for c in series(controls, 1, 5, "controls"):
        fields(c, ("key", "label", "unit", "min", "max", "step", "value"))
        k = line(c["key"], 20, "key")
        if not re.fullmatch(r"[a-z][a-zA-Z0-9_]*", k) or k in keys:
            raise ValueError("控件 key 须以小写字母开头且不重复")
        keys.add(k)
        line(c["label"], 8, "label")
        line(c["unit"], 8, "unit", empty=True)
        lo = number(c["min"], -1e7, 1e7, k)
        hi = number(c["max"], lo, 1e7, k)
        step = number(c["step"], 1e-7, hi-lo, k)
        count = (hi-lo)/step
        if count > 1e7 or abs(count-round(count)) > 1e-6:
            raise ValueError(f"{k} 的步长须等分量程且不超过一千万格")
        number(c["value"], lo, hi, k)
    return controls


def instrument(exp):
    kind, cfg = exp["kind"], exp["config"]
    if kind == "formula":
        if "initial" in exp:
            raise ValueError("formula 请在 controls 中填写初值")
        controls = variables(exp.get("controls"))
        cfg = helper("guided_formula").compile_config(cfg, controls)
        return cfg, controls, {c["key"]: c["value"] for c in controls}, 1 + len(cfg["outputs"])
    if not isinstance(kind, str) or kind not in RANGES:
        raise ValueError("kind 可选 " + "、".join([*RANGES, "formula"]))
    if "controls" in exp:
        raise ValueError("专用仪器通过 initial 设置初值")
    fields(cfg, CONFIG[kind])
    if kind == "incline":
        number(cfg["mass"], .1, 20, "质量 kg")
        number(cfg["gravity"], 1, 20, "重力加速度")
        number(cfg["staticMu"], 0, 1, "静摩擦系数")
        number(cfg["kineticMu"], 0, cfg["staticMu"], "滑动摩擦系数")
    elif kind == "refraction":
        lo = number(cfg["lowIndex"], 1, 2.99, "低折射率")
        number(cfg["highIndex"], round(lo+.01, 12), 3, "高折射率")
        if line(cfg["lowName"], 4, "lowName").strip() == line(cfg["highName"], 4, "highName").strip():
            raise ValueError("两种介质需要不同名称")
    elif kind == "spring":
        number(cfg["gravity"], 9, 10, "重力加速度")
    p = exp.get("initial")
    keys = [c[0] for c in RANGES[kind]]
    if kind in SWITCHES:
        keys.append(SWITCHES[kind])
    fields(p, keys)
    controls = [dict(key=k, label=label, unit=unit, min=a, max=b, step=step,
                     value=number(p[k], a, b, k)) for k, label, unit, a, b, step in RANGES[kind]]
    if kind in SWITCHES:
        check_switch(p[SWITCHES[kind]])
    return cfg, controls, p.copy(), 4


def check_switch(value):
    if type(value) is not int or value not in (0, 1):
        raise ValueError("开关状态请填写整数 0 或 1")


def target(kind, cfg, controls, previous, change):
    fields(change, (), previous)
    result = {**previous, **change}
    if kind in SWITCHES:
        check_switch(result[SWITCHES[kind]])
    if result.get("angle") == "critical":
        if kind == "incline":
            result["angle"] = math.degrees(math.atan(cfg["staticMu"]))
        elif kind == "refraction" and result["reverse"]:
            result["angle"] = math.degrees(math.asin(cfg["lowIndex"]/cfg["highIndex"]))
        else:
            raise ValueError("临界角只用于斜面或光从高折射率射向低折射率时")
    for c in controls:
        number(result[c["key"]], c["min"], c["max"], c["label"])
    if kind == "formula":
        helper("guided_formula").measure(cfg, result)
    return result


def chapter(step, size, kind, cfg, controls, previous):
    fields(step, ("title", "text", "line"),
           ("source", "cue", "duration", "to", "at", "span", "reveal", "release", "question"))
    section = line(step["title"], 16, "步骤标题")
    words = line(step["text"], 180, "旁白")
    if type(step["line"]) is not int or not 1 <= step["line"] <= size:
        raise ValueError(f"line 需要 1–{size} 的板书行号")
    dest = target(kind, cfg, controls, previous, step.get("to", {}))
    timing = number(step.get("at", .06), 0, .95, "at")
    span = number(step.get("span", .55), 0, 1, "span")
    if "cue" in step:
        cue = line(step["cue"], 24, "cue")
        if "at" in step or words.count(cue) != 1:
            raise ValueError("cue 必须只出现一次，且不可与 at 同时使用")
        timing = words.index(cue)/len(words)
    if "source" in step:
        src = line(step["source"], 110, "source")
        if (any(x in ("", ".", "..") for x in src.split("/")) or re.search(r'[:\\*?"<>|]', src)
                or src.lower().endswith((".json", ".wav")) or "duration" in step):
            raise ValueError("配音使用原稿目录内无扩展名的相对路径，时长从 WAV 读取")
    duration = number(step.get("duration", min(60, max(3, len(words)*.24))), 2, 60, "duration")
    release = step.get("release", False)
    if type(release) is not bool or (release and (kind != "incline" or previous != dest)):
        raise ValueError("释放木块需单独一步，保持斜面倾角不变")
    reveal = number(step.get("reveal", 1), 0, 1, "reveal")
    question = line(step.get("question", ""), 44, "question", empty=True)
    return dict(title=section, text=words, line=step["line"]-1, question=question,
                before=previous, after=dest, at=timing, span=span, release=release,
                reveal=reveal, duration=duration)


def experiment(exp):
    fields(exp, ("id", "tab", "title", "lead", "kind", "config", "steps"),
           ("initial", "controls", "prompt", "challenge", "foot", "theme"))
    result = {"id": identifier(exp["id"]), "kind": exp["kind"]}
    for key, limit in (("tab", 8), ("title", 30), ("lead", 110), ("foot", 90),
                       ("prompt", 56), ("challenge", 56)):
        result[key] = line(exp.get(key, ""), limit, key, key in ("foot", "prompt", "challenge"))
    kind = exp["kind"]
    theme = exp.get("theme", "dark" if kind in ("refraction", "circuit", "formula") else "light")
    if theme not in ("dark", "light"):
        raise ValueError("theme 可选 light 或 dark")
    cfg, controls, initial, size = instrument(exp)
    result.update(config=cfg, controls=controls, initial=initial, theme=theme)
    position, visible, steps = initial, 0, []
    for i, step in enumerate(series(exp["steps"], 1, 16, "steps")):
        try:
            part = chapter(step, size, kind, cfg, controls, position)
        except ValueError as exc:
            raise ValueError(f"第 {i+1} 步，{exc}") from exc
        part["prior"] = visible
        position, visible = part["after"], part["reveal"]
        steps.append(part)
    if len({"source" in s for s in exp["steps"]}) > 1:
        raise ValueError("同一实验各步须全部带配音或都使用无声时间线")
    return dict(result, steps=steps)


def prepare(spec):
    fields(spec, ("id", "title", "model", "experiments"))
    if spec["model"] != "guidedlab":
        raise ValueError("model 应为 guidedlab")
    identifier(spec["id"])
    line(spec["title"], 24, "title")
    items = []
    for i, exp in enumerate(series(spec["experiments"], 1, 12, "experiments")):
        try:
            items.append(experiment(exp))
        except ValueError as exc:
            raise ValueError(f"实验 {i+1}，{exc}") from exc
    for field in ("id", "tab"):
        if len({e[field] for e in items}) != len(items):
            raise ValueError(f"各实验的 {field} 不能重复")
    return items


def validate(spec):
    prepare(spec)


def summary(spec):
    items = prepare(spec)
    return "科学讲解，" + "、".join(
        f"{e['tab']}（{e['kind']}，{len(e['steps'])} 步，{len(e['controls'])} 个可调量）" for e in items
    ) + "。有声段在装订时核对录音与字轨"


def soundtrack(lesson, raw, folder):
    rate, pcm, end = None, bytearray(), 0
    for part, src in zip(lesson["steps"], raw["steps"]):
        part["start"] = end
        text = part["text"]
        if "source" in src:
            fmt, frames, marks = helper("leverlab").load_clip(folder, src)
            if rate is not None and fmt[2] != rate:
                raise ValueError("同一实验的配音采样率须一致")
            rate = fmt[2]
            part["duration"] = len(frames)/(rate*2)
            if "cue" in src:
                index = text.index(src["cue"])
                ms = next((ms for ms, pos in marks if pos == index), None)
                if ms is None or ms >= part["duration"]*1000:
                    raise ValueError("cue 需从字轨中一个词的起点开始")
                part["at"] = ms / (1000*part["duration"])
            pcm.extend(frames)
            pcm.extend(bytes(2*round(.26*rate)))
            if len(pcm) > 48_000_000:
                raise ValueError("本实验配音较长，请分开装订")
            end = len(pcm)/(rate*2)
        else:
            marks = [(round(part["duration"]*1000*i/len(text)), i) for i in range(len(text))]
            end += part["duration"] + .26
        # JS splits the subtitle into Unicode code points, matching Python indexing.
        part["marks"] = marks
    lesson["total"] = end
    if pcm:
        audio = io.BytesIO()
        with wave.open(audio, "wb") as waveout:
            waveout.setparams((1, 2, rate, 0, "NONE", ""))
            waveout.writeframes(pcm)
        lesson["audio"] = "data:audio/wav;base64," + base64.b64encode(audio.getvalue()).decode("ascii")


def render(spec, work_dir=None):
    lessons = prepare(spec)
    audio_size = 0
    for item, raw in zip(lessons, spec["experiments"]):
        soundtrack(item, raw, work_dir)
        audio_size += len(item.get("audio", ""))
        if audio_size > 128_000_000:
            raise ValueError("整份课件配音超过 96 MB，请分册装订")

    def asset(name):
        return (ASSETS / name).read_text(encoding="utf-8")

    def digest(text):
        return base64.b64encode(hashlib.sha256(text.encode("utf-8")).digest()).decode("ascii")

    kinds = sorted({exp["kind"] for exp in lessons})
    factories = ",".join(f"{k}:make{k.capitalize()}" for k in kinds)
    code = "\n".join(['"use strict";', *(asset(k + ".js") for k in kinds),
                      "const models = {" + factories + "};", asset("player.js")])
    style = asset("style.css")
    payload = json.dumps(dict(title=spec["title"], experiments=lessons), ensure_ascii=False,
                         allow_nan=False, separators=(",", ":"))
    slots = dict(TITLE=html.escape(spec["title"]), CSS=style, STYLEHASH=digest(style),
                 DATA=payload.replace("<", "\\u003c").replace(">", "\\u003e").replace("&", "\\u0026"),
                 CODE=code, DIGEST=digest(code))
    return re.sub(r"\{\{([A-Z]+)\}\}", lambda m: slots[m[1]], asset("index.html"))
