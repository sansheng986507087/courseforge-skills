"""Compile optional, time-addressable clues on the reader's existing motion stage."""


def require(ok, message):
    if not ok:
        raise ValueError(f"trail 画中线索，{message}")


def fields(obj, keys, name):
    require(isinstance(obj, dict), f"{name} 应为对象")
    extra = set(obj) - set(keys.split())
    require(not extra, f"{name} 有未知参数 " + "、".join(sorted(extra)))


def text(obj, key, fallback=None):
    raw = obj.get(key, fallback)
    require(isinstance(raw, str) and raw.strip()
            and not any("\ud800" <= char <= "\udfff" for char in raw), f"请填写 {key}")
    return raw.strip()


def region(raw, name, scene, lens=False):
    require(isinstance(raw, list) and len(raw) == (3 if lens else 4)
            and all(type(x) in (float, int) and abs(x) <= 16384 for x in raw),
            f"{name} 坐标格式有误")
    w, h = scene["size"]
    x, y, *size = raw
    left, width = scene.get("view", [0, w])
    require(left <= x < left + width and 0 <= y < h, f"{name} 中心落在本页之外")
    require(min(size) > 0 and size[0] <= w and size[-1] <= h, f"{name} 尺寸超出画布")
    if lens:
        r = size[0] / 2
        require(r <= x <= w - r and r <= y <= h - r, f"{name} 放大镜越过原画边界")
    return raw


def compile_trail(data, book, locate):
    fields(data, "title exit intro done stops", "书稿")
    motion = book.get("motion", {})
    require(motion.get("playback", {}).get("continuous"), "请启用 playback.continuous")
    scenes = {p["id"]: p for p in motion["pages"]}
    pages = {p["id"]: i for i, p in enumerate(book["pages"], 1)}
    items = data.get("stops")
    require(isinstance(items, list) and items, "stops 至少需要一处观察")
    labels = dict(title=text(data, "title"), exit=text(data, "exit", "退出找图"),
                  intro=text(data, "intro", "跟着故事听，画面停下时，点图找线索。"),
                  done=text(data, "done", "线索找齐了，继续听故事吧。"),
                  more="再找一处", resume="继续听", skip="跳过", clue="线索", help="给个提示",
                  show="指给我看")
    stops, previous = [], {}
    for i, item in enumerate(items):
        where = f"第 {i + 1} 处"
        fields(item, "id page object pause cue point mark ask hint win target lens compare go nudge", where)
        row = {key: text(item, key) for key in ("id", "page", "object", "ask", "hint", "win", "target")}
        require(row["id"] not in previous, f"{where} id 重复")
        record = scenes.get(row["page"])
        require(record and record["version"] == 2 and not record["scene"].get("stillOnly"),
                f"{where} 的 page 须指向有画布的第二版动画页 ID")
        scene, track = record["scene"], record["track"]
        row["page"] = pages[row["page"]]
        for field, key in (("pause", "time"), ("cue", "start")):
            if field == "cue" and field not in item:
                continue
            expr = item.get(field)
            if isinstance(expr, dict):
                fields(expr, "word nth offset_ms", field)
            try:
                row[key] = locate(track, expr)
            except (ValueError, TypeError, OverflowError) as e:
                raise ValueError(f"trail {where} 的 {field} 无效，{e}") from e
            require(0 <= row[key] < track["duration"] - (2 if key == "time" else 0),
                    f"{where} 的 {field} 超出可播放时间")
        if stops:
            last = stops[-1]
            require((row["page"], row["time"]) >= (last["page"], last["time"]),
                    f"{where} 应按页码和暂停时间递增，同一时刻允许连续观察")
        row["point"] = region(item.get("point"), where + " point", scene)
        if "start" in row:
            row["mark"] = region(item.get("mark", row["point"]), where + " mark", scene)
        else:
            require("mark" not in item, "圈画 mark 需要 cue 时刻")
        for key in ("go", "nudge"):
            if key in item:
                row[key] = text(item, key)
        lens = item.get("lens")
        fields(lens, "label box ring", where + " lens")
        box = region(lens.get("box"), where + " lens.box", scene, True)
        ring = lens.get("ring", 0)
        require(type(ring) in (int, float) and 0 <= ring < box[2] / 2, "放大镜 ring 半径无效")
        row["lens"] = dict(label=text(lens, "label"), box=box, ring=ring)
        if "compare" in item:
            ref = previous.get(text(item, "compare"))
            require(ref and ref["object"] == row["object"], "compare 必须引用同一物件之前的观察 ID")
            row["compare"] = ref["id"]
        previous[row["id"]] = row
        stops.append(row)
    return dict(labels=labels, stops=stops)
