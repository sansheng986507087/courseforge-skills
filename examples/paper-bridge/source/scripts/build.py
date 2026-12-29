"""Build an offline reader and an editable Word document from the same blocks."""
import argparse
import base64
import hashlib
import html
import json
import re
from decimal import Decimal
from pathlib import Path

ASSETS = Path(__file__).resolve().parents[1] / "assets"
esc = html.escape


def require(condition, message):
    if not condition:
        raise ValueError(message)


def text(value, label, limit=1500):
    require(isinstance(value, str) and 0 < len(value.strip()) <= limit,
            f"{label} 须为 1 至 {limit} 字的非空文本")
    require(not re.search(r"[\x00-\x08\x0b-\x1f\ud800-\udfff\ufffe\uffff]", value),
            f"{label} 含无法写入 Word 的字符")
    return value.strip()


def reject_constant(value):
    raise ValueError(f"JSON 不接受非有限数值 {value}")


def unique(pairs):
    obj = dict(pairs)
    require(len(obj) == len(pairs), "JSON 有重复字段，请核对")
    return obj


def normalize_blocks(blocks, answers=False):
    require(isinstance(blocks, list) and 1 <= len(blocks) <= 100, "blocks 和 answers 需要 1 至 100 个内容块")
    result = []
    field = 0
    for number, block in enumerate(blocks, 1):
        require(isinstance(block, dict), f"第 {number} 个内容块应为对象")
        kind = block.get("type")
        item = {"type": kind}
        if kind in ("heading", "paragraph", "equation", "callout"):
            item["text"] = text(block.get("text"), "text")
            if kind == "heading":
                level = block.get("level", 1)
                require(type(level) is int and 1 <= level <= 3, "heading 的 level 应为 1、2 或 3")
                item["level"] = level
            if kind == "callout":
                item["title"] = text(block.get("title"), "title", 80)
        elif kind == "list":
            cells = block.get("items")
            require(isinstance(cells, list) and 1 <= len(cells) <= 50, "list 需要 1 至 50 条 items")
            item["items"] = [text(cell, "items") for cell in cells]
        elif kind == "table":
            heads = block.get("headers")
            rows = block.get("rows")
            require(isinstance(heads, list) and 1 <= len(heads) <= 6, "每张表需要 1 至 6 列 headers")
            require(isinstance(rows, list) and 1 <= len(rows) <= 40, "每张表需要 1 至 40 行 rows")
            item["headers"] = [text(head, "headers", 50) for head in heads]
            widths = block.get("widths", [1] * len(heads))
            require(isinstance(widths, list) and len(widths) == len(heads) and
                    all(type(x) is int and 1 <= x <= 100 for x in widths), "widths 请为每列给出 1 至 100 的相对宽度")
            item["widths"] = widths
            item["rows"] = []
            for i, row in enumerate(rows, 1):
                require(isinstance(row, list) and len(row) == len(heads), f"表格第 {i} 行的列数与表头不一致")
                parsed = []
                for cell in row:
                    if cell is None:
                        require(not answers, "参考答案不能含空白作答格")
                        parsed.append({"field": field})
                        field += 1
                    else:
                        parsed.append(text(cell, "单元格", 600))
                item["rows"].append(parsed)
        elif kind == "grid":
            cells = block.get("cells")
            require(isinstance(cells, list) and 1 <= len(cells) <= 10 and
                    all(isinstance(line, str) and re.fullmatch("[01]{2,12}", line)
                        and len(line) == len(cells[0]) and len(line) % 2 == 0 for line in cells),
                    "grid 应含 1 至 10 行等长 0/1 字符串，列数为 2 至 12 之间的偶数")
            item["cells"] = cells
            item["label"] = text(block.get("label"), "grid.label", 180)
        else:
            raise ValueError(f"第 {number} 个内容块的 type 不受支持")
        result.append(item)
    return result


