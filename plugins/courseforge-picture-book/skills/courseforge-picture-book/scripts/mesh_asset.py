"""Validate a self-contained GLB and bind author-selected clips and sockets."""

import base64
import hashlib
import json
import math
import struct
from collections import Counter


def require(ok, message):
    if not ok:
        raise ValueError("GLB " + message)


def objects(data, key):
    items = data.get(key, [])
    require(isinstance(items, list) and all(isinstance(v, dict) for v in items), f"{key} 格式错误")
    return items


def index(value, size):
    return type(value) is int and 0 <= value < size


def parse(raw):
    require(len(raw) >= 28 and struct.unpack_from("<4sII", raw) == (b"glTF", 2, len(raw)),
            "需要完整的 glTF 2.0 二进制文件")
    length, kind = struct.unpack_from("<I4s", raw, 12)
    pos = 20 + length
    require(kind == b"JSON" and 0 < length <= len(raw) - 28 and length % 4 == 0, "JSON 分段无效")
    doc = json.loads(raw[20:pos].decode("utf-8"))
    require(isinstance(doc, dict) and isinstance(doc.get("asset"), dict)
            and doc["asset"].get("version") == "2.0", "资源版本错误")
    size, kind = struct.unpack_from("<I4s", raw, pos)
    require(kind == b"BIN\0" and size % 4 == 0 and pos + 8 + size == len(raw), "缺失或损坏的 BIN 分段")
    buffers = objects(doc, "buffers")
    require(len(buffers) == 1 and "uri" not in buffers[0], "只接受单一内嵌二进制缓冲区，不能引用外部资源")
    bound = buffers[0].get("byteLength")
    require(type(bound) is int and 0 < bound <= size < bound + 4, "缓冲区长度错误")
    unsupported = {"KHR_draco_mesh_compression", "EXT_meshopt_compression", "KHR_texture_basisu",
                   "EXT_texture_avif", "EXT_mesh_gpu_instancing"}
    for key in ("extensionsUsed", "extensionsRequired"):
        ext = doc.get(key, [])
        require(isinstance(ext, list) and all(isinstance(e, str) for e in ext), "扩展声明格式错误")
        require(not unsupported.intersection(ext), "请导出为无网格压缩、无实例扩展、普通内嵌贴图的模型")
    views = objects(doc, "bufferViews")
    for view in views:
        start, count = view.get("byteOffset", 0), view.get("byteLength")
        require(view.get("buffer") == 0 and type(start) is int and type(count) is int
                and start >= 0 and count > 0 and start + count <= bound, "缓冲区视图越界")
    for item in objects(doc, "images"):
        require("uri" not in item and index(item.get("bufferView"), len(views))
                and item.get("mimeType") in ("image/png", "image/jpeg", "image/webp"),
                "只支持内嵌 PNG、JPEG、WebP 贴图，不能引用外部资源")
    nodes, scenes = objects(doc, "nodes"), objects(doc, "scenes")
    root = doc.get("scene", 0)
    require(index(root, len(scenes)) and objects(doc, "meshes"), "缺少默认场景或网格")
    pending = scenes[root].get("nodes")
    require(isinstance(pending, list), "默认场景没有节点")
    pending, seen = pending[:], set()
    while pending:
        i = pending.pop()
        require(index(i, len(nodes)) and i not in seen, "节点有环、重复或越界")
        seen.add(i)
        children = nodes[i].get("children", [])
        require(isinstance(children, list), "节点子树格式错误")
        pending.extend(children)
    require(any("mesh" in nodes[i] for i in seen), "默认场景中没有网格")
    names = [item.get("name", "") for item in nodes]
    clips = [item.get("name", "") for item in objects(doc, "animations")]
    require(all(isinstance(name, str) for name in names + clips), "节点名和动作名需要是字符串")
    return names, seen, clips


