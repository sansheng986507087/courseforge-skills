"""把早期书稿或已编排的书稿转成逐页分镜，列出需要作者判断的衔接问题。"""

import argparse
import html
import json
import re
import sys
from pathlib import Path

# Hints only. Never invent timing, contact points, artwork or actor identities.
SUGGESTIONS = (
    (r"捡起|拿起|拾起|抱起|提起|抬起", "pickUp", "视线先到，接触抓点，再抬起重心"),
    (r"放回|放下|放进|摆好|安放", "putDown", "落点承重后再松手"),
    (r"递给|交给|传给", "handOver", "双方先对视，接住后才换手"),
    (r"搬到|搬走|搬运", "moveItem", "交代起点、负重步态与落点"),
    (r"跑向|跑到|飞奔|追上|跑了", "runTo", "摆臂、蹬地，停步后附属物回落"),
    (r"走到|走向|走过|迈步|走近", "walkTo", "交替支撑，脚跟落在地面"),
    (r"凑近|端详|观察|打量|仔细看", "inspect", "视线和身体朝向发现的物体"),
    (r"写下|画出|划出|画了|挥笔", "trace", "沿笔尖轨迹留下痕迹"),
    (r"开花|长出|变亮|消失|融化|升起", "change", "单独制作变化前后的物件或图层"),
    (r"跳过|跳上|跳到", "hopTo", "预蹲、腾空、落地缓冲"),
    (r"飞到|飞过|飞向", "flyTo", "路径、振翅与落点相互呼应"),
)


def suggestions(text):
    hints = [(match.start(), verb, match.group(), why)
             for pattern, verb, why in SUGGESTIONS for match in re.finditer(pattern, text)]
    return [f"「{word}」可用 {verb}，{why}" for _, verb, word, why in sorted(hints)]


def safe(value):
    return html.escape(str(value), quote=False).replace("|", "｜").replace("\n", " ").replace("\r", "")


def record(root, value):
    if isinstance(value, str):
        p = (root / value).resolve()
        if ":" in value or Path(value).is_absolute() or not p.is_relative_to(root) or p.suffix.lower() != ".json":
            raise ValueError("分镜引用需要书稿目录内的 JSON 文件")
        value = json.loads(p.read_text(encoding="utf-8-sig"))
    if not isinstance(value, dict):
        raise ValueError("素材库与动作稿应为对象或 JSON 文件路径")
    return value


def cue_label(a):
    cue = a.get("cue", "待定")
    if isinstance(cue, dict):
        cue = json.dumps(cue, ensure_ascii=False)
    elif type(cue) in (float, int):
        cue = f"{cue} ms"
    return f"{cue} · {a.get('actor', '')} {a['action']} {a.get('target', '')}".strip()


def story_moments(shot, uid):
    """Parse optional observation points. The live reader checks time and visibility."""
    label = f"{uid} 的 shot.moments"
    if not isinstance(shot, dict):
        raise ValueError(f"{uid} 的 shot 应为对象")
    rows = shot.get("moments", [])
    if not isinstance(rows, list) or len(rows) > 12:
        raise ValueError(f"{label} 应为数组，最多 12 项")
    result = []
    for i, row in enumerate(rows):
        where = f"{label}[{i}]"
        if not isinstance(row, dict):
            raise ValueError(f"{where} 应为对象")
        unknown = set(row) - {"ms", "subject", "joint", "note", "radius"}
        if unknown:
            raise ValueError(f"{where} 含未知字段 " + "、".join(sorted(map(str, unknown))))
        ms, subject = row.get("ms"), row.get("subject")
        joint, note, radius = row.get("joint", "root"), row.get("note", ""), row.get("radius", 0)
        if type(ms) is not int or ms < 0:
            raise ValueError(f"{where}.ms 应为非负整数")
        for key, value in (("subject", subject), ("joint", joint)):
            if (not isinstance(value, str) or not value or value.strip() != value
                    or value in {"__proto__", "prototype", "constructor"}):
                raise ValueError(f"{where}.{key} 需要有效的名称，首尾不能有空白")
        if not isinstance(note, str):
            raise ValueError(f"{where}.note 应为文字")
        if type(radius) not in (int, float) or not 0 <= radius <= sys.float_info.max:
            raise ValueError(f"{where}.radius 应为非负有限数")
        result.append(dict(ms=ms, subject=subject, joint=joint, note=note.strip(), radius=radius))
    return sorted(result, key=lambda row: row["ms"])


