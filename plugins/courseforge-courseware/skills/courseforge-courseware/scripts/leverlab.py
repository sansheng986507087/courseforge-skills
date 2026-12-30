"""Create a self-contained horizontal lever lesson with optional timed narration."""
from pathlib import Path
import base64
import hashlib
import html
import io
import json
import re
import wave

ASSETS = Path(__file__).resolve().parents[1] / "assets" / "leverlab"
TEXT = {"id": 60, "title": 28, "grade": 20, "lead": 70}
STEPS = (
    ("pivot", "认识支点", ["pivot", "left", "right"]),
    ("add", "增加砝码", ["left", "beam"]),
    ("slide", "移动挂点", ["right", "beam"]),
    ("compare", "比较两边", ["measureL", "measureR"]),
)


def line(value, limit, label):
    if (not isinstance(value, str) or not value.strip() or len(value) > limit
            or re.search(r"[\x00-\x1f\x7f\ud800-\udfff]", value)):
        raise ValueError(f"{label} 需要 1 至 {limit} 字的非空单行文本")


def balance(spec):
    n, d, k = (spec[key] for key in ("baseCount", "baseDistance", "addCount"))
    if any(type(v) is not int or v < 1 for v in (n, d, k)) or n + k > 5 or d > 5:
        raise ValueError("数量、距离和增量须为正整数，每侧最多 5 个、5 格")
    pos, rem = divmod((n + k) * d, n)
    if rem or pos > 5:
        raise ValueError("增加砝码后应能只移动对侧挂点在 1 至 5 整格内重新平衡")
    return n, d, n + k, pos


def validate(spec):
    required = set(TEXT) | {"model", "baseCount", "baseDistance", "addCount"}
    if not isinstance(spec, dict) or spec.get("model") != "leverlab":
        raise ValueError("杠杆课需要 model 为 leverlab 的对象")
    if required - spec.keys():
        raise ValueError("缺少字段 " + "、".join(sorted(required - spec.keys())))
    extra = spec.keys() - required - {"narration", "addSide"}
    if extra:
        raise ValueError("不支持的字段 " + "、".join(sorted(extra)))
    for field, limit in TEXT.items():
        line(spec[field], limit, field)
    if not re.fullmatch(r"[a-z][a-z0-9_-]*", spec["id"]):
        raise ValueError("id 须以小写字母开头，只含小写字母、数字、下划线和短横线")
    balance(spec)
    if spec.get("addSide", "left") not in ("left", "right"):
        raise ValueError("addSide 须为 left 或 right")
    if "narration" in spec:
        clips = spec["narration"]
        if not isinstance(clips, list) or len(clips) != len(STEPS):
            raise ValueError("narration 需要按顺序填写四段配音")
        for (key, _, _), clip in zip(STEPS, clips):
            if (not isinstance(clip, dict) or set(clip) - {"cue"} != {"step", "source", "text"}
                    or clip["step"] != key):
                raise ValueError(f"检查步骤 {key} 的 step、source、text")
            line(clip["text"], 150, key)
            line(clip["source"], 100, key)
            if "cue" in clip:
                line(clip["cue"], 20, key)
                if clip["text"].count(clip["cue"]) != 1:
                    raise ValueError(f"{key} 的 cue 要在本段讲解中恰好出现一次")
            if any(part in ("", ".", "..") for part in clip["source"].split("/")) or re.search(
                    r'[:\\*?"<>|]', clip["source"]):
                raise ValueError("配音需要原稿目录内的相对路径，不含扩展名")


def summary(spec):
    validate(spec)
    n, d, m, r = balance(spec)
    voice = "，录音和字轨在装订时核对" if "narration" in spec else "，使用无声时间轴"
    added, moved = ("右", "左") if spec.get("addSide") == "right" else ("左", "右")
    return (f"杠杆实验，初始每侧 {n} 个、{d} 格。{added}侧增加到 {m} 个，"
            f"{moved}侧移到第 {r} 格时，两侧水平力矩均为 {m*d} 牛·厘米{voice}")


