"""Optional reader features. All manuscript fields are data, never code."""

import hashlib
import json
import math


def require(condition, error):
    if not condition:
        raise ValueError(error)


def playback(raw):
    require(isinstance(raw, dict) and set(raw) <= {
        "captions", "continuous", "staticPageMs", "quality", "fallbackCaptions"
    }, "playback 仅支持 captions、continuous、staticPageMs、quality、fallbackCaptions")
    result = {"captions": "line", "continuous": False, "staticPageMs": 4500, "quality": "auto", **raw}
    require(result["captions"] in ("line", "spoken", "off"), "captions 请选择 line、spoken 或 off")
    require(result["quality"] in ("auto", "lite"), "quality 请选择 auto 或 lite")
    require(type(result["continuous"]) is bool, "continuous 需要布尔值")
    require(type(result.get("fallbackCaptions", False)) is bool, "fallbackCaptions 需要布尔值")
    ms = result["staticPageMs"]
    require(type(ms) is int and 100 <= ms <= 3600000, "staticPageMs 应为 100 到 3600000 的整数")
    return result


def activity(data, load, label):
    require(isinstance(data, dict), label + " 的 activity 应为对象")
    kind = data.get("type")
    require(kind in ("sequence", "match", "assemble", "explore", "cause"), label + " 未知活动类型")

    def text(obj, key, required=False):
        value = obj.get(key, "")
        require(isinstance(value, str) and (value.strip() or not required), f"{label} 活动缺少可用的 {key}")
        return value.strip()

    def check_fields(obj, allowed):
        extra = set(obj) - allowed
        require(not extra, f"{label} 活动含未知参数 " + "、".join(sorted(extra)))

    check_fields(data, {"type", "title", "prompt", "retry", "success", "board", "ordered", "items"})
    out = {k: text(data, k, k == "title") for k in ("title", "prompt", "retry", "success")}
    out.update(type=kind, items=[], ordered=data.get("ordered", False))
    require(type(out["ordered"]) is bool and (kind == "assemble" or "ordered" not in data),
            label + " ordered 只适用于拼装活动，取布尔值")
    if "board" in data:
        out["board"] = load(text(data, "board", True))
    items = data.get("items")
    low = 1 if kind in ("explore", "assemble") else 2
    require(isinstance(items, list) and low <= len(items) <= 64, f"{label} 需要 {low} 到 64 个活动项")
    used, targets, boxes = set(), set(), []
    for raw in items:
        require(isinstance(raw, dict), label + " 活动项应为对象")
        check_fields(raw, {"id", "label", "target", "image", "after", "result", "hint", "box"})
        row = {k: text(raw, k, k in ("id", "label")) for k in ("id", "label", "target", "hint", "result")}
        ident = row["id"]
        require(ident not in used, label + " 活动项 ID 重复 " + ident)
        used.add(ident)
        if kind in ("match", "cause"):
            require(row["target"] and row["target"] not in targets, label + " 需要互不重复的 target")
            targets.add(row["target"])
        for k in ("image", "after"):
            if k in raw:
                row[k] = load(text(raw, k, True))
        if kind in ("explore", "cause"):
            require(row["result"] or "after" in row, label + " 需要 result 或 after 作为反馈")
        if kind in ("assemble", "explore"):
            box = raw.get("box")
            require(isinstance(box, list) and len(box) == 4 and
                    all(type(x) in (int, float) and math.isfinite(x) for x in box), label + " box 需要四个百分数")
            x, y, w, h = box
            require(min(x, y) >= 0 and min(w, h) > 0 and max(x + w, y + h) <= 100,
                    label + " box 超出 0–100 的画板范围")
            require(box not in boxes, label + " 两个点击区域完全重合")
            boxes.append(box)
            row["box"] = box
        out["items"].append(row)
    # Retain existing text-only revisions. Include actual embedded assets for
    # image exercises so replacing a file in place invalidates just this task.
    revision = hashlib.sha256(json.dumps(data, sort_keys=True).encode())
    for entry in [out, *out["items"]]:
        for key in ("board", "image", "after"):
            if key in entry:
                revision.update(hashlib.sha256(entry[key].encode("ascii")).digest())
    out["revision"] = revision.hexdigest()[:16]
    return out
