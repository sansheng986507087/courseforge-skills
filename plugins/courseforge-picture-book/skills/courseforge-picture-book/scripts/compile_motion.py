"""Validate a local book's motion data and compile author cues into millisecond clips."""

import base64
import hashlib
import importlib.util
from functools import lru_cache
import json
import math
import re
import wave
from copy import deepcopy
from pathlib import Path

RESERVED = {"__proto__", "prototype", "constructor"}
LOCOMOTION = {"walkTo", "runTo", "hopTo", "flyTo", "moveTo", "carry", "fallBack"}
MANIPULATE = {"grab", "lift", "pull", "place", "release", "give", "throw", "drop", "hug", "push"}
GESTURES = {"look", "nod", "blink", "smile", "speak", "bendDown", "stand", "sit",
            "wave", "jump", "turn", "reach"}
ACTIONS = LOCOMOTION | MANIPULATE | GESTURES | {"glint", "keyframes", "trace", "change", "motionClip"}
ANCHORS = {"root", "hip", "chest", "neck", "head", "face", "eye", "mouth", "tail",
           "shoulder", "elbow", "hand", "knee", "ankle", "foot", "wing",
           "farHip", "farShoulder", "farElbow", "farHand", "farKnee", "farAnkle",
           "farFoot", "farWing", "frontHip", "frontKnee", "frontFoot",
           "farFrontHip", "farFrontKnee", "farFrontFoot"}
AUDIO = {".mp3": "audio/mpeg", ".wav": "audio/wav", ".ogg": "audio/ogg", ".m4a": "audio/mp4"}


@lru_cache(maxsize=None)
def module(name):
    """Only load shipped Python files. Never import a module named by a manuscript."""
    spec = importlib.util.spec_from_file_location("_cf_" + name, Path(__file__).with_name(name + ".py"))
    result = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(result)
    return result


def check(condition, message):
    if not condition:
        raise ValueError(message)


def ident(s, where):
    check(isinstance(s, str) and s.strip() == s and s and s not in RESERVED, f"{where} 无效")
    return s


def num(x, name, low=-1e7, high=1e7):
    check(type(x) in (int, float) and low <= x <= high and math.isfinite(x), f"{name} 应在 {low} 到 {high} 之间")
    return x


def pair(value, name, positive=False):
    check(isinstance(value, list) and len(value) == 2, f"{name} 应为两个数字组成的数组")
    for x in value:
        num(x, name, .001 if positive else -1e7)
    return value


def mapping(value, name):
    check(isinstance(value, dict), f"{name} 应为对象")
    check(not RESERVED.intersection(value), f"{name} 含保留字段")
    return value


def array(items, name):
    check(isinstance(items, list), f"{name} 应为数组")
    return items


def encode(data, kind):
    return f"data:{kind};base64," + base64.b64encode(data).decode("ascii")


def normalize_words(text, track, duration):
    check(track.get("text", text) == text, "正文已更改，请同步更新朗读及时间标记")
    result = []
    # JavaScript and Windows SpeechSynthesis use UTF-16 offsets, even for emoji.
    boundary = [0]
    for c in text:
        boundary.append(boundary[-1] + (2 if ord(c) > 65535 else 1))
    pos = 0
    for j, w in enumerate(array(track.get("words", []), "words")):
        mapping(w, "词时刻")
        token = w.get("text")
        check(isinstance(token, str) and token, f"缺少第 {j+1} 个词的原文")
        start = text.find(token, pos)
        if "start" in w:
            check(type(w["start"]) is int and w["start"] in boundary, f"「{token}」起始位置无效")
            start = boundary.index(w["start"])
        end = start + len(token)
        check(start >= pos and text[start:end] == token and w.get("end", boundary[end]) == boundary[end],
              f"「{token}」与正文位置不符")
        stamp = round(num(w.get("ms"), "词时刻", 0, duration - 1))
        check(not result or stamp >= result[-1]["ms"], f"「{token}」时刻逆序")
        record = dict(text=token, start=boundary[start], end=boundary[end], ms=stamp)
        if "stop" in w:
            record["stop"] = round(num(w["stop"], f"「{token}」结束时刻", stamp + 1, duration))
        if result and "stop" in result[-1]:
            check(result[-1]["stop"] <= stamp, f"「{token}」与前一个词的发音区间重叠")
        result.append(record)
        pos = end
    # Older timing files only have starts. Do not hold their last syllable
    # across a long pause. Keep UTF-16 text offsets unchanged.
    for i, word in enumerate(result):
        until = result[i+1]["ms"] if i+1 < len(result) else duration
        word.setdefault("stop", min(until, word["ms"] + max(390, len(word["text"]) * 180)))
    return result