def performance(raw, clip=0):
    """Measure baked skin channels from their binary key data, not a nominal fps."""
    _, seen, clips = parse(raw)
    require(index(clip, len(clips)), "需要一个已烘焙的动作片段")
    end = 20 + struct.unpack_from("<I", raw, 12)[0]
    doc = json.loads(raw[20:end].decode("utf-8"))
    binary = memoryview(raw)[end + 8:]
    views, accessors = objects(doc, "bufferViews"), objects(doc, "accessors")
    nodes, meshes, skins = objects(doc, "nodes"), objects(doc, "meshes"), objects(doc, "skins")
    joints = set()
    for i in seen:
        node = nodes[i]
        if "skin" not in node:
            continue
        require(index(node["skin"], len(skins)) and index(node.get("mesh"), len(meshes)), "蒙皮索引错误")
        skin = skins[node["skin"]]
        bones = skin.get("joints")
        require(isinstance(bones, list) and bones and all(index(b, len(nodes)) and b in seen for b in bones),
                "蒙皮关节不在默认场景")
        prims = objects(meshes[node["mesh"]], "primitives")
        require(prims and all(isinstance(p.get("attributes"), dict)
                              and all(index(p["attributes"].get(a), len(accessors))
                                      for a in ("POSITION", "JOINTS_0", "WEIGHTS_0")) for p in prims),
                "角色网格缺少蒙皮权重")
        joints.update(bones)
    require(joints, "整段表演需要带蒙皮的角色")

    def values(i, kind):
        require(index(i, len(accessors)), "动作访问器不存在")
        a = accessors[i]
        require(a.get("type") == kind and a.get("componentType") == 5126 and not a.get("sparse")
                and index(a.get("bufferView"), len(views)), "请导出普通浮点、非稀疏的动作采样")
        view = views[a["bufferView"]]
        item = struct.Struct("<" + {"SCALAR": "f", "VEC3": "3f", "VEC4": "4f"}[kind])
        stride, n, offset = view.get("byteStride", item.size), a.get("count"), a.get("byteOffset", 0)
        require(type(n) is int and n > 0 and type(stride) is int and stride >= item.size
                and type(offset) is int and 0 <= offset and offset + (n - 1)*stride + item.size <= view["byteLength"],
                "动作采样越界")
        first = view.get("byteOffset", 0) + offset
        return n, lambda k: item.unpack_from(binary, first + k*stride)

    anim = doc["animations"][clip]
    samplers, channels = objects(anim, "samplers"), objects(anim, "channels")
    clocks, moving, stepped = {}, set(), set()
    for ch in channels:
        require(index(ch.get("sampler"), len(samplers)) and isinstance(ch.get("target"), dict), "动画通道错误")
        s = samplers[ch["sampler"]]
        src = s.get("input")
        require(index(src, len(accessors)), "动画时钟错误")
        if src not in clocks:
            n, read = values(src, "SCALAR")
            prev = -1
            for i in range(n):
                t = read(i)[0]
                require(math.isfinite(t) and t >= 0 and t > prev, "关键帧时刻无效")
                prev = t
            clocks[src] = n, read(0)[0], prev
        node, path = ch["target"].get("node"), ch["target"].get("path")
        if not index(node, len(nodes)) or node not in joints or path not in ("translation", "scale", "rotation"):
            continue
        mode = s.get("interpolation", "LINEAR")
        require(mode in ("STEP", "LINEAR", "CUBICSPLINE"), "动画插值无效")
        width = 3 if mode == "CUBICSPLINE" else 1
        n, read = values(s.get("output"), "VEC4" if path == "rotation" else "VEC3")
        require(n == width * clocks[src][0], "关节关键帧数与时钟不符")
        first = read(width // 2)
        if any(read(i) != first for i in range(width + width // 2, n, width)):
            (stepped if mode == "STEP" else moving).add(node)
    require(moving, "没有连续变化的蒙皮关节，请烘焙角色动作，检查是否只有静态姿势或 STEP 跳切")
    return {"clip": clips[clip], "joints": len(joints), "channels": len(channels),
            "moving_joints": len(moving), "step_joints": len(stepped),
            "start_ms": round(min(a for _, a, _ in clocks.values()) * 1000, 3),
            "end_ms": round(max(b for _, _, b in clocks.values()) * 1000, 3)}


def bind_stage(book, config, out, path):
    sockets = out["sockets"]
    if "focusSocket" in config:
        focus = config["focusSocket"]
        require(isinstance(focus, str) and focus in sockets, "focusSocket 需要已声明的取景挂点")
        out["focusSocket"] = focus
    for key in ("feet", "hands"):
        if key in config:
            pair = config[key]
            require(isinstance(pair, list) and len(pair) == 2 and
                    all(isinstance(v, str) and v in sockets for v in pair) and sockets[pair[0]] != sockets[pair[1]],
                    key + " 请填写指向两个不同节点的挂点名")
            out[key] = pair
    for key, low in (("groundY", -1e6), ("shoeRadius", .00001)):
        if key in config:
            require("feet" in out and type(config[key]) in (int, float) and low <= config[key] <= 1e6,
                    key + " 需要有效鞋底挂点与模型单位数值")
            out[key] = config[key]
    if "timeline" not in config:
        return
    marks = config["timeline"]
    require(isinstance(marks, dict) and marks and all(
        isinstance(k, str) and k.strip() == k and k and k not in ("constructor", "prototype", "__proto__")
        and type(v) in (int, float) and 0 <= v < 1e8 for k, v in marks.items()),
        "timeline 应为页 ID 到片内起点毫秒的映射")
    require(out["clip"] is not None and not out["actions"] and not config.get("loop")
            and out["rate"] == 1 and out["offset_ms"] == 0, "timeline 使用原速单片，不能循环、另设偏移或叠加动作")
    key = (path, "performance", out["clip"])
    if key not in book.files:
        book.files[key] = performance(path.read_bytes(), out["clip"])
    out.update(timeline=marks, performance=book.files[key], loop=False, blend_ms=0)


def sync_page(scene, page, duration, lead=None, elapsed=0):
    """A linked right leaf adds elapsed once, even after an arbitrary seek."""
    for actor in scene["actors"]:
        model = actor.get("model3d", {})
        if "timeline" not in model:
            continue
        marks = model.pop("timeline")
        start = lead or page
        require(start in marks, f'{actor["id"]} 的 timeline 缺少 {start} 页的片内起点')
        offset = model["offset_ms"] = marks[start]
        t = offset + elapsed
        if lead and page in marks:
            require(abs(t - marks[page]) <= 1, f"{page} 右页不能重置动作或跳帧，请用左页时长衔接")
        perf = model["performance"]
        require(t + 1 >= perf["start_ms"] and t + duration <= perf["end_ms"] + 1,
                f'{page} 超出片段 {perf["start_ms"]}–{perf["end_ms"]} ms，检查起点和朗读时长')


def bind(book, config, verbs):
    if isinstance(config, str):
        # The exporter's sidecar resolves its companion GLB relative to itself.
        origin = book.local(config)
        config = dict(book.object(config, "model3d"))
        asset = config.get("file")
        require(isinstance(asset, str) and asset and "/" not in asset and "\\" not in asset and ":" not in asset,
                "model3d 配置文件应引用同目录的 GLB 文件名")
        config["file"] = (origin.parent.relative_to(book.root) / asset).as_posix()
    require(isinstance(config, dict) and set(config) <= {
        "file", "sockets", "clip", "actions", "units", "frame", "origin", "yaw", "pitch",
        "rate", "loop", "offset_ms", "blend_ms", "resolution", "focusSocket", "feet", "hands", "timeline", "groundY", "shoeRadius"
    }, "model3d 参数无效")
    path = book.local(config.get("file"))
    require(path.suffix.lower() == ".glb", "只接受书稿目录内的 .glb")
    cache = book.files.get((path, "model3d"))
    if cache is None:
        raw = path.read_bytes()
        names, seen, clips = parse(raw)
        key = hashlib.sha256(raw).hexdigest()[:32]
        book.pool.setdefault(key, "data:model/gltf-binary;base64," + base64.b64encode(raw).decode("ascii"))
        cache = book.files[path, "model3d"] = (key, names, seen, clips)
    key, names, seen, clips = cache
    out = {"key": key, "sockets": {}, "actions": {}, "clips": clips}
    counts = Counter(names[i] for i in seen)
    ids = {names[i]: i for i in seen}
    sockets = config.get("sockets", {})
    require(isinstance(sockets, dict), "sockets 应是挂点到节点的映射")
    for label, name in sockets.items():
        require(isinstance(label, str) and label.strip() and label not in
                ("root", "__proto__", "prototype", "constructor"), "挂点名无效")
        if isinstance(name, str):
            require(name and counts[name] == 1, f"默认场景找不到唯一挂点 {name}，也可用节点序号")
            name = ids[name]
        require(index(name, len(names)) and name in seen, f"找不到挂点 {label}")
        out["sockets"][label] = name
    actions = config.get("actions", {})
    require(isinstance(actions, dict) and set(actions) <= verbs, "actions 请使用展开后的基础动作名")
    for verb, name in actions.items():
        out["actions"][verb] = clip_index(out, name)
    main = config.get("clip", 0 if clips else None)
    out["clip"] = clip_index(out, main) if main is not None else None
    for field, default, low, high in (
        ("units", 100, .001, 1e6), ("frame", 6, .001, 1e6), ("pitch", 0, -89.9, 89.9),
        ("yaw", 0, -360, 360), ("rate", 1, .01, 10), ("offset_ms", 0, 0, 1e8), ("blend_ms", 100, 0, 2000),
    ):
        value = config.get(field, default)
        require(type(value) in (int, float) and low <= value <= high, field + " 超出范围")
        out[field] = value
    out["resolution"] = config.get("resolution", 640)
    require(type(out["resolution"]) is int and 64 <= out["resolution"] <= 2048, "resolution 应为 64–2048 的整数")
    out["loop"] = config.get("loop", True)
    require(type(out["loop"]) is bool, "loop 应是布尔值")
    origin = config.get("origin", [0, 0, 0])
    require(isinstance(origin, list) and len(origin) == 3 and
            all(type(v) in (float, int) and math.isfinite(v) for v in origin), "origin 应是三维坐标")
    out["origin"] = origin
    bind_stage(book, config, out, path)
    return out


def clip_index(model, name):
    clips = model["clips"]
    if isinstance(name, str):
        require(name and clips.count(name) == 1, f"找不到唯一动作片段 {name}，也可用序号")
        return clips.index(name)
    require(index(name, len(clips)), "动作片段序号无效")
    return name


if __name__ == "__main__":
    import argparse
    import sys
    from pathlib import Path

    parser = argparse.ArgumentParser(description="离线检查 GLB，列出默认场景内可用的节点编号和动作片段")
    parser.add_argument("model", type=Path)
    parser.add_argument("--performance", type=int, help="核对长片段的蒙皮、时长及连续关节数，填动作序号")
    try:
        args = parser.parse_args()
        raw = args.model.read_bytes()
        nodes, usable, clips = parse(raw)
        report = {"nodes": [{"index": i, "name": nodes[i]} for i in sorted(usable)],
                  "clips": [{"index": i, "name": name} for i, name in enumerate(clips)]}
        if args.performance is not None:
            report["performance"] = performance(raw, args.performance)
        print(json.dumps(report, ensure_ascii=False, indent=2))
    except (OSError, ValueError, TypeError, OverflowError) as exc:
        sys.exit(str(exc))