def child_questions(last):
    return {
        "goal": "这一页要让孩子发现什么？",
        "framing": "用什么景别，怎样让手机单页也看清这件事？",
        "focus": "孩子第一眼该看哪里，哪个细节能给出答案？",
        "before": "开场时，角色或物件在哪里、是什么状态？",
        "after": "这一页结束时，孩子能指出什么变化？",
        "reaction": "角色看向哪里、怎样回应？没有人物时，物体怎样受力或变化？",
        "bridge": "结尾回应了开头的哪个问题或感受？" if last else "留下什么线索，让孩子想翻到下一页？",
    }


def description(value):
    return value.strip() if isinstance(value, str) else ""


ACTING_FIELDS = ("silhouette", "habit", "limit")


def cast_entries(value, label, *, profiles=False):
    """Validate author-only notes. An absent map never requires a completed cast."""
    if not isinstance(value, dict):
        raise ValueError(f"{label} 应为按角色或模型名填写的对象")
    result = {}
    for name, entry in value.items():
        if not description(name) or name != name.strip():
            raise ValueError(f"{label} 需要有效的角色或模型名，首尾不能有空白")
        where = f"{label}.{name}"
        if not profiles:
            if not description(entry):
                raise ValueError(f"{where} 应为非空文字，说明本页看得见的表演")
            result[name] = entry.strip()
            continue
        if not isinstance(entry, dict):
            raise ValueError(f"{where} 应为包含 silhouette、habit 和 limit 的对象")
        unknown = set(entry).difference(ACTING_FIELDS)
        if unknown:
            raise ValueError(f"{where} 含未知字段 " + "、".join(sorted(unknown)))
        for key in ACTING_FIELDS:
            if not description(entry.get(key)):
                raise ValueError(f"{where}.{key} 应为非空文字")
        result[name] = {key: entry[key].strip() for key in ACTING_FIELDS}
    return result


def page_cast(actors, profiles, performance):
    """Resolve profile and direction independently. Keep uncast roles in paper drafts."""
    models = {name: actor.get("model") for name, actor in actors.items()}
    aliases = set(models.values())
    models.update((name, None) for name in performance if name not in actors and name not in aliases)
    cast = {}
    for name, model in models.items():
        design = name if name in profiles else model if model in profiles else None
        source = name if name in performance else model if model in performance else None
        if design or source:
            cast[name] = dict(design=design, source=source, performance=performance.get(source, ""))
    return cast