def locate(track, cue):
    if type(cue) in (int, float):
        return round(num(cue, "cue"))
    if isinstance(cue, str):
        cue = {"word": cue}
    mapping(cue, "cue")
    token = cue.get("word")
    nth = cue.get("nth", 1)
    check(isinstance(token, str) and token and type(nth) is int and nth > 0, "请指定关键词和出现次数")
    pos = 0
    for _ in range(nth):
        start = track["text"].find(token, pos)
        check(start >= 0, f"正文中找不到第 {nth} 处「{token}」")
        pos = start + len(token)
    left = len(track["text"][:start].encode("utf-16-le")) // 2
    right = left + len(token.encode("utf-16-le")) // 2
    stamp = next((w["ms"] for w in track["words"] if w["start"] < right and w["end"] > left), None)
    check(stamp is not None, f"「{token}」缺少词时刻，可改用数字毫秒")
    return round(stamp + num(cue.get("offset_ms", 0), "offset_ms"))


def clips_for(actions, track):
    seen, result = set(), []
    for n, action in enumerate(array(actions, "actions")):
        a = dict(mapping(action, "动作"))
        name = ident(a.get("id", f"clip{n+1}"), "动作 ID")
        check(name not in seen, f"动作 ID 重复 {name}")
        seen.add(name)
        verb = ident(a.get("action"), name + " 的动作名")
        check(verb in ACTIONS or verb in module("performance").PHRASES, f"{name} 未知动作 {verb}")
        if "interpolation" in a:
            check(verb == "keyframes" and a["interpolation"] in ("smooth", "step"),
                  f"{name}.interpolation 仅用于 keyframes，可选 smooth 或 step")
        if "toJoint" in a:
            check(verb in ("give", "handOver"), f"{name}.toJoint 只用于交接动作")
            ident(a["toJoint"], name + ".toJoint")
        start = locate(track, a.get("cue"))
        check(("until" in a) != ("duration_ms" in a), f"{name} 需要 duration_ms 或 until，二选一")
        span = locate(track, a["until"]) - start if "until" in a else round(num(a["duration_ms"], name + " 时长", 1))
        check(0 <= start and 0 < span and start + span <= track["duration"],
              f"{name} 超出时间轴，开始 {start}，时长 {span}，全页 {track['duration']} 毫秒")
        for k in ("stop", "stance", "height", "distance", "spacing", "strength", "amount", "angle", "arc", "resistance"):
            if k in a:
                num(a[k], name + "." + k)
        for k in ("steps", "syllables", "cycles"):
            if k in a:
                check(type(a[k]) is int and 1 <= a[k] <= 500, f"{name} 的 {k} 应为正整数，至多 500")
        check(type(a.get("hands", 2)) is int and a.get("hands", 2) in (1, 2), f"{name} 只能用一只手或两只手")
        for k in ("to", "offset"):
            if k in a:
                pair(a[k], name + "." + k)
        for k in ("sounds", "phrase", "alignLoad", "pregrasp", "fitHeight", "useGrips"):
            check(k not in a, name + " 使用了内部动作字段 " + k)
        a.update(id=name, ms=start, span=span, order=n)
        result.append(a)
    return sorted(result, key=lambda a: (a["ms"], a["order"]))


