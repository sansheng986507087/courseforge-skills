"""Build an offline reader and an editable Word document from the same blocks."""
import argparse
import base64
import hashlib
import html
import json
import re
from pathlib import Path

from word import package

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


def normalize(data):
    require(isinstance(data, dict), "原稿须为 JSON 对象")
    model = {k: text(data.get(k), k, n) for k, n in (
        ("id", 72), ("title", 100), ("audience", 60), ("goal", 300))}
    require(re.fullmatch(r"[a-z][a-z0-9_-]*", model["id"]), "id 请用小写英文字母开头，可含数字、下划线和短横线")
    model["blocks"] = normalize_blocks(data.get("blocks"))
    model["answers"] = normalize_blocks(data["answers"], answers=True) if "answers" in data else []
    return model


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
                content = (f'<textarea aria-label="第 {i} 行，{name}" data-field="{field}" maxlength="300" '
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


def build(data):
    model = normalize(data)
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
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    try:
        require(args.output.suffix.lower() == ".html", "输出须为新的 .html 文件")
        data = json.loads(args.source.read_text(encoding="utf-8-sig"), object_pairs_hook=unique)
        page = build(data).encode("utf-8")
        args.output.parent.mkdir(exist_ok=True, parents=True)
        with args.output.open("xb") as out:
            out.write(page)
    except FileExistsError:
        parser.error("输出文件已经存在，请另取文件名")
    except (OSError, ValueError) as exc:
        parser.error(str(exc))


if __name__ == "__main__":
    main()