def load_clip(folder, clip):
    if folder is None:
        raise ValueError("使用配音时请指定原稿所在目录")
    root = Path(folder).resolve()

    def locate(ext, limit):
        path = (root / (clip["source"] + ext)).resolve()
        if not path.is_relative_to(root) or not path.is_file() or path.stat().st_size > limit:
            raise ValueError(f"缺少或无效的本地配音附件 {clip['source']}{ext}")
        return path

    data = json.loads(locate(".json", 256000).read_text(encoding="utf-8-sig"))
    if not isinstance(data, dict) or data.get("text") != clip["text"]:
        raise ValueError("配音与原稿正文不符")
    try:
        with wave.open(str(locate(".wav", 12000000)), "rb") as wav:
            fmt = (wav.getnchannels(), wav.getsampwidth(), wav.getframerate())
            if (fmt[0] != 1 or fmt[1] != 2 or not 8000 <= fmt[2] <= 48000 or
                    not 2 <= wav.getnframes() / fmt[2] <= 60):
                raise ValueError("需要 2 至 60 秒，单声道、16 位、8 至 48 kHz PCM 的 WAV")
            frames = wav.readframes(wav.getnframes())
            if len(frames) != wav.getnframes() * 2:
                raise ValueError("配音长度不足")
    except (wave.Error, EOFError) as error:
        raise ValueError("无法读取 WAV") from error
    ms = round(len(frames) * 500 / fmt[2])
    if type(data.get("duration")) is not int or abs(data["duration"] - ms) > 60:
        raise ValueError("录音与字轨长度不符")
    words = data.get("words")
    if not isinstance(words, list) or not words:
        raise ValueError("缺少字轨 words")
    cursor, last, marks = 0, -1, []
    for word in words:
        if (not isinstance(word, dict) or not isinstance(word.get("text"), str) or not word["text"]
                or type(word.get("ms")) is not int or not last <= word["ms"] <= ms or word["ms"] < 0):
            raise ValueError("字轨时间需要按升序排列并落在配音内")
        index = clip["text"].find(word["text"], cursor)
        if index < 0 or re.search(r"[\w]", clip["text"][cursor:index]):
            raise ValueError("字轨与讲解内容不一致")
        cursor, last = index + len(word["text"]), word["ms"]
        marks.append([last, index])
    if re.search(r"[\w]", clip["text"][cursor:]):
        raise ValueError("字轨未覆盖完整讲解")
    return fmt, frames, marks


def plan(spec, folder=None):
    validate(spec)
    n, d, m, r = balance(spec)
    mirrored = spec.get("addSide") == "right"
    added, moved = ("右", "左") if mirrored else ("左", "右")
    states = [[n, d, n, d], [m, d, n, d], [m, d, n, r], [m, d, n, r]]
    if mirrored:
        states = [s[2:] + s[:2] for s in states]
    left, x, right, y = states[-1]
    texts = [
        f"支点两侧各 {n} 个砝码，挂点距支点均为 {d} 格。",
        f"{added}侧增加 {m-n} 个砝码，挂点不变。比较两侧的力矩。",
        f"{moved}侧从第 {d} 格移到第 {r} 格。观察横杆。",
        f"左侧 {left} × {x} = {left*x}，右侧 {right} × {y} = {right*y}。",
    ]
    doc = {"pivot": "支点", "left": "左砝码", "right": "右砝码",
           "beam": "杠杆", "measureL": "左侧力矩", "measureR": "右侧力矩"}
    score = {"doc": doc, "play": [], "total": 0}
    pcm, rate = bytearray(), None
    for i, (key, title, targets) in enumerate(STEPS):
        if mirrored:
            targets = [{"left": "right", "right": "left"}.get(name, name) for name in targets]
        start = score["total"]
        text, duration, marks = texts[i], [7400, 6700, 7000, 7400][i], []
        cue = None
        if "narration" in spec:
            clip = spec["narration"][i]
            fmt, frames, marks = load_clip(folder, clip)
            if rate is not None and rate != fmt[2]:
                raise ValueError("四段配音采样率须相同")
            rate = fmt[2]
            text = clip["text"]
            duration = round(len(frames) * 500 / rate)
            if "cue" in clip:
                index = text.index(clip["cue"])
                cue = next((ms for ms, offset in marks if offset == index), None)
                if cue is None or not 0 < cue < duration:
                    raise ValueError("cue 需从配音字词的起点开始，且在讲解的中间")
            # Browser string slicing uses UTF-16 offsets. Match the cue in Python first.
            marks = [[ms, len(text[:index].encode("utf-16-le")) // 2] for ms, index in marks]
            pcm.extend(frames)
            pcm.extend(bytes(round(rate * 0.26) * 2))
            score["total"] = round(len(pcm) * 500 / rate)
        else:
            score["total"] += duration + 260
        score["play"].append(dict(id=key, title=title, targets=targets, state=states[i],
                                  start=start, duration=duration, text=text, marks=marks, cue=cue))
    if pcm:
        out = io.BytesIO()
        with wave.open(out, "wb") as wav:
            wav.setparams((1, 2, rate, 0, "NONE", "not compressed"))
            wav.writeframes(pcm)
        score["audio"] = "data:audio/wav;base64," + base64.b64encode(out.getvalue()).decode("ascii")
    return score


def render(spec, work_dir=None):
    score = plan(spec, work_dir)

    def asset(name):
        return (ASSETS / name).read_text(encoding="utf-8")

    def digest(text):
        return base64.b64encode(hashlib.sha256(text.encode("utf-8")).digest()).decode("ascii")

    data = json.dumps({**score, "id": spec["id"], "grade": spec["grade"], "lead": spec["lead"]},
                      ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    code, style = asset("beam.js") + "\n" + asset("lesson.js"), asset("style.css")
    slots = {"TITLE": html.escape(spec["title"]), "CSS": style, "STYLEHASH": digest(style),
             "DATA": data.replace("<", "\\u003c").replace(">", "\\u003e").replace("&", "\\u0026"),
             "CODE": code, "DIGEST": digest(code)}
    return re.sub(r"\{\{([A-Z]+)\}\}", lambda m: slots[m[1]], asset("index.html"))