class MotionBook:
    """One resource pool per book. Paths in motion data are relative to book.json."""

    def __init__(self, root, library, load_image):
        self.root = Path(root).resolve()
        self.load_image = load_image
        self.files = {}
        self.pool = {}
        self.pages = []
        self.spreads = {}
        self.library = self.object(library, "motionLibrary")
        for key in ("actors", "props"):
            mapping(self.library.get(key, {}), f"motionLibrary.{key}")

    def local(self, name):
        check(isinstance(name, str) and name.strip() and ":" not in name and not Path(name).is_absolute(),
              "动画素材需要作品目录内的相对路径")
        path = (self.root / name).resolve()
        check(path.is_relative_to(self.root) and path.is_file(), f"找不到作品内的文件 {name}")
        return path

    def object(self, data, name):
        if isinstance(data, str):
            path = self.local(data)
            check(path.suffix.lower() == ".json", f"{name} 只接受 JSON")
            data = json.loads(path.read_text(encoding="utf-8-sig"))
        return mapping(data, name)

    def asset(self, name, audio=False):
        p = self.local(name)
        if (p, audio) in self.files:
            return self.files[p, audio]
        if audio:
            ext = p.suffix.lower()
            check(ext in AUDIO, "音频只支持 WAV、MP3、OGG、M4A")
            data = p.read_bytes()
            check(len(data) > 32 and {
                ".wav": data[:4] == b"RIFF" and data[8:12] == b"WAVE",
                ".mp3": data[:3] == b"ID3" or (data[:1] == b"\xff" and data[1] & 224 == 224),
                ".ogg": data[:4] == b"OggS", ".m4a": data[4:8] == b"ftyp",
            }[ext], f"音频格式无效 {name}")
            value = encode(data, AUDIO[ext])
        else:
            value, _ = self.load_image(p.parent, p.name)
        key = hashlib.sha256(value.encode("ascii")).hexdigest()[:32]
        self.files[p, audio] = key
        self.pool.setdefault(key, value)
        return key

    def track(self, page, data):
        audio = self.asset(data["audio"], True) if data.get("audio") else None
        track = self.object(data.get("track", {}), "track")
        silent = False
        duration = data.get("duration_ms", track.get("duration", track.get("duration_ms")))
        if audio and Path(data["audio"]).suffix.lower() == ".wav":
            try:
                with wave.open(str(self.local(data["audio"])), "rb") as f:
                    exact = round(1000 * f.getnframes() / f.getframerate())
                    zero = b"\x80" if f.getsampwidth() == 1 else b"\0"
                    silent = not any(chunk.strip(zero) for chunk in iter(lambda: f.readframes(16384), b""))
                if duration is None:
                    duration = exact
                check(abs(exact-num(duration, "duration")) <= 80, "音频长度与时间轴不同步")
            except (wave.Error, EOFError) as exc:
                raise ValueError("请提供标准 PCM WAV 文件") from exc
        duration = round(num(duration, "duration_ms", 100, 3600000))
        text = page["text"]
        words = normalize_words(text, track, duration)
        result = {"duration": duration, "text": text, "words": words}
        if silent:
            # Keep authored cue positions for scheduling, but suppress speech.
            result["silent"] = True
        return result, audio

    def decorate(self, part, anchors, label):
        mapping(part, label)
        for key in ("at", "pivot", "size"):
            if key in part:
                pair(part[key], label + "." + key, key == "size")
        for key in ("angle", "z", "radius", "strokeWidth", "scale", "opacity"):
            if key in part:
                num(part[key], label + "." + key)
        for name in ("on", "end"):
            if name in part:
                check(ident(part[name], label + "." + name) in anchors, f"{label} 未知挂点 {part[name]}")
        if "image" in part:
            part["image"] = self.asset(part["image"])
        shape = part.get("shape", "image" if "image" in part else "ellipse")
        check(shape in {"rect", "ellipse", "path", "image", "limb"}, f"{label} 未知形状")
        if shape == "limb":
            check(not set(part).intersection({"image", "pivot", "at", "angle", "path", "size"}),
                  label + " limb 只按三个挂点绘制，不能叠加图片或另设位置")
            controls = [ident(part.get(name), label + "." + name) for name in ("on", "via", "end")]
            check(len(set(controls)) == 3 and all(node in anchors for node in controls),
                  label + " limb 需要三个不同的有效挂点")
            widths = array(part.get("widths"), label + ".widths")
            check(len(widths) == 3, label + " limb 需要三个位置的直径")
            for width in widths:
                num(width, label + ".widths", .001, 1e4)
            num(part.get("scale", 1), label + ".scale", .001, 100)
            num(part.get("opacity", 1), label + ".opacity", 0, 1)
            num(part.get("strokeWidth", 1), label + ".strokeWidth", .001, 1e4)
        for k in ("fill", "stroke"):
            if k in part:
                paint = part[k]
                if isinstance(paint, str):
                    continue
                mapping(paint, label + "." + k)
                mode = "radial" if "radial" in paint else "linear"
                points = array(paint.get(mode), label + ".gradient")
                check(len(points) == (3 if mode == "radial" else 4), label + " 渐变坐标数量错误")
                for x in points:
                    num(x, "渐变坐标")
                if mode == "radial":
                    check(points[-1] > 0, label + " 渐变半径需要大于零")
                stops = array(paint.get("stops"), label + ".stops")
                check(len(stops) > 1, label + " 缺少渐变颜色")
                for stop in stops:
                    check(isinstance(stop, list) and len(stop) == 2 and isinstance(stop[1], str), "无效的渐变停止点")
                    num(stop[0], "渐变位置", 0, 1)
        if shape == "path":
            path = part.get("path")
            check(isinstance(path, str) and re.fullmatch(r"[MmLlHhVvCcSsQqTtAaZz0-9eE+.,\s-]+", path),
                  f"{label} 需要 SVG 路径数据")
        if shape == "image":
            check("image" in part, f"{label} 缺少图片")
        if "end" in part and shape != "limb":
            check("size" in part, f"{label} 跨关节部件需要 size")

    @staticmethod
    def perform(spec, scene, track, pose_actions=()):
        clips = clips_for(spec.get("actions", []), track)
        speaker = spec.get("speaker")
        if speaker is not None:
            check(ident(speaker, "speaker") in {a["id"] for a in scene["actors"]}, "找不到说话角色")
            check(track["words"] or track.get("silent"), "说话角色需要逐词时间表")
            # Keep one timed mouth envelope per speaker instead of scheduling hundreds of gestures.
            key = "speech." + speaker
            check(not any(c["id"] == key for c in clips), "自动口型的动作 ID 冲突")
            clips.append(dict(id=key, actor=speaker, action="speak", ms=0, span=track["duration"],
                              order=len(clips), sounds=[] if track.get("silent") else
                              [[w["ms"], w["stop"]] for w in track["words"]]))
        if pose_actions:
            # Socket positions must already exist when a simultaneous grab or
            # release samples the initial transform. Keep authored clip IDs stable.
            generated = clips_for(pose_actions, track)
            ids = {a["id"] for a in clips}
            for a in generated:
                check(a["id"] not in ids, "原画动作 ID 冲突 " + a["id"])
                a["order"] -= len(generated)
            clips = generated + clips
        return module("performance").timeline(clips, scene)

    def entity(self, obj, kind, seen, drawings=None):
        mapping(obj, kind)
        key = ident(obj.get("id"), kind + ".id")
        check(key not in seen, f"对象 ID 重复 {key}")
        seen.add(key)
        model = {}
        if "model" in obj:
            ref = ident(obj["model"], key + ".model")
            library = self.library.get(kind, {})
            check(ref in library, f"{key} 找不到模型 {ref}")
            model = mapping(library[ref], ref)
        value = deepcopy({**model, **obj})
        if "poses" in value:
            check(kind == "actors", "poses 只能用于角色")
            check(drawings is not None, "完整原画角色需要 poseTrack")
            drawings[key] = module("drawings").define(value, ident, pair)
        for k in ("metrics", "palette", "motionStyle"):
            if k in obj or k in model:
                value[k] = {**mapping(model.get(k, {}), k), **mapping(obj.get(k, {}), k)}
        pair(value.get("at"), key + ".at")
        num(value.get("scale", 1), key + ".scale", .001, 100)
        num(value.get("angle", 0), key + ".angle")
        num(value.get("z", 0), key + ".z")
        check(value.get("facing", "right") in ("left", "right"), key + " 朝向错误")
        anchors = {"root"}
        for tone in value.get("palette", {}).values():
            check(isinstance(tone, str), key + " 调色板需使用颜色字符串")
        if kind == "actors":
            if "model3d" in value:
                value["model3d"] = module("mesh_asset").bind(self, value["model3d"], ACTIONS - {"motionClip"})
                if "timeline" in value["model3d"]:
                    check(value.get("rig", "free") == "free" and "poses" not in value,
                          key + " 整段蒙皮动作不能再叠加内置骨架或换姿")
                anchors.update(value["model3d"]["sockets"])
                value.setdefault("rig", "free")
            rig = value.setdefault("rig", "biped")
            check(rig in ("biped", "quadruped", "flyer", "free"), key + " 的骨架类型无效")
            if "motionStyle" in value:
                style = value["motionStyle"]
                ranges = {"stride": (.5, 1.25), "lift": (.4, 1.4), "swing": (0, 1), "bob": (0, 1.2),
                          "blink_ms": (1200, 12000), "breath": (0, 1.3)}
                check(rig != "free" and "model3d" not in value and set(style) <= set(ranges),
                      key + " motionStyle 仅支持内置二维骨架的动作参数")
                for field, amount in style.items():
                    if field == "blink_ms" and type(amount) in (int, float) and amount == 0:
                        continue
                    num(amount, key + ".motionStyle." + field, *ranges[field])
            if "reachAssist" in value:
                check(rig == "biped" and "model3d" not in value and type(value["reachAssist"]) is bool,
                      key + " reachAssist 仅用于二维双足角色，请填布尔值")
            if rig != "free":
                anchors.update(ANCHORS)
            for k, v in value.get("metrics", {}).items():
                num(v, key + "." + k, .01)
            array(value.get("hide", []), "hide")
        else:
            check("motionStyle" not in value and "reachAssist" not in value, key + " 道具不能设置角色动作参数")
            if "size" in value:
                pair(value["size"], key + ".size", True)
            if "pivot" in value:
                pair(value["pivot"], key + ".pivot")
            if "image" in value:
                value["image"] = self.asset(value["image"])
            check(value.get("image") or value.get("parts") or value.get("fill"), key + " 缺少道具外观")
            for point in array(value.get("grips", []), key + ".grips"):
                pair(point, key + ".grips")
            num(value.get("resistance", 1), key + ".resistance", .001)
            num(value.get("mass", 1), key + ".mass", .01, 100)
            num(value.get("opacity", 1), key + ".opacity", 0, 1)
            num(value.get("initialScale", 1), key + ".initialScale", .001, 100)
            if "tip" in value:
                pair(value["tip"], key + ".tip")
        for bone in array(value.get("joints", []), key + ".joints"):
            mapping(bone, key + ".joint")
            tag = ident(bone.get("id"), "joint.id")
            check(tag not in anchors, f"{key} 有重复的关节 {tag}")
            check(ident(bone.get("parent", "root"), tag + ".parent") in anchors, f"{tag} 的父关节须先定义")
            pair(bone.get("at", [0, 0]), tag + ".at")
            num(bone.get("angle", 0), tag + ".angle")
            if "follow" in bone:
                follow = mapping(bone["follow"], tag + ".follow")
                check(set(follow) <= {"lag_ms", "swing", "settle_ms", "wind"}, f"{tag}.follow 参数无效")
                num(follow.get("lag_ms", 90), tag + ".lag_ms", 0, 2000)
                num(follow.get("settle_ms", 420), tag + ".settle_ms", 20, 4000)
                num(follow.get("swing", 18), tag + ".swing", -150, 150)
                num(follow.get("wind", 0), tag + ".wind", -90, 90)
            anchors.add(tag)
        for i, part in enumerate(array(value.get("parts", []), key + ".parts")):
            self.decorate(part, anchors, f"{key} 部件 {i+1}")
        if (value.get("rig") == "free" or value.get("custom")) and not value.get("model3d"):
            check(value.get("parts"), key + " 自定义骨架至少需要一个部件")
        return value, anchors

    def scene(self, spec, wide=False, drawings=None):
        out = {"size": pair(spec.get("size", [1440, 1080]), "size", True),
               "paper": spec.get("paper", "#fff8e9"), "actors": [], "props": []}
        check(max(out["size"]) <= 16384 and .5 <= out["size"][0]/out["size"][1] <= (4 if wide else 2), "舞台尺寸无效")
        check(isinstance(out["paper"], str), "paper 应为颜色")
        if "background" in spec:
            out["background"] = self.asset(spec["background"])
        seen, sockets = set(), {}
        for group in ("actors", "props"):
            entries = list(array(spec.get(group, []), group))
            if group == "props":
                for layer in array(spec.get("layers", []), "layers"):
                    mapping(layer, "场景图层")
                    depth = layer.get("plane", "back")
                    check(depth in ("front", "back"), "plane 应为 front 或 back")
                    entries.append({"at": [0, 0], "size": list(out["size"]), "pivot": [0, 0],
                                    "z": 300 if depth == "front" else -300, **layer})
            for obj in entries:
                item, anchors = self.entity(obj, group, seen, drawings)
                sockets[item["id"]] = anchors
                out[group].append(item)
        if "narrowFocus" in spec:
            check(wide, "narrowFocus 仅用于联动跨页左页")
            focus = array(spec["narrowFocus"], "narrowFocus")
            check(focus and all(ident(key, "narrowFocus") in sockets for key in focus),
                  "narrowFocus 请指定本跨页已有的角色或道具")
            out["narrowFocus"] = focus
        if "narrowFrame" in spec:
            check(wide and "narrowFocus" in out, "narrowFrame 仅用于设有 narrowFocus 的联动跨页左页")
            frame = mapping(spec["narrowFrame"], "narrowFrame")
            unknown = set(frame) - {"scale", "anchorY", "panX"}
            check(not unknown, "narrowFrame 含未知字段 " + "、".join(sorted(unknown)))
            width, height = out["size"]
            out["narrowFrame"] = {
                "scale": num(frame.get("scale"), "narrowFrame.scale", .5, 1),
                "anchorY": num(frame.get("anchorY"), "narrowFrame.anchorY", 0, height),
                "panX": num(frame.get("panX", 0), "narrowFrame.panX", -width/4, width/4),
            }
        if "obstacles" in spec:
            out["obstacles"] = []
            for area in array(spec["obstacles"], "obstacles"):
                mapping(area, "obstacle")
                name = ident(area.get("id"), "obstacle.id")
                rect = array(area.get("rect"), name + ".rect")
                check(len(rect) == 4, name + ".rect 需要 x、y、宽、高")
                pair(rect[:2], name + ".rect")
                pair(rect[2:], name + ".rect", True)
                targets = array(area.get("targets", [a["id"] for a in out["actors"]]), name + ".targets")
                check(targets and all(isinstance(v, str) and v in sockets for v in targets), name + " 检查对象无效")
                points = array(area.get("joints", []), name + ".joints")
                for joint in points:
                    check(all(ident(joint, name + ".joint") in sockets[key] for key in targets), name + " 检查挂点无效")
                out["obstacles"].append(dict(id=name, rect=rect, targets=targets, joints=points))
        return out, sockets

    def animate(self, spec, scene, track, drawings, previous=None):
        if not drawings and "poseTrack" not in spec:
            return self.perform(spec, scene, track), {}
        generated, final = module("drawings").timeline(spec, drawings, track, locate, previous or {})
        return self.perform(spec, scene, track, generated), final

    def classic(self, data):
        # The original two one-page illustrations are optional legacy art.
        s = deepcopy(mapping(data.get("scene"), "scene"))
        actor, prop = mapping(s.get("actor"), "actor"), mapping(s.get("prop"), "prop")
        check(actor.get("skin") in ("rabbit", "fox") and prop.get("kind") in ("carrot", "umbrella")
              and s.get("backdrop") in ("pond", "garden"), "旧稿模型无效，请用 version 2 定义新模型")
        pair(prop.get("grip"), "grip")
        for v in (actor.get("x"), actor.get("ground"), prop.get("angle"), prop.get("soil")):
            num(v, "旧稿坐标")
        art = {k: self.asset(str(Path(data.get("base", ".")) / v))
               for k, v in mapping(s.get("assets"), "assets").items()}
        check("head" in art and (prop["kind"] != "carrot" or "item" in art), "缺少旧稿角色或道具图片")
        art["bg"] = self.asset(data.get("background"))
        s.update(size=[1448, 1086], art=art)
        s.pop("assets", None)
        return s

    def add(self, page, motion, ratio, index=None):
        spec = self.object(motion, "motion")
        version = spec.get("version", 2)
        check(type(version) is int and version in (1, 2), "仅支持第 1、2 版动作稿")
        check("poseTrack" not in spec or version == 2, "poseTrack 需要第 2 版动作稿")
        if "canvasArt" in spec:
            check(version == 2 and type(spec["canvasArt"]) is bool and "continues" not in spec,
                  "canvasArt 只能在第 2 版单页或跨页左页设为 true 或 false")
        check("poses" not in spec, "poses 请写在角色对象内，动作稿使用 poseTrack")
        check(spec.get("page", page["id"]) == page["id"], "动作稿的页 ID 与书稿不同")
        if "continues" in spec:
            return self.continuation(page, spec, index)
        spread = spec.get("spread", False)
        if "narrowFrame" in spec:
            check(version == 2 and spread is True and "narrowFocus" in spec,
                  "narrowFrame 仅用于设有 narrowFocus 的联动跨页左页")
        check(spread in (True, False), "spread 只能为 true 或 false")
        check(not spread or version == 2, "跨页场景需要第 2 版动作稿")
        if spread:
            check(index is None or index % 2 == 0,
                  "跨页场景要从左页开始：放在第 1、3、5… 页，下一页写 continues")
            if "size" not in spec:
                spec = {**spec, "size": [round(2160 * ratio), 1080]}
        track, audio = self.track(page, spec)
        anchors = held = None
        if version == 1:
            scene = self.classic(spec)
            actions = clips_for(scene.pop("actions", []), track)
            check_classic(actions, scene)
        else:
            drawings = {}
            scene, anchors = self.scene(spec, wide=spread, drawings=drawings)
            if spec.get("canvasArt"):
                scene["canvasArt"] = True
            actions, final = self.animate(spec, scene, track, drawings)
            bindings = {}
            held = validate(actions, scene, anchors, bindings=bindings, drawings=drawings)
            if "lines" in spec:
                scene["lines"] = spec["lines"]
        if "lines" in scene:
            lines = array(scene["lines"], "lines")
            check(all(isinstance(s, str) and s for s in lines) and "".join(lines) == re.sub(r"[\r\n]", "", track["text"]),
                  "分句须与正文相同，保留原字和标点")
        w, h = scene["size"]
        if version == 2 and not (scene["actors"] or scene["props"] or scene.get("background") or scene.get("canvasArt")):
            check(not spread, "跨页场景需要背景、角色或道具")
            scene["stillOnly"] = True
        elif spread:
            check(abs(w / h - 2 * ratio) < .05, "跨页舞台的宽度应为两页之和，宽高比为单页的 2 倍")
        else:
            check(abs(w / h - ratio) < .025, "舞台宽高比应与绘本一致")
        animated = version == 2 and any(a.get("model3d", {}).get("clip") is not None for a in scene["actors"])
        check(actions or audio or animated or scene.get("canvasArt"), "动画页需要动作或录音，静态页请省略 motion")
        base = deepcopy(scene) if spread else None
        if base:
            base.pop("lines", None)
        if version == 2:
            module("mesh_asset").sync_page(scene, page["id"], track["duration"])
        scene.update(id=page["id"], actions=actions)
        # The last frame of the left leaf and first frame of its continuation
        # share one world pose, including when the renderer must fall back to art.
        poster = spec.get("poster_ms", track["duration"] if spread else 0)
        record = dict(id=page["id"], version=version, scene=scene, track=track, audio=audio,
                      poster_ms=round(num(poster, "poster_ms", 0, track["duration"])))
        if spread:
            scene["view"] = [0, w / 2]
            self.spreads[page["id"]] = dict(base=base, anchors=anchors, held=held, bindings=bindings, actions=actions,
                                            drawings=drawings, final=final,
                                            duration=track["duration"], record=record, index=index)
        self.pages.append(record)

    def continuation(self, page, spec, index):
        """The right page of a spread keeps the left page's world and starts at its last pose."""
        lead_id = ident(spec["continues"], "continues")
        lead = self.spreads.get(lead_id)
        check(lead is not None, f"continues 指向的 {lead_id} 需要是前一页且声明 spread")
        check("partner" not in lead, f"{lead_id} 的跨页场景已有右页")
        check(index is None or lead["index"] is None or index == lead["index"] + 1,
              f"跨页右页需要紧跟在 {lead_id} 之后")
        extra = set(spec) & {"actors", "props", "background", "size", "paper", "spread", "layers",
                             "obstacles", "narrowFocus", "narrowFrame"}
        check(not extra, "跨页右页沿用左页的舞台，请删去 " + "、".join(sorted(extra)))
        check(spec.get("version", 2) == 2, "跨页场景需要第 2 版动作稿")
        track, audio = self.track(page, spec)
        scene = deepcopy(lead["base"])
        actions, _ = self.animate(spec, scene, track, lead["drawings"], lead["final"])
        lead["held"] = validate(actions, scene, lead["anchors"], lead["held"], lead["bindings"], lead["drawings"])
        if "lines" in spec:
            scene["lines"] = spec["lines"]
            lines = array(scene["lines"], "lines")
            check(all(isinstance(s, str) and s for s in lines) and "".join(lines) == re.sub(r"[\r\n]", "", track["text"]),
                  "分句须与正文相同，保留原字和标点")
        check(actions or audio or scene.get("canvasArt") or any(a.get("model3d", {}).get("clip") is not None for a in scene["actors"]),
              "跨页右页需要动作或录音")
        w = scene["size"][0]
        scene.update(id=page["id"], actions=actions, view=[w / 2, w / 2])
        shift = lead["duration"]
        scene["elapsed"] = shift
        module("mesh_asset").sync_page(scene, page["id"], track["duration"], lead_id, shift)
        history = [{**deepcopy(a), "id": "prev." + a["id"], "ms": a["ms"] - shift} for a in lead["actions"]]
        record = dict(id=page["id"], version=2, scene=scene, track=track, audio=audio, history=history,
                      spread=dict(partner=lead_id, side="right"),
                      poster_ms=round(num(spec.get("poster_ms", 0), "poster_ms", 0, track["duration"])))
        lead["partner"] = page["id"]
        lead["record"]["spread"] = dict(partner=page["id"], side="left")
        self.pages.append(record)

    def payload(self):
        for key, lead in self.spreads.items():
            check("partner" in lead, f"{key} 声明了跨页场景，下一页的动作稿需要写 \"continues\": \"{key}\"")
        return {"pages": self.pages, "pool": self.pool}


