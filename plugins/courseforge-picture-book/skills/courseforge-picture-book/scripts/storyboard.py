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


def plan(src):
    src = Path(src).resolve()
    book = record(src.parent, json.loads(src.read_text(encoding="utf-8-sig")))
    pages = book.get("pages")
    if not isinstance(pages, list) or not pages:
        raise ValueError("至少需要一页正文")
    library = record(src.parent, book.get("motionLibrary", {}))
    frames, ids, previous, backgrounds, holding = [], set(), {}, {}, {}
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
        opening = dict(holding) if partner else {p["id"]: p["heldBy"] for p in props.values() if p.get("heldBy")}
        if not partner:
            for name in holding.keys() & props.keys():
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
            actor = action.get("actor", next(iter(actors)) if len(actors) == 1 else None)
            if target and target not in stage_ids and spec.get("version", 2) == 2:
                warnings.append(f"{verb} 缺少对象 {target}")
            if verb in ("pickUp", "grab") and target:
                holding[target] = actor
            if verb in ("handOver", "give") and target:
                holding[target] = action.get("toActor")
            if verb in ("release", "throw", "drop", "putDown", "place", "moveItem"):
                names = [target] if target else [k for k, v in holding.items() if v == actor]
                for name in names:
                    holding.pop(name, None)
        # Check travel separately from expressions, other performers and
        # background effects. A blink does not explain how someone walked.
        flat = set()
        for action in actions:
            if action.get("action") != "moveTo" or action.get("gait") == "slide":
                continue
            actor = action.get("actor")
            if actor is None and "target" not in action and len(actors) == 1:
                actor = next(iter(actors))
            model = actors.get(actor, {})
            if actor in actors and not model.get("model3d") and model.get("rig", "biped") in ("biped", "quadruped"):
                flat.add(actor)
        if flat:
            warnings.append("核对 " + "、".join(sorted(flat)) + " 的平移。行走用 walkTo，跑步用 runTo，有意滑行可标 gait=slide")
        elif actors and not any(a.get("model3d") for a in actors.values()) and all(
                a["action"] in ("glint", "change") for a in actions):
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
        if not shot.get("goal") or not shot.get("after"):
            warnings.append("补充本页意图和看得见的结果")
        if not location or not (shot.get("background") or background):
            warnings.append("标出地点，以及画面中和本页情节相关的环境证据")
        current = dict(id=uid, wide=bool(spec.get("spread")), stage=stage, place=location, after=shot.get("after"))
        frames.append(dict(number=number, id=uid, shot=shot, text=text, place=location, background=background,
                           mode="联动右页" if partner else "联动左页" if current["wide"] else "独立镜头",
                           actors=list(actors), props=list(props), layers=layers, opening=opening, closing=holding.copy(),
                           beats=beats, hints=[suggestions(s) for s in beats], actions=[cue_label(a) for a in actions],
                           warnings=list(dict.fromkeys(warnings))))
        previous = current
    return book.get("title", "分镜工作稿"), frames


def markdown(title, frames):
    lines = [f"# {safe(title)} · 分镜工作稿", "",
             "逐句建议按原文中的动词提取。请结合语境修订，动作时刻以最终录音为准。", ""]
    for frame in frames:
        shot = frame["shot"]
        def names(key):
            return "、".join(frame[key]) or "无"

        def show(key):
            return "、".join(f"{p} 在 {a} 手里" for p, a in frame[key].items()) or "无持物"

        lines.extend([f"## {frame['number']} · {safe(frame['id'])} · {frame['mode']}", "",
                      f"{safe(frame['text'])}", "", "| 项目 | 画面与衔接 |", "|---|---|"])
        for label, value in [
            ("地点和景别", f"{frame['place'] or '待定'} · {shot.get('framing', '待定')}"),
            ("叙事意图", shot.get("goal")), ("观众看哪里", shot.get("focus")),
            ("入画状态", shot.get("before")), ("可见结果", shot.get("after")),
            ("环境证据", shot.get("background") or frame["background"]),
            ("独立活动层", f"角色 {names('actors')}，道具 {names('props')}，景物 {names('layers')}"),
            ("预计持物交接", f"{show('opening')} → {show('closing')}")]:
            lines.append(f"| {label} | {safe(value or '待定')} |")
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
    args = parser.parse_args()
    try:
        result = markdown(*plan(args.source))
        if args.output is None:
            print(result)
            return
        args.output.parent.mkdir(parents=True, exist_ok=True)
        with args.output.open("x", encoding="utf-8") as stream:
            stream.write(result)
    except (OSError, ValueError, TypeError, KeyError, AttributeError) as exc:
        sys.exit(f"无法生成分镜。{exc}")


if __name__ == "__main__":
    main()