def compile_blocks(data):
    """Resolve authoring shortcuts once so the reader and Word use identical blocks."""
    recipe = data.get("recipe")
    require("recipe" not in data or recipe in ("lecture", "lesson-plan", "lab-report", "notes"),
            "recipe 应是 lecture、lesson-plan、lab-report 或 notes")
    blocks = data.get("blocks")
    require(isinstance(blocks, list) and 1 <= len(blocks) <= 100, "blocks 需要 1 至 100 个内容块")
    source_answers = data.get("answers", [])
    require(isinstance(source_answers, list) and len(source_answers) <= 100 and
            ("answers" not in data or source_answers), "answers 需要 1 至 100 个内容块")
    main, extra, questions, solutions = [], [], {}, {}
    observed = set()
    minutes = 0
    for index, block in enumerate(blocks, 1):
        require(isinstance(block, dict), f"第 {index} 个内容块应为对象")
        kind = block.get("type")
        require(isinstance(kind, str), f"第 {index} 个内容块需要 type")
        observed.add(kind)
        if kind == "schedule":
            steps = block.get("steps")
            require(isinstance(steps, list) and 1 <= len(steps) <= 40, "schedule 需要 1 至 40 步")
            rows = []
            for i, step in enumerate(steps, 1):
                require(isinstance(step, dict) and type(step.get("minutes")) is int
                        and 1 <= step["minutes"] <= 600, f"活动 {i} 的 minutes 应为正整数，最多 600")
                minutes += step["minutes"]
                rows.append([str(step["minutes"])] +
                            [text(step.get(k), f"活动 {i} 的 {k}", 600)
                             for k in ("teacher", "student", "evidence")])
            main.append({"type": "table", "headers": ["分钟", "教师组织", "学生行动", "可观察的成果"],
                         "widths": [1, 3, 3, 3], "rows": rows})
        elif kind in ("worked", "misconception"):
            parts = ([("problem", "问题"), ("reasoning", "推理过程"), ("check", "怎样核验")]
                     if kind == "worked" else
                     [("error", "易错判断"), ("cause", "出错原因"), ("repair", "修正方法")])
            items = [f"{label}　{text(block.get(key), key, 600)}" for key, label in parts]
            main.append({"type": "list", "items": items})
        elif kind == "question":
            key = text(block.get("id"), "question.id", 64)
            require(key not in questions, f"重复题号 {key}")
            require("answer" not in block and "solution" not in block,
                    "请把答案放进 answers 的 solution，不要写入学生题目")
            number = len(questions) + 1
            questions[key] = number
            main.append({"type": "table", "headers": [f"第 {number} 题", "我的作答"],
                         "widths": [2, 3], "rows": [[text(block.get("text"), "题干", 600), None]]})
        else:
            if kind == "table" and isinstance(block.get("rows"), list) and any(
                    isinstance(row, list) and None in row for row in block["rows"]):
                observed.add("writable-table")
                if recipe == "lab-report":
                    heads = block.get("headers")
                    require(isinstance(heads, list) and len(heads) >= 2,
                            "观察表至少需要两列，区分观察条件与记录")
                    names = [text(h, "观察表表头", 50) for h in heads]
                    require(len(set(names)) == len(names), "观察表表头请区分条件或单位，不能重名")
            main.append(block)
    required = {"lecture": ("worked", "讲义需要一次 worked 推理示范"),
                "lesson-plan": ("schedule", "教案需要 schedule 课堂活动"),
                "lab-report": ("writable-table", "观察单需要含 null 作答格的记录表"),
                "notes": ("misconception", "复习笔记需要 misconception 辨误")}
    if recipe:
        key, notice = required[recipe]
        require(key in observed, notice)
    if minutes or "expectedMinutes" in data:
        require(minutes > 0 and type(data.get("expectedMinutes")) is int and minutes == data["expectedMinutes"],
                f"请核对 expectedMinutes，所有活动合计 {minutes} 分钟")
    for index, block in enumerate(source_answers, 1):
        require(isinstance(block, dict), f"答案第 {index} 块应为对象")
        if block.get("type") != "solution":
            extra.append(block)
            continue
        key = text(block.get("for"), "solution.for", 64)
        require(key in questions, f"答案找不到题目 {key}")
        require(key not in solutions, f"题目 {key} 有重复答案")
        solutions[key] = {"type": "callout", "title": f"第 {questions[key]} 题",
                          "text": text(block.get("text"), "答案与理由")}
    for key in questions:
        require(key in solutions, f"题目 {key} 缺少对应的 solution")
    answers = [solutions[key] for key in questions] + extra
    return main, answers


def normalize(data, *, student=False):
    require(isinstance(data, dict), "原稿须为 JSON 对象")
    model = {k: text(data.get(k), k, n) for k, n in (
        ("id", 72), ("title", 100), ("audience", 60), ("goal", 300))}
    require(re.fullmatch(r"[a-z][a-z0-9_-]*", model["id"]), "id 请用小写英文字母开头，可含数字、下划线和短横线")
    blocks, answers = compile_blocks(data)
    model["blocks"] = normalize_blocks(blocks)
    checked = normalize_blocks(answers, answers=True) if answers else []
    model["answers"] = [] if student else checked
    if data.get("recipe"):
        model["recipe"] = data["recipe"]
    if "expectedMinutes" in data:
        model["expectedMinutes"] = data["expectedMinutes"]
    return model


def summary(model):
    names = {"lecture": "讲义", "lesson-plan": "教案", "lab-report": "观察单", "notes": "复习笔记"}
    fields = sum(isinstance(cell, dict) for block in model["blocks"]
                 for row in block.get("rows", []) for cell in row)
    result = (f"知识文档 · {names.get(model.get('recipe'), '通用')}，{len(model['blocks'])} 个正文块，"
              f"{fields} 个填写格，{len(model['answers'])} 个答案块")
    return result + (f"，共 {model['expectedMinutes']} 分钟" if "expectedMinutes" in model else "")