def check_classic(actions, scene):
    held = False
    for a in actions:
        verb, prop = a["action"], scene["prop"]
        check(verb in {"walkTo", "look", "bendDown", "grab", "pull", "fallBack", "hug", "smile",
                       "lift", "speak", "glint", "blink", "nod"}, "本动作请使用第二版稿件")
        check(a.get("target", prop["id"]) == prop["id"], "旧稿道具 ID 错误")
        if verb == "grab":
            held = True
        if verb in ("pull", "hug", "lift"):
            check(held, f"{verb} 前需先抓住道具")
            check((prop["kind"] == "umbrella") == (verb == "lift"), "旧稿道具类型错误")
        a["actor"] = scene["actor"]["id"]


def check_keys(a, anchors):
    who = a.get("actor") or a.get("target")
    tag = a["id"]
    joint = ident(a.get("joint", "root"), tag + ".joint")
    check(who in anchors and joint in anchors[who], f"{tag} 找不到对象或挂点 {joint}")
    frames = array(a.get("keys"), tag + ".keys")
    check(len(frames) >= 2, f"{tag} 至少需要两个关键帧")
    prev = -1
    for f in frames:
        mapping(f, tag + ".keys")
        t = num(f.get("t"), tag + ".t", 0, 1)
        check(t > prev, tag + " 关键帧须严格递增")
        prev = t
        check(set(f) <= {"t", "x", "y", "angle", "sx", "sy", "opacity"}, tag + " 关键帧含未知属性")
        for k, v in f.items():
            num(v, tag + "." + k, 0, 1) if k == "opacity" else num(v, tag + "." + k)
    check(frames[0]["t"] == 0 and frames[-1]["t"] == 1, tag + " 关键帧应从 0 到 1")