def review_cast(frames, profiles):
    """Review exact reuse only. A shared model is one authored note, however many instances use it."""
    if profiles:
        frames[0]["actingNotes"] = profiles
    designs = {}
    for name, profile in profiles.items():
        signature = tuple(profile[k] for k in ACTING_FIELDS)
        first = designs.setdefault(signature, name)
        if first != name:
            frames[0]["warnings"].append(
                f"actingNotes 中 {first} 和 {name} 的体态、习惯和限制逐字相同。遮住名字，能从动作认出各自吗？")
    seen, reported, repeated = {}, set(), {}
    for frame in frames:
        here, roles = {}, {}
        for name, row in frame.get("cast", {}).items():
            phrase = row["performance"]
            if not phrase:
                continue
            here[name] = phrase
            # One direction written under a model can apply to several roles.
            # An instance can also switch between its own ID and the model key.
            roles.setdefault(row["source"], []).append(name)
        for source, names in roles.items():
            phrase = here[names[0]]
            here.setdefault(source, phrase)
            aliases = {source, *names}
            first, prior, page = seen.get(phrase, (names[0], aliases, frame["number"]))
            if aliases.isdisjoint(prior) and phrase not in reported:
                frame["warnings"].append(
                    f"{names[0]} 的 shot.performance 和第 {page} 页 {first} 的演法逐字相同。"
                    "若是有意呼应，孩子从哪个动作细节能认出各自？")
                reported.add(phrase)
            seen[phrase] = (names[0], aliases, frame["number"])
        if frame["number"] == 1:
            repeated = here
        else:
            repeated = {name: text for name, text in repeated.items() if here.get(name) == text}
    # A spread or an opening/closing echo alone is too little evidence.
    if len(frames) >= 3:
        for name, phrase in repeated.items():
            if phrase not in reported:
                frames[-1]["warnings"].append(
                    f"{name} 的 shot.performance 全书每页逐字相同。若是有意呼应，这次的力度、节奏或结果有什么不同？")
                reported.add(phrase)


def actor_for(action, actors):
    if "actor" in action:
        return action["actor"]
    if "target" in action and action["action"] in ("change", "glint", "moveTo", "keyframes"):
        return None
    return next(iter(actors)) if len(actors) == 1 else None


def drawing_actors(actors, stage, spec):
    """The compiler assigns tracked drawings a free rig. Right pages inherit the last pose."""
    tracks = [source.get("poseTrack") for source in (stage, spec)]
    return {name for name, actor in actors.items() if actor.get("poses") and any(
        isinstance(track, dict) and isinstance(track.get(name), list) and track[name] for track in tracks)}


def drawing_labels(spec, drawings):
    for name in sorted(drawings):
        track = spec.get("poseTrack", {}).get(name, [])
        if not track and spec.get("continues"):
            yield f"{name} 延续上页末尾的姿势"
        for item in track:
            if isinstance(item, dict):
                yield cue_label(dict(cue=item.get("cue", "待定"), actor=name,
                                     action="原画姿势", target=item.get("pose", "待定")))


def still_shot(shot):
    intent = " ".join(description(shot.get(k)) for k in ("framing", "goal", "reaction", "before", "after"))
    return bool(re.search(r"静物|静止|定点|定格|原地|站定|不动|保持站位|固定站位|留在同一侧|特写", intent))


def spread_sides(stage, actors, actions, shots, ratio):
    """Only flag repeated staging where a performer and both halves are known."""
    size = stage.get("size")
    if size is None and type(ratio) in (int, float) and .5 <= ratio <= 2:
        size = [round(2160 * ratio), 1080]
    if not isinstance(size, list) or len(size) != 2 or type(size[0]) not in (int, float) or size[0] <= 0:
        return {}
    if any(still_shot(shot) for shot in shots):
        return {}
    result = {}
    for name, model in actors.items():
        at = model.get("at")
        if not isinstance(at, list) or len(at) != 2 or type(at[0]) not in (int, float):
            continue
        own = [a for a in actions if actor_for(a, actors) == name]
        # A still life, a blink, a background layer or a stationary observer
        # on its own is not evidence of repetitive blocking.
        if not any(a["action"] in ("walkTo", "runTo", "moveTo", "hopTo", "flyTo", "carry", "reach",
                                   "pickUp", "grab", "give", "handOver", "lift", "throw")
                   for a in own):
            continue
        positions = [at[0]]
        for a in own:
            verb = a["action"]
            if verb in ("motionClip", "fallBack", "moveItem") or (
                verb == "keyframes" and a.get("joint", "root") == "root"
                and any("x" in k for k in a.get("keys", []))
            ):
                break  # Do not guess a world position from local offsets or a mesh.
            if verb == "pickUp" and a.get("approach", True):
                to = a.get("approachAt")
            elif verb in ("walkTo", "runTo", "moveTo", "hopTo", "flyTo", "carry"):
                to = a.get("to")
            else:
                continue
            if not isinstance(to, list) or len(to) != 2 or type(to[0]) not in (int, float):
                break
            positions.append(to[0])
        else:
            if 0 <= min(positions) and max(positions) < size[0] * .45:
                result[name] = "左"
            elif size[0] * .55 < min(positions) and max(positions) <= size[0]:
                result[name] = "右"
    return result


