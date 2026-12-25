"""把语义动作展开成 v2 原子动作。输入/输出时间均为页面毫秒。"""

from __future__ import annotations

from math import isfinite


PHRASES = {"inspect", "pickUp", "putDown", "moveItem", "handOver"}


def need(test, reason):
    if not test:
        raise ValueError(reason)


def timeline(clips, scene):
    """Use a single schedule, so existing overlap, ownership and history checks still apply."""
    actors = {a["id"]: a for a in scene["actors"]}
    props = {p["id"]: p for p in scene["props"]}
    used = {c["id"] for c in clips}
    result = []
    for cue in clips:
        name = cue["action"]
        if name not in PHRASES:
            result.append(cue)
            continue
        tag = cue["id"]
        actor = cue.get("actor", next(iter(actors)) if len(actors) == 1 else None)
        target = cue.get("target")
        need(isinstance(actor, str) and actor in actors, f"{tag} 请指定 actor")
        need(isinstance(target, str) and target in props, f"{tag} 请指定道具 target")
        person, thing = actors[actor], props[target]
        joint = cue.get("joint")
        if person["rig"] != "biped" and name != "inspect":
            need(joint or name == "putDown", f"{tag} 请指定该骨架用于拿取的 joint")
        mass = thing.get("mass", 1)
        hands = cue.get("hands", 1 if joint or mass < 1 else 2)
        need(not joint or hands == 1, f"{tag} 指定单一挂点时请使用一只手")
        need(type(cue.get("approach", True)) is bool, f"{tag}.approach 需要布尔值")
        need(type(cue.get("react", True)) is bool, f"{tag}.react 需要布尔值")
        if name in {"moveItem", "putDown"}:
            need("to" in cue, tag + " 缺少道具落点 to")
        if name == "handOver":
            need(cue.get("toActor") in actors and cue.get("toActor") != actor, tag + " 请指定另一接收者")
        for attr in ["standAt", "approachAt"]:
            if attr in cue:
                value = cue[attr]
                need(isinstance(value, list) and len(value) == 2 and
                     all(type(x) in (int, float) and isfinite(x) and abs(x) <= 1e7 for x in value),
                     f"{tag}.{attr} 需要二维坐标")
        need(cue["span"] >= 200, tag + " 语义动作时间太短，请留出准备与收势时间")
        # Budget longer weight-bearing phases for heavier items. Every phase shares
        # an exact boundary with its neighbour, even with short irregular cues.
        effort = max(0, min(1, (mass - .5) / 3))
        phases = []

        def add(verb, start, end, **data):
            phases.append((verb, start, end, data))

        def pick(a, b):
            def t(x):
                return a + x * (b - a)
            approach = cue.get("approach", True)
            contact = .58 if approach else .43
            add("look", t(0), t(contact), target=target, aim=True)
            if approach:
                move = {"to": cue["approachAt"]} if "approachAt" in cue else {"target": target}
                if "stop" in cue:
                    move["stop"] = cue["stop"]
                add("walkTo", t(.045), t(.35), **move, approach=True)
            if not joint:
                add("bendDown", t(.29 if approach else .04), t(contact), target=target, fitHeight=True)
                add("reach", t(.34 if approach else .08), t(contact), target=target,
                    hands=hands, hold=True, useGrips=True)
            close = contact + .075 + .07 * effort
            add("grab", t(contact), t(close), target=target, hands=hands,
                **({"joint": joint} if joint else {"pregrasp": True}))
            carry = {k: cue[k] for k in ("offset", "angle", "arc") if k in cue}
            if joint:
                carry.setdefault("offset", [0, 0])
                carry.setdefault("arc", 0)
            add("lift", t(close), t(.95), target=target, hands=hands, loaded=True, **carry)
            if not joint:
                add("stand", t(close), t(1), loaded=True)

        def put(a, b):
            def t(x):
                return a + x * (b - a)
            drop = cue["to"]
            add("look", t(0), t(.74), to=drop, aim=True)
            if not joint:
                add("bendDown", t(.05), t(.53), to=drop, fitHeight=True)
            add("place", t(.05), t(.61), to=drop, target=target, arc=cue.get("arc", 12),
                **({"joint": joint} if joint else {}))
            if not joint:
                add("stand", t(.64), t(.98))
            if cue.get("react", True):
                add("nod", t(.71), t(1), amount=.56)

        if name == "inspect":
            add("look", 0, .92, target=target, aim=True)
            add("bendDown", .1, .38, amount=.4)
            add("glint", .35, .67, target=target)
            add("stand", .7, 1)
            add("nod", .77, 1, amount=.6)
        elif name == "pickUp":
            pick(0, 1)
        elif name == "putDown":
            put(0, 1)
        elif name == "handOver":
            receiver = cue["toActor"]
            add("look", 0, .56, aim=True, target=receiver)
            add("give", .14, .8, target=target, hands=hands, toActor=receiver,
                **({"toJoint": cue["toJoint"]} if "toJoint" in cue else {}),
                arc=cue.get("arc", 14), **({"offset": cue["offset"]} if "offset" in cue else {}))
            if cue.get("react", True):
                add("nod", .73, 1, amount=.6, actor=receiver)
        else:
            pick(0, .42)
            add("carry", .42, .735, target=target, to=cue.get("standAt", cue["to"]),
                alignLoad="standAt" not in cue, loaded=True)
            put(.735, 1)
        for i, (verb, first, last, params) in enumerate(phases):
            uid = f"{tag}.{i+1}.{verb}"
            need(uid not in used, f"{tag} 展开后的动作 ID 重复 {uid}")
            used.add(uid)
            start = round(cue["span"] * first)
            span = round(cue["span"] * last) - start
            need(span > 0, f"{tag} 动作时长不足")
            row = dict(id=uid, action=verb, ms=cue["ms"] + start, span=span,
                       actor=actor, order=cue["order"], phrase=tag)
            row.update(params)
            result.append(row)
    return sorted(result, key=lambda item: (item["ms"], item["order"]))