def validate(actions, scene, anchors, start=None, bindings=None, drawings=()):
    """Check holds and channel overlaps. Returns who holds what at the end of the page."""
    actors = {i["id"]: i for i in scene["actors"]}
    props = {i["id"] for i in scene["props"]}
    held = dict(start) if start is not None else {}
    # Remember each physical attachment across the spine, including a grab
    # performed late on the first page. A release must not silently rebind it.
    if bindings is None:
        bindings = {}
    performed = {key: a["model3d"] for key, a in actors.items() if "timeline" in a.get("model3d", {})}

    def contact(actor, joint, tag, hands):
        if actor not in performed:
            return
        model = performed[actor]
        check(isinstance(joint, str) and joint in model["sockets"], tag + " 需要实际蒙皮挂点 joint 或 toJoint")
        palms = model.get("hands")
        check(not palms or joint in palms, tag + " 请用 hands 声明的掌心挂点")
        check(hands == 1 or palms, tag + " 双手持物请同时声明两个掌心挂点 hands，单手用 hands: 1")

    for prop in ([] if start is not None else scene["props"]):
        if "heldBy" in prop:
            actor = ident(prop["heldBy"], "heldBy")
            check(actor in actors and actor not in held, "开场持物角色不存在或手已占用")
            check(type(prop.get("hands", 2)) is int and prop.get("hands", 2) in (1, 2), "初始持物需要一只或两只手")
            contact(actor, prop.get("joint"), prop["id"], prop.get("hands", 2))
            check(actor not in drawings or "joint" in prop, f"{actor} 开场持物请指定原画挂点 joint")
            if "joint" in prop:
                check(ident(prop["joint"], "joint") in anchors[actor], "开场持物的挂点不存在")
                pair(prop.get("offset", [0, 0]), "offset")
                bindings[actor] = prop["joint"]
            held[actor] = prop["id"]
        elif "joint" in prop:
            raise ValueError("道具提供 joint 时还需要 heldBy")
    busy = {}

    def reserve(channel, clip):
        start = clip["ms"]
        until, previous = busy.get(channel, (0, ""))
        check(start >= until, f"{clip['id']} 与 {previous} 同时操作同一对象，请调整时刻")
        busy[channel] = (start + clip["span"], clip["id"])

    for a in actions:
        tag, verb = a["id"], a["action"]
        if "actor" not in a and len(actors) == 1 and not (verb in ("glint", "keyframes", "moveTo", "change") and "target" in a):
            a["actor"] = next(iter(actors))
        actor, target = a.get("actor"), a.get("target")
        if actor is not None:
            check(ident(actor, tag + ".actor") in actors, f"{tag} 找不到角色 {actor}")
        if target is not None:
            check(ident(target, tag + ".target") in anchors, f"{tag} 找不到目标 {target}")
        if (actor in performed and verb not in {"grab", "place", "give", "release", "throw", "drop", "glint"}) or (
                verb == "keyframes" and target in performed):
            raise ValueError(f"{tag} 的 {verb} 与 timeline 重复驱动角色，请将位移、表情和肢体表演烘焙到同一片段")
        if verb == "motionClip":
            model = actors.get(actor, {}).get("model3d")
            check(model is not None, tag + " 需要带 model3d 的角色")
            a["clip"] = module("mesh_asset").clip_index(model, a.get("clip"))
            for field in ("loop", "hold"):
                check(type(a.get(field, False)) is bool, tag + "." + field + " 应是布尔值")
            reserve(("mesh", actor), a)
            continue
        if verb == "change":
            check(target in props and not actor, tag + " 需要指定场景对象或道具 target")
            check("opacity" in a or "scale" in a, tag + " 需要 opacity 或 scale")
            num(a.get("opacity", 1), tag + ".opacity", 0, 1)
            num(a.get("scale", 1), tag + ".scale", .001, 100)
            reserve(("change", target), a)
            continue
        if verb == "trace":
            check(actor in actors and target in props and held.get(actor) == target,
                  tag + " 运笔前需要拿起工具")
            check("joint" not in a, tag + " 运笔时请让手跟随工具")
            path = array(a.get("points"), tag + ".points")
            check(2 <= len(path) <= 4096, tag + " 运笔至少需要两个点")
            for p in path:
                pair(p, tag + ".points")
            check(any(p != path[0] for p in path), tag + " 笔迹不能只有一个位置")
            num(a.get("width", 6), tag + ".width", .01, 1000)
            num(a.get("z", -60), tag + ".z")
            check(isinstance(a.get("color", "#263d49"), str), tag + " 笔迹需要颜色")
            reserve(("prop", target), a)
            reserve(("hold", actor), a)
            continue
        if verb == "keyframes":
            check_keys(a, anchors)
            reserve(("key", actor or target, a.get("joint", "root")), a)
            continue
        if verb == "glint":
            check(target or actor, tag + " 请指定发光对象")
            continue
        if verb == "moveTo" and actor is None:
            check(target in props and "to" in a, tag + " 指定道具和终点")
            check(target not in held.values(), tag + " 道具正在手里，请用 lift、place 或 carry")
            reserve(("prop", target), a)
            continue
        check(actor in actors, tag + " 请指定 actor")
        if verb == "turn":
            check(a.get("facing") in ("left", "right"), tag + " 请指定 facing")
        if verb in LOCOMOTION:
            check(verb == "fallBack" or "to" in a or target, tag + " 缺少终点 to 或目标 target")
            check(verb != "carry" or (actor in held and target in (None, held[actor]) and "to" in a),
                  tag + " 搬运前应先抓住该道具，再指定终点 to")
            reserve(("travel", actor), a)
        if verb == "reach":
            check("to" in a or target, tag + " 缺少目标")
        if verb in MANIPULATE:
            if target is None and actor in held:
                a["target"] = target = held[actor]
            check(target in props, f"{tag} 需要道具目标")
            reserve(("prop", target), a)
            reserve(("hold", actor), a)
            if verb == "grab":
                check(actor not in held and target not in held.values(), f"{tag} 手或道具已被占用")
                contact(actor, a.get("joint"), tag, a.get("hands", 2))
                check(actor not in drawings or "joint" in a, f"{tag} 请指定原画挂点 joint")
                if "joint" in a:
                    check(ident(a["joint"], "joint") in anchors[actor], f"{tag} 未知持物挂点")
                    bindings[actor] = a["joint"]
                held[actor] = target
            elif verb == "push":
                check(actor not in held and target not in held.values(), f"{tag} 推动前先松手")
            else:
                check(held.get(actor) == target, f"{tag} 前 {actor} 需要先抓住 {target}")
            if verb in ("place", "push", "throw", "drop"):
                check("to" in a, f"{tag} 请指定道具落点 to")
            if verb == "place" and "joint" in a:
                check(ident(a["joint"], "joint") == bindings.get(actor), f"{tag} 放下时须沿用持物挂点")
            if verb == "give":
                recipient = ident(a.get("toActor"), tag + ".toActor")
                check(recipient in actors and recipient not in held, tag + " 接收角色不存在或手已占用")
                reserve(("hold", recipient), a)
                contact(recipient, a.get("toJoint"), tag, a.get("hands", 2))
                check(recipient not in drawings or "toJoint" in a,
                      f"{tag} 接收原画角色请指定接物挂点 toJoint")
                if "toJoint" in a:
                    joint = ident(a["toJoint"], tag + ".toJoint")
                    check(joint in anchors[recipient] and
                          (recipient not in drawings or not joint.startswith("pose.")),
                          tag + " 找不到接收挂点 toJoint")
                    bindings[recipient] = joint
                held[recipient] = target
            if verb in ("release", "place", "give", "throw", "drop"):
                held.pop(actor)
                bindings.pop(actor, None)
    return held