def opening_attachments(objects, opening, actors, holding, joints, warnings):
    """Use the author's own sockets, including custom rigs and model joints."""
    result = {}
    for name, obj in objects.items():
        if name in opening and opening[name] not in actors:
            warnings.append(f"核对 {name} 的开场持有者 {opening[name]}，画面中找不到这个角色")
        joint = description(obj.get("joint"))
        if joint and name in opening:
            result[name] = joint
        elif "joint" in obj:
            warnings.append(f"核对 {name} 的开场挂点 joint 和持有者 heldBy 是否配对")
        if name in opening and opening[name] == holding.get(name) and result.get(name) != joints.get(name):
            warnings.append(f"{name} 在翻页时换了挂点。孩子看得出它是怎样换位置的吗？")
    return result


def prop_review(number, props, opening, holding, previous, key_props, last_seen, warnings):
    """Follow named working objects across cuts. Ignore unhandled scenery."""
    for name in props:
        seen = last_seen.get(name)
        if name in key_props and seen and seen < number - 1:
            warnings.append(f"第 {seen} 页的关键道具 {name} 隔页又出现。中间去了哪里，孩子能看懂吗？")
        elif name in opening and name not in holding and (
                seen or opening[name] in previous.get("actors", ())):
            warnings.append(f"{opening[name]} 开场就拿着 {name}。上页交代了它是怎么拿到的吗？")
        last_seen[name] = number


