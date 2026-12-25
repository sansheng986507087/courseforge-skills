"""Lower whole drawings into ordinary v2 joints and time-independent step tracks."""


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def define(actor, ident, pair):
    """Modify the compiler's private actor copy. Paths still pass through decorate/asset."""
    tag = actor["id"] + ".poses"
    poses = actor.pop("poses")
    require(isinstance(poses, dict) and poses, tag + " 应为非空对象")
    require(actor.setdefault("rig", "free") == "free" and "model3d" not in actor,
            tag + " 仅用于完整原画，骨架应为 free，不能同时设置 model3d")
    actor.setdefault("shadow", False)
    parts, joints = actor.setdefault("parts", []), actor.setdefault("joints", [])
    require(isinstance(parts, list) and isinstance(joints, list), tag + " 的 parts 和 joints 应为数组")
    names, positions = None, {}
    for name, source in poses.items():
        key = tag + "." + ident(name, tag)
        require(isinstance(source, dict) and set(source) <= {"image", "size", "pivot", "sockets"},
                key + " 仅支持 image、size、pivot、sockets")
        ident(source.get("image"), key + ".image")
        size = pair(source.get("size"), key + ".size", positive=True)
        pivot = pair(source.get("pivot", [.5, 1]), key + ".pivot")
        require(all(0 <= v <= 1 for v in pivot), key + ".pivot 应在 0 到 1 之间")
        sockets = source.get("sockets", {})
        require(isinstance(sockets, dict), key + ".sockets 应为对象")
        for socket, point in sockets.items():
            ident(socket, key + ".sockets")
            pair(point, key + ".sockets." + socket)
        if names is None:
            names = list(sockets)
        require(set(sockets) == set(names), key + ".sockets 须与同一角色其他姿势的挂点名称一致")
        positions[name] = sockets
        parts.append(dict(on="pose." + name, image=source["image"], size=size, pivot=pivot, z=0))
    # Existing decorations may be parented to one of these sockets. The usual
    # joint validator catches name collisions, including root and pose.<name>.
    joints[:0] = [dict(id=name) for name in names] + [dict(id="pose." + name) for name in poses]
    return positions


def schedule(actor, positions, cues, track, locate, previous):
    """Resolve word cues once. The next leaf may start with an implicit hold."""
    tag = "poseTrack." + actor
    changes = []
    if previous is not None:
        changes.append((0, previous))
    for i, item in enumerate(cues):
        key = f"{tag}[{i}]"
        require(isinstance(item, dict) and set(item) == {"cue", "pose"}, key + " 必须只含 cue 和 pose")
        name, cue = item["pose"], item["cue"]
        require(isinstance(name, str) and name in positions, key + " 未定义的姿势")
        if isinstance(cue, dict):
            require(set(cue) <= {"word", "nth", "offset_ms"}, key + ".cue 含未知字段")
        ms = locate(track, cue)
        require(0 <= ms <= track["duration"], key + ".cue 超出本页时长")
        if i == 0 and previous is not None and ms == 0:
            require(name == previous, key + " 右页首帧须保持左页末姿势，换姿请稍后开始")
            continue
        require(not changes or ms > changes[-1][0], tag + " 时刻须严格递增")
        changes.append((ms, name))
    require(changes and changes[0][0] == 0, tag + " 首个姿势须从 0 毫秒开始")
    return changes


def channels(positions, changes, duration):
    """Only emit a new key on the channels that actually change."""
    active = changes[0][1]
    frames = {"pose." + name: [dict(t=0, opacity=int(name == active))] for name in positions}
    for socket, (x, y) in positions[active].items():
        frames[socket] = [dict(t=0, x=x, y=y)]
    for ms, name in changes[1:]:
        if name == active:
            continue
        t = ms / duration
        frames["pose." + active].append(dict(t=t, opacity=0))
        frames["pose." + name].append(dict(t=t, opacity=1))
        for socket, point in positions[name].items():
            if point != positions[active][socket]:
                frames[socket].append(dict(t=t, x=point[0], y=point[1]))
        active = name
    for joint, keys in frames.items():
        if keys[-1]["t"] < 1:
            keys.append({**keys[-1], "t": 1})
        yield joint, keys


def timeline(spec, drawings, track, locate, previous):
    tracks = spec.get("poseTrack", {})
    require(isinstance(tracks, dict) and (tracks or "poseTrack" not in spec), "poseTrack 应为非空对象")
    for actor, cues in tracks.items():
        require(actor in drawings, f"poseTrack 未找到带 poses 的角色 {actor}")
        require(isinstance(cues, list) and cues, f"poseTrack.{actor} 需要非空数组")
    actions, final = [], {}
    for actor, positions in drawings.items():
        changes = schedule(actor, positions, tracks.get(actor, []), track, locate, previous.get(actor))
        final[actor] = changes[-1][1]
        for joint, keys in channels(positions, changes, track["duration"]):
            actions.append(dict(id=f"poseTrack.{len(actions)+1}", action="keyframes", cue=0,
                                duration_ms=track["duration"], actor=actor, joint=joint,
                                interpolation="step", keys=keys))
    return actions, final
