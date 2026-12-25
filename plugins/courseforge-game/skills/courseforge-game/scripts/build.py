"""Compile one offline work. Only trusted templates in this skill contain code."""
import argparse
import base64
import hashlib
import html
import json
import re
from pathlib import Path

ASSETS = Path(__file__).resolve().parents[1] / "assets"


def fields(record, required, optional=()):
    if not isinstance(record, dict):
        raise ValueError("需要 JSON 对象")
    missing = set(required) - record.keys()
    extra = record.keys() - set(required) - set(optional)
    if missing:
        raise ValueError("缺少字段 " + ", ".join(sorted(missing)))
    if extra:
        raise ValueError("不支持的字段 " + ", ".join(sorted(extra)))


def validate_text(spec, limits):
    for key, limit in limits.items():
        value = spec[key]
        if not isinstance(value, str) or not value.strip() or len(value) > limit:
            raise ValueError(f"{key} 请填写 1 至 {limit} 个字符")
        if any(ord(char) < 32 for char in value):
            raise ValueError(f"{key} 请使用单行文本")
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_-]*", spec["id"]):
        raise ValueError("id 请用英文字母或数字开头，可附加短横线与下划线")


def possible(lengths, target):
    sums = {0}
    for length in lengths:
        sums.update({n + length for n in sums if n + length <= target})
    return target in sums


def validate(spec):
    fields(spec, ("id", "title", "lead", "levels"), ("theme", "win"))
    spec.setdefault("theme", "mosaic")
    spec.setdefault("win", "每段都刚刚好！")
    validate_text(spec, {"id": 80, "title": 22, "lead": 45, "win": 32})
    if spec["theme"] not in ("river", "mosaic"):
        raise ValueError("theme 可选 river 或 mosaic")
    levels = spec["levels"]
    if not isinstance(levels, list) or not 1 <= len(levels) <= 12:
        raise ValueError("levels 需要 1 至 12 关")
    for i, level in enumerate(levels, 1):
        fields(level, ("target", "pieces"))
        target, pieces = level["target"], level["pieces"]
        if type(target) is not int or not 2 <= target <= 12:
            raise ValueError(f"第 {i} 关 target 应为 2 至 12 的整数")
        if (not isinstance(pieces, list) or not 2 <= len(pieces) <= 6
                or not all(type(n) is int and 1 <= n < target for n in pieces)):
            raise ValueError(f"第 {i} 关 pieces 需要 2 至 6 个正整数，各自小于目标")
        if not possible(pieces, target):
            raise ValueError(f"第 {i} 关无解，每件只能使用一次")


def asset(name):
    return (ASSETS / name).read_text(encoding="utf-8")


def render(spec):
    validate(spec)
    data = json.dumps(spec, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    data = data.replace("<", "\\u003c").replace(">", "\\u003e").replace("&", "\\u0026")
    code = asset("runtime.js")
    digest = base64.b64encode(hashlib.sha256(code.encode("utf-8")).digest()).decode("ascii")
    slots = {
        "TITLE": html.escape(spec["title"]),
        "DATA": data,
        "DIGEST": digest,
        "CSS": asset("style.css"),
        "CODE": code,
        "SCENE": asset(spec["theme"] + ".svg"),
    }
    return re.sub(r"\{\{([A-Z]+)\}\}", lambda match: slots[match[1]], asset("index.html"))


def main():
    parser = argparse.ArgumentParser(description="将拼接游戏原稿构建为可离线玩的单文件 HTML")
    parser.add_argument("work", type=Path, help="UTF-8 JSON 原稿")
    parser.add_argument("output", type=Path, help="新的 .html 文件")
    options = parser.parse_args()
    try:
        if options.output.suffix.lower() != ".html":
            raise ValueError("请使用 .html 扩展名")
        spec = json.loads(options.work.read_text(encoding="utf-8-sig"))
        payload = render(spec).encode("utf-8")
        options.output.parent.mkdir(parents=True, exist_ok=True)
        with options.output.open("xb") as stream:
            stream.write(payload)
    except FileExistsError:
        parser.error("目标已存在，请更换文件名")
    except (ValueError, OSError, RecursionError) as error:
        parser.error(str(error))
    print(f"已生成 {options.output.name}")


if __name__ == "__main__":
    main()