def plan(src, child=False):
    src = Path(src).resolve()
    book = record(src.parent, json.loads(src.read_text(encoding="utf-8-sig")))
    pages = book.get("pages")
    if not isinstance(pages, list) or not pages:
        raise ValueError("至少需要一页正文")
    library = record(src.parent, book.get("motionLibrary", {}))
    if child:
        profiles = cast_entries(book.get("actingNotes", {}), "actingNotes", profiles=True)
    frames, ids, previous, backgrounds, holding = [], set(), {}, {}, {}
    last_seen, key_props, prior_sides, joints = {}, set(), {}, {}
    for number, page in enumerate(pages, 1):
        if not isinstance(page, dict) or not isinstance(page.get("text"), str) or not page["text"].strip():
            raise ValueError(f"第 {number} 页缺少正文 text")
        uid = page.get("id", str(number))
        if not isinstance(uid, str) or not uid or uid in ids:
            raise ValueError(f"第 {number} 页 ID 无效或重复")
        ids.add(uid)
        shot = page.get("shot", {})
        if not isinstance(shot, dict):
            raise ValueError(f"{uid} 的 shot 应为对象")
        spec = record(src.parent, page.get("motion", {}))
        partner = spec.get("continues")
        warnings = []
        if child:
            moments = story_moments(shot, uid)
            questions = child_questions(number == len(pages))
            shot = shot.copy()
            if "performance" in shot:
                shot["performance"] = cast_entries(shot["performance"], f"{uid} 的 shot.performance")
            for key in (*questions, "place", "background"):
                if key in shot:
                    shot[key] = description(shot[key])
            warnings.extend(f"补充 shot.{k}。{question}" for k, question in questions.items() if not shot.get(k))
        if partner:
            if previous.get("id") != partner or not previous.get("wide"):
                warnings.append("跨页右半需紧接同一场景的左半")
            stage = previous.get("stage", {})
        else:
            stage = spec
            if spec.get("spread") and (number % 2 == 0 or number == len(pages)):
                warnings.append("检查跨页的左页位置和右页是否齐全")
        if previous.get("wide") and not partner:
            warnings.append("上页声明联动，这一页缺少 continues")
        actions = spec.get("actions", spec.get("scene", {}).get("actions", []))
        actors = {a["id"]: {**library.get("actors", {}).get(a.get("model"), {}), **a}
                  for a in stage.get("actors", [])}
        props = {p["id"]: {**library.get("props", {}).get(p.get("model"), {}), **p}
                 for p in stage.get("props", [])}
        layers = [p["id"] for p in stage.get("layers", [])]
        objects = props
        if child:
            # Layers can also reference props in the library and carry attachments.
            objects = props.copy()
            for layer in stage.get("layers", []):
                objects[layer["id"]] = {**library.get("props", {}).get(layer.get("model"), {}), **layer}
        opening = dict(holding) if partner else {p["id"]: p["heldBy"] for p in objects.values() if p.get("heldBy")}
        if child:
            if not partner:
                joints = opening_attachments(objects, opening, actors, holding, joints, warnings)
            opening_joints = joints.copy()
            key_props.update(opening)
            key_props.update(a["target"] for a in actions if a.get("target") in objects and a["action"] in (
                "inspect", "pickUp", "grab", "lift", "give", "handOver", "putDown", "moveItem",
                "release", "throw", "drop", "place", "carry", "push", "pull", "hug", "trace"))
            prop_review(number, objects, opening, holding, previous, key_props, last_seen, warnings)
            if partner and partner == previous.get("id") and previous["wide"]:
                sides = spread_sides(stage, actors, previous["actions"] + actions,
                                     (previous["shot"], shot), book.get("aspectRatio"))
                for name, side in sides.items():
                    if prior_sides.get(name) == side:
                        warnings.append(f"连续两组联动跨页中 {name} 都在{side}半边。另一边有什么线索能引导孩子的目光？")
                prior_sides = sides
            elif not spec.get("spread") or previous.get("wide"):
                prior_sides = {}
        if not partner:
            for name in holding.keys() & objects.keys():
                if holding[name] != opening.get(name):
                    warnings.append(f"核对 {name} 在切景前后的持有者变化")
        holding = dict(opening)
        stage_ids = set(actors) | set(props) | set(layers)
        # Word cues are normally authored in narrative order. This is an editorial
        # overview, not a substitute for compilation against actual audio.
        if all(type(a.get("cue")) in (int, float) for a in actions):
            actions = sorted(actions, key=lambda a: a["cue"])
        for action in actions:
            target, verb = action.get("target"), action["action"]
            actor = actor_for(action, actors)
            if child and not target and verb in ("give", "handOver"):
                held = [k for k, owner in holding.items() if owner == actor]
                if len(held) == 1:
                    target = held[0]
            if target and target not in stage_ids and spec.get("version", 2) == 2:
                warnings.append(f"{verb} 缺少对象 {target}")
            if verb in ("pickUp", "grab") and target:
                holding[target] = actor
                if child and description(action.get("joint")):
                    joints[target] = action["joint"]
            if verb in ("handOver", "give") and target:
                holding[target] = action.get("toActor")
                joints.pop(target, None)
                if child and description(action.get("toJoint")):
                    joints[target] = action["toJoint"]
                if child and holding[target] not in actors:
                    warnings.append(f"核对 {target} 交给了谁，画面中找不到接收角色 toActor")
            if verb in ("release", "throw", "drop", "putDown", "place", "moveItem"):
                names = [target] if target else [k for k, v in holding.items() if v == actor]
                for name in names:
                    holding.pop(name, None)
                    joints.pop(name, None)
        # Check travel separately from expressions, other performers and
        # background effects. A blink does not explain how someone walked.
        flat = set()
        drawings = drawing_actors(actors, stage, spec)
        for action in actions:
            if action.get("action") != "moveTo" or action.get("gait") == "slide":
                continue
            actor = action.get("actor")
            if actor is None and "target" not in action and len(actors) == 1:
                actor = next(iter(actors))
            model = actors.get(actor, {})
            if (actor in actors and actor not in drawings and not model.get("model3d")
                    and model.get("rig", "biped") in ("biped", "quadruped")):
                flat.add(actor)
        if flat:
            warnings.append("核对 " + "、".join(sorted(flat)) + " 的平移。行走用 walkTo，跑步用 runTo，有意滑行可标 gait=slide")
        elif (actors and not drawings and not any(a.get("model3d") for a in actors.values())
              and all(a["action"] in ("glint", "change") for a in actions)
              and not (child and (still_shot(shot) or all(a.get("rig") == "free" for a in actors.values())))):
            warnings.append("核对主体表演，只有位移、场景变化或静止")
        location = shot.get("place", previous.get("place") if partner else None)
        background = stage.get("background")
        if background and location:
            if background in backgrounds and location != backgrounds[background]:
                warnings.append("地点已变，复核复用的背景能否解释新场景")
            backgrounds[background] = location
        if partner and previous.get("place") and previous["place"] != location:
            warnings.append("同一跨页发生地点切换，考虑拆分为独立镜头")
        if shot.get("before") and previous.get("after") and shot["before"] != previous["after"]:
            warnings.append("复核上页结果到本页开场之间的过渡")
        text = page["text"]
        beats = [v.strip() for v in re.findall(r"[^。！？!?；\n]+[。！？!?；]*", text) if v.strip()] or [text]
        if not child and (not shot.get("goal") or not shot.get("after")):
            warnings.append("补充本页意图和看得见的结果")
        if not location or not (shot.get("background") or background):
            warnings.append("标出地点，以及画面中和本页情节相关的环境证据")
        current = dict(id=uid, wide=bool(spec.get("spread")), stage=stage, place=location, after=shot.get("after"))
        frames.append(dict(number=number, id=uid, shot=shot, text=text, place=location, background=background,
                           mode="联动右页" if partner else "联动左页" if current["wide"] else "独立镜头",
                           actors=list(actors), props=list(props), layers=layers, opening=opening, closing=holding.copy(),
                           beats=beats, hints=[suggestions(s) for s in beats],
                           actions=[cue_label(a) for a in actions] + list(drawing_labels(spec, drawings)),
                           warnings=list(dict.fromkeys(warnings))))
        if child:
            current.update(actions=actions, shot=shot, actors=set(actors))
            frames[-1].update(moments=moments, opening_joints=opening_joints, closing_joints=joints.copy())
            if profiles or shot.get("performance"):
                cast = page_cast(actors, profiles, shot.get("performance", {}))
                if cast:
                    frames[-1]["cast"] = cast
        previous = current
    if child and (profiles or any("cast" in f for f in frames)):
        review_cast(frames, profiles)
    return book.get("title", "分镜工作稿"), frames


