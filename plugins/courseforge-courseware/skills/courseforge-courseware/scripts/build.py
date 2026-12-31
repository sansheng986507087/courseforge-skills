"""Compile one offline work. Only trusted templates in this skill contain code."""
import argparse
import base64
import hashlib
import html
import importlib.util
import json
import re
import sys
from functools import lru_cache
from pathlib import Path

ASSETS = Path(__file__).resolve().parents[1] / "assets"


def unique_fields(pairs):
    record = {}
    for key, value in pairs:
        if key in record:
            raise ValueError(f"重复字段 {key}")
        record[key] = value
    return record


def reject_constant(token):
    raise ValueError(f"不支持非有限数值 {token}")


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
        if re.search(r"[\ud800-\udfff]", value):
            raise ValueError(f"{key} 含不完整的 Unicode 字符")
        if any(ord(char) < 32 for char in value):
            raise ValueError(f"{key} 请使用单行文本")
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_-]*", spec["id"]):
        raise ValueError("id 请用英文字母或数字开头，可附加短横线与下划线")


# Each triple is [minimum, opening value, maximum], in whole units.
MODELS = {
    "shear": {"base": (2, 12), "height": (1, 8), "shift": (0, 10)},
    "steps": {"count": (1, 12), "stride": (1, 10)},
}


@lru_cache(maxsize=4)
def lesson_module(name):
    # Only these fixed, bundled lesson builders are executable.
    path = Path(__file__).with_name(name + ".py")
    loader = importlib.util.spec_from_file_location("_courseforge_" + name, path)
    module = importlib.util.module_from_spec(loader)
    loader.loader.exec_module(module)
    return module


def lab(spec):
    key = spec.get("model") if isinstance(spec, dict) else None
    return lesson_module(key) if key in ("mathlab", "sciencelab", "leverlab", "guidedlab") else None


def validate(spec):
    module = lab(spec)
    if module:
        return module.validate(spec)
    fields(spec, ("id", "title", "lead", "model", "ranges"), ("grade", "investigation"))
    spec.setdefault("grade", "数学实验室")
    validate_text(spec, {"id": 80, "title": 26, "lead": 70, "grade": 20})
    model = spec["model"]
    if not isinstance(model, str) or model not in MODELS:
        raise ValueError("model 可选 " + "、".join([*MODELS, "mathlab", "sciencelab", "leverlab", "guidedlab"]))
    ranges = spec["ranges"]
    fields(ranges, MODELS[model])
    for key, (low, high) in MODELS[model].items():
        values = ranges[key]
        if (not isinstance(values, list) or len(values) != 3
                or not all(type(n) is int and low <= n <= high for n in values)
                or not values[0] <= values[1] <= values[2] or values[0] == values[2]):
            raise ValueError(f"{key} 需要 [最小值, 初值, 最大值]，在 {low} 到 {high} 之间，且可调")
    if model == "shear" and ranges["shift"][2] > ranges["base"][0]:
        raise ValueError("单次剪拼要求最大偏移不超过最小底长")

    if "investigation" in spec:
        plan = spec["investigation"]
        fields(plan, ("change", "to", "expect", "reflect"))
        key, to = plan["change"], plan["to"]
        if not isinstance(key, str) or key not in ranges:
            raise ValueError("investigation.change 请指定本模型的一个参数")
        low, start, high = ranges[key]
        if type(to) is not int or not low <= to <= high or to == start:
            raise ValueError(f"investigation.to 请用 {low} 至 {high} 内不同于初值的整数")
        before, after = comparison(spec)
        relation = "same" if before == after else "more" if after > before else "less"
        if plan["expect"] != relation:
            raise ValueError(f"预期与模型不符，结果从 {before} 到 {after}，expect 应为 {relation}")
        validate_text({"id": spec["id"], "reflect": plan["reflect"]}, {"reflect": 70})


def measure(model, state):
    if model == "steps":
        return state["count"] * state["stride"]
    if model == "shear":
        return state["base"] * state["height"]
    raise ValueError("缺少该模型的读数算法")