def render_table(block):
    headers = block["headers"]
    cols = "".join(f'<col style="width:{100*w/sum(block["widths"]):.4f}%">' for w in block["widths"])
    head = "".join(f'<th scope="col">{esc(h)}</th>' for h in headers)
    body = []
    for i, row in enumerate(block["rows"], 1):
        cells = []
        for label, value in zip(headers, row):
            name = esc(label)
            if isinstance(value, dict):
                field = value["field"]
                context = esc(row[0]) + "，" if isinstance(row[0], str) else ""
                content = (f'<textarea aria-label="第 {i} 行，{context}{name}" data-field="{field}" maxlength="300" '
                           'rows="2" placeholder="点击填写"></textarea><span class="printed"></span>')
            else:
                content = esc(value)
            cells.append(f'<td data-label="{name}">{content}</td>')
        body.append("<tr>" + "".join(cells) + "</tr>")
    return (f'<table><colgroup>{cols}</colgroup><thead><tr>{head}</tr></thead><tbody>'
            + "".join(body) + "</tbody></table>")


def render(blocks):
    result = []
    for block in blocks:
        kind = block["type"]
        words = esc(block.get("text", ""))
        if kind == "heading":
            level = block["level"] + 1
            line = f"<h{level}>{words}</h{level}>"
        elif kind in ("paragraph", "equation"):
            line = f'<p class="{kind}">{words}</p>'
        elif kind == "callout":
            line = f'<aside><strong>{esc(block["title"])}</strong><p>{words}</p></aside>'
        elif kind == "list":
            line = "<ol>" + "".join(f"<li>{esc(t)}</li>" for t in block["items"]) + "</ol>"
        elif kind == "table":
            line = render_table(block)
        else:
            lines = block["cells"]
            label = esc(block["label"])
            tiles = "".join(f'<i class="tile t{n}"></i>' for n in "".join(lines))
            line = (f'<figure><div class="grid" style="--cols:{len(lines[0])}" role="img" aria-label="{label}">'
                    + tiles + f'</div><figcaption>{label}</figcaption></figure>')
        result.append(line)
    return "\n".join(result)


def build(data, *, student=False):
    from word import package
    model = normalize(data, student=student)
    fingerprint = hashlib.sha256(json.dumps(model, sort_keys=True).encode()).hexdigest()[:16]
    file_name = re.sub(r'[<>:"/\\|?*\s]', "_", model["title"])[:64]
    document = base64.b64encode(package(model)).decode("ascii")
    fragments = {
        "KEY": model["id"] + "-" + fingerprint,
        "TITLE": esc(model["title"]),
        "AUDIENCE": esc(model["audience"]),
        "GOAL": esc(model["goal"]),
        "NAME": esc(file_name),
        "CONTENT": render(model["blocks"]),
        "ANSWERS": render(model["answers"]),
        "HIDDEN": "" if model["answers"] else "hidden",
        "WORD": document,
        "STYLE": (ASSETS / "reader.css").read_text(encoding="utf-8"),
        "SCRIPT": (ASSETS / "reader.js").read_text(encoding="utf-8"),
    }
    template = (ASSETS / "page.html").read_text(encoding="utf-8")
    return re.sub(r"@@([A-Z]+)@@", lambda m: fragments[m[1]], template)


def main():
    parser = argparse.ArgumentParser(description="将知识文档原稿排成离线阅读页，内含可编辑 Word")
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path, nargs="?")
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument("--check", action="store_true", help="只检查原稿，不渲染、不创建文件")
    modes.add_argument("--student", action="store_true", help="从阅读页和 Word 移除独立答案区")
    args = parser.parse_args()
    if args.check and args.output is not None:
        parser.error("--check 不接受输出路径")
    if not args.check and (args.output is None or args.output.suffix.lower() != ".html"):
        parser.error("请指定新的 .html 输出路径")
    try:
        data = json.loads(args.source.read_text(encoding="utf-8-sig"), parse_float=Decimal,
                          object_pairs_hook=unique, parse_constant=reject_constant)
        if args.check:
            print("校验通过，" + summary(normalize(data)) + "。排版与 Word 导出未实测。")
            return
        page = build(data, student=args.student).encode("utf-8")
        args.output.parent.mkdir(exist_ok=True, parents=True)
        with args.output.open("xb") as out:
            out.write(page)
    except RecursionError:
        parser.error("JSON 嵌套层级过深，请简化原稿")
    except FileExistsError:
        parser.error("输出文件已经存在，请另取文件名")
    except ArithmeticError:
        parser.error("数值超出可处理范围，请核对原稿精度与单位")
    except (OSError, ValueError) as exc:
        parser.error(str(exc))


if __name__ == "__main__":
    main()