def markdown(title, frames):
    lines = [f"# {safe(title)} · 分镜工作稿", "",
             "逐句建议按原文中的动词提取。请结合语境修订，动作时刻以最终录音为准。", ""]
    if frames and "moments" in frames[0]:
        lines += ["先遮住文字。孩子能指出谁在看什么、哪里变了吗？翻页后，眼神、动作和道具接得上吗？", ""]
        if frames[0].get("actingNotes"):
            lines += ["## 这本书的角色表演设计", "",
                      "| 角色或模型 | 轮廓与体态 | 特有习惯与节奏 | 受力或行为限制 |", "|---|---|---|---|"]
            for name, profile in frames[0]["actingNotes"].items():
                cells = [safe(name)] + [safe(profile[k]) for k in ACTING_FIELDS]
                lines.append("| " + " | ".join(cells) + " |")
            lines.append("")
    for frame in frames:
        shot = frame["shot"]
        def names(key):
            return "、".join(frame[key]) or "无"

        def show(key):
            joints = frame.get(key + "_joints", {})
            if "moments" in frame:
                return "、".join(f"{p} 挂在 {a} 的 {joints[p]} 上" if p in joints else f"{a} 拿着 {p}"
                                for p, a in frame[key].items()) or "无持物"
            return "、".join(f"{p} 在 {a} 手里" for p, a in frame[key].items()) or "无持物"

        lines.extend([f"## {frame['number']} · {safe(frame['id'])} · {frame['mode']}", "",
                      f"{safe(frame['text'])}", "", "| 项目 | 画面与衔接 |", "|---|---|"])
        framing = shot.get("framing", "待定")
        if "moments" in frame and not framing:
            framing = "待定"
        fields = [
            ("地点和景别", f"{frame['place'] or '待定'} · {framing}"),
            ("叙事意图", shot.get("goal")), ("观众看哪里", shot.get("focus")),
            ("入画状态", shot.get("before")), ("可见结果", shot.get("after")),
            ("环境证据", shot.get("background") or frame["background"]),
            ("独立活动层", f"角色 {names('actors')}，道具 {names('props')}，景物 {names('layers')}"),
            ("预计持物交接", f"{show('opening')} → {show('closing')}")]
        if "moments" in frame:
            fields.extend([("角色反应或物体受力", shot.get("reaction")),
                           ("结尾回应" if frame["number"] == len(frames) else "翻页线索", shot.get("bridge"))])
        for label, value in fields:
            lines.append(f"| {label} | {safe(value or '待定')} |")
        if frame.get("cast"):
            lines += ["", "| 角色 | 采用的表演设计 | 本页看得见的变化 |", "|---|---|---|"]
            for name, row in frame["cast"].items():
                lines.append(f"| {safe(name)} | {safe(row['design'] or '—')} | {safe(row['performance'] or '—')} |")
        if frame.get("moments"):
            lines += ["", "关键时刻（按本页时间排列，取景和时刻留待实播核对）", "",
                      "| 时刻 | 角色或道具 | 挂点 | 半径（舞台坐标） | 观察提示 |", "|---|---|---|---|---|"]
            for m in frame["moments"]:
                lines.append(f"| {m['ms']} ms | {safe(m['subject'])} | {safe(m['joint'])} | "
                             f"{m['radius']} | {safe(m['note'])} |")
        lines.extend(["", "| 原文节拍 | 动作建议 |", "|---|---|"])
        for phrase, hints in zip(frame["beats"], frame["hints"]):
            lines.append(f"| {safe(phrase)} | {safe('。'.join(hints) or '确定视线、动作或环境变化')} |")
        lines += ["", "已编动作", ""] + (["- " + safe(a) for a in frame["actions"]] or ["- 待编排"])
        if frame["warnings"]:
            lines += ["", "复核项", ""] + ["- " + safe(w) for w in frame["warnings"]]
        lines.append("")
    return "\n".join(lines)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path, nargs="?", help="新的 Markdown 文件，省略时打印")
    parser.add_argument("--child", action="store_true", help="从孩子的视角校对分镜、角色表演、翻页线索和道具衔接")
    parser.add_argument("--strict", action="store_true", help="输出分镜后，若有待复核项则返回非零状态")
    args = parser.parse_args()
    try:
        title, frames = plan(args.source, child=args.child)
        result = markdown(title, frames)
        if args.output is None:
            print(result)
        else:
            args.output.parent.mkdir(parents=True, exist_ok=True)
            with args.output.open("x", encoding="utf-8") as stream:
                stream.write(result)
        if args.strict and any(frame["warnings"] for frame in frames):
            sys.exit(1)
    except (OSError, ValueError, TypeError, KeyError, AttributeError) as exc:
        sys.exit(f"无法生成分镜。{exc}")


if __name__ == "__main__":
    main()