def comparison(spec):
    opening = {k: v[1] for k, v in spec["ranges"].items()}
    plan = spec.get("investigation")
    changed = {**opening, plan["change"]: plan["to"]} if plan else opening
    return measure(spec["model"], opening), measure(spec["model"], changed)


def summary(spec):
    module = lab(spec)
    if module:
        return module.summary(spec)
    before, after = comparison(spec)
    model = spec["model"]
    label, unit = ("等长路段", "米") if model == "steps" else ("平行四边形剪拼", "平方厘米")
    result = f"{label}（{model}），{len(spec['ranges'])} 个参数，初始读数 {before} {unit}"
    if "investigation" in spec:
        plan = spec["investigation"]
        names = {"count": ("段数", "段"), "stride": ("每段长度", "m"),
                 "base": ("底长", "cm"), "height": ("高", "cm"), "shift": ("上边右移距离", "cm")}
        key = plan["change"]
        name, input_unit = names[key]
        result += f"，只把{name}（{key}）调至 {plan['to']} {input_unit} 后为 {after} {unit}"
    return result


def asset(name):
    return (ASSETS / name).read_text(encoding="utf-8")


def render(spec, work_dir=None):
    validate(spec)
    module = lab(spec)
    if module:
        if spec["model"] in ("leverlab", "guidedlab"):
            return module.render(spec, work_dir)
        return module.render(spec)
    data = json.dumps(spec, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    data = data.replace("<", "\\u003c").replace(">", "\\u003e").replace("&", "\\u0026")
    code = asset(spec["model"] + ".js") + "\n" + asset("runtime.js")
    digest = base64.b64encode(hashlib.sha256(code.encode("utf-8")).digest()).decode("ascii")
    slots = {
        "TITLE": html.escape(spec["title"]),
        "DATA": data,
        "DIGEST": digest,
        "CSS": asset("style.css"),
        "CODE": code,
    }
    return re.sub(r"\{\{([A-Z]+)\}\}", lambda match: slots[match[1]], asset("index.html"))


def check_lesson_paths(work, output):
    skill = Path(__file__).resolve().parents[1]
    plugin = skill.parent.parent
    if skill.parent.name != "skills" or not (plugin / ".codex-plugin/plugin.json").is_file():
        plugin = skill
    for path in (work, output):
        if path is not None and path.resolve().is_relative_to(plugin):
            raise ValueError("实验原稿和成品请存入插件或技能目录之外的作品目录")


def main():
    parser = argparse.ArgumentParser(description="将数学或科学实验原稿构建为单文件动态课件")
    parser.add_argument("work", type=Path, help="UTF-8 JSON 原稿")
    parser.add_argument("output", type=Path, nargs="?", help="新的 .html 文件")
    parser.add_argument("--check", action="store_true", help="只校验原稿，不读模板或写入文件")
    options = parser.parse_args()
    if options.check and options.output is not None:
        parser.error("--check 不接受输出路径")
    if not options.check and options.output is None:
        parser.error("请指定输出路径，或使用 --check 只校验原稿")
    try:
        spec = json.loads(options.work.read_text(encoding="utf-8-sig"),
                          object_pairs_hook=unique_fields, parse_constant=reject_constant)
        if isinstance(spec, dict) and spec.get("model") == "guidedlab":
            check_lesson_paths(options.work, options.output)
        if options.check:
            validate(spec)
            print("校验通过，" + summary(spec) + "。画面和操作未实测。")
            return
        if options.output.suffix.lower() != ".html":
            raise ValueError("请使用 .html 扩展名")
        payload = render(spec, options.work.parent).encode("utf-8")
        options.output.parent.mkdir(parents=True, exist_ok=True)
        with options.output.open("xb") as stream:
            stream.write(payload)
    except FileExistsError:
        parser.error("目标已存在，请更换文件名")
    except (ValueError, OSError, RecursionError) as error:
        parser.error(str(error))
    print(f"已生成 {options.output.name}")


if __name__ == "__main__":
    sys.dont_write_bytecode = True
    main()
