"""将 UTF-8 记忆卡数据导出为独立离线 HTML，使用 Python 3.10+ 标准库。"""

import argparse
from collections import Counter
import html
import json
import re
from pathlib import Path


ASSETS = Path(__file__).resolve().parents[1] / "assets"
ID = re.compile(r"[A-Za-z0-9][A-Za-z0-9_-]*")


def require_text(record, key, location, limit=None):
    value = record.get(key) if isinstance(record, dict) else None
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f"{location} 缺少有效的 {key}")
    if limit and len(value.encode("utf-16-le")) // 2 > limit:
        raise ValueError(f"{location}.{key} 最长 {limit} 字")
    return value


def check_id(record, location):
    value = require_text(record, "id", location)
    if not ID.fullmatch(value):
        raise ValueError(f"{location} 的 ID 无效")
    return value


def validate(deck):
    check_id(deck, "卡组")
    require_text(deck, "title", "卡组", 100)
    sources = deck.get("sources", {})
    if not isinstance(sources, dict) or not all(
        key.strip() and isinstance(label, str) and label.strip() for key, label in sources.items()
    ):
        raise ValueError("sources 应将资料编号映射到非空的来源说明")
    cards = deck.get("cards")
    if not isinstance(cards, list) or not 1 <= len(cards) <= 50:
        raise ValueError("卡组需要 1–50 张卡")
    ids = set()
    for number, card in enumerate(cards, start=1):
        location = f"第 {number} 张卡"
        card_id = check_id(card, location)
        if len(card_id) > 48:
            raise ValueError(f"{location} 的卡片 ID 超过 48 字符")
        if card_id in ids:
            raise ValueError(f"重复卡片 ID {card_id}")
        ids.add(card_id)
        kind = require_text(card, "type", location)
        require_text(card, "prompt", location, 220)
        answer = require_text(card, "answer", location, 450)
        if "explanation" in card:
            require_text(card, "explanation", location, 450)
        if kind not in ("flip", "choice", "cloze"):
            raise ValueError(f"{location} 的题型无效")
        refs = card.get("sourceIds", [])
        if (not isinstance(refs, list) or (sources and not refs)
                or any(not isinstance(ref, str) or ref not in sources for ref in refs)):
            raise ValueError(f"{card_id} 的 sourceIds 必须对应本组实际资料编号")
        if "options" not in card:
            if kind == "choice" or "correctOption" in card:
                raise ValueError(f"{location} 缺少候选项")
            continue
        options = card["options"]
        index = card.get("correctOption")
        if (kind == "flip" or not isinstance(options, list) or not 2 <= len(options) <= 4
                or not all(isinstance(s, str) and s.strip() and len(s.encode("utf-16-le")) <= 200 for s in options)
                or len({" ".join(s.split()) for s in options}) != len(options)
                or type(index) is not int or not 0 <= index < len(options) or answer != options[index]):
            raise ValueError(f"{location} 的候选项、正确索引与答案不匹配")
    if "literacyId" in deck:
        require_text(deck, "literacyId", "卡组", 240)
        chars = set()
        for card in cards:
            ch = require_text(card, "hanzi", "识字卡")
            if not re.fullmatch(r"[\u3400-\u4dbf\u4e00-\u9fff\U00020000-\U000323af]", ch):
                raise ValueError("识字卡的 hanzi 应为一个汉字")
            chars.add(ch)
        if len(chars) > 20:
            raise ValueError("一课最多关联 20 个生字")
    blueprint = deck.get("blueprint", {})
    if not isinstance(blueprint, dict):
        raise ValueError("blueprint 应是卡组蓝图对象")
    expected = blueprint.get("typeCounts")
    if expected is not None:
        if (not isinstance(expected, dict) or set(expected) - {"flip", "choice", "cloze"}
                or any(type(n) is not int or n < 0 for n in expected.values())):
            raise ValueError("typeCounts 应为三种题型的非负整数张数")
        actual = Counter(card["type"] for card in cards)
        if actual != Counter(expected):
            raise ValueError(f"题型配比偏离蓝图：计划 {dict(expected)}，实际 {dict(actual)}")


def render(deck):
    def asset(name):
        return (ASSETS / name).read_text(encoding="utf-8")

    # 只发布播放器实际使用的字段，保留原始 JSON 中的来源与备课备注。
    fields = ("id", "type", "prompt", "answer", "explanation", "options", "correctOption")
    student_deck = {
        "id": deck["id"],
        "title": deck["title"],
        "cards": [{key: card[key] for key in fields if key in card} for card in deck["cards"]],
    }
    if "literacyId" in deck:
        student_deck["literacyId"] = deck["literacyId"]
        for row, original in zip(student_deck["cards"], deck["cards"]):
            row["hanzi"] = original["hanzi"]
    data = json.dumps(student_deck, ensure_ascii=False, separators=(",", ":")).replace("<", r"\u003c")
    return f"""<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>{html.escape(deck['title'])} · 记忆卡</title>
<style>{asset('player.css')}\n{asset('standalone.css')}</style></head><body>
<div id="storage-status" role="status"></div><div id="root"></div>
<script type="application/json" id="deck-data">{data}</script>
<script type="text/plain" id="licenses">{asset('react-license.txt')}\n{asset('react.js.LEGAL.txt')}</script>
<script>{asset('react.js')}</script><script>{asset('player.js')}</script>
<script>{asset('mount.js')}</script></body></html>"""


def write_new(path: Path, document: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    # 独占创建，防止并行导出或软链接覆盖旧稿。写入失败时只清理本次新建的文件。
    try:
        output = path.open("x", encoding="utf-8")
    except FileExistsError as exc:
        raise ValueError(f"成品已存在，请换新文件名：{path}") from exc
    try:
        with output:
            output.write(document)
    except BaseException:
        path.unlink(missing_ok=True)
        raise


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    if args.output.suffix.lower() != ".html" or args.source.resolve() == args.output.resolve():
        parser.error("请指定独立的 .html 成品路径")
    try:
        deck = json.loads(args.source.read_text(encoding="utf-8-sig"))
        validate(deck)
        document = render(deck)
        write_new(args.output, document)
    except (OSError, ValueError) as exc:
        parser.exit(1, f"{exc}\n")
    print(args.output.resolve())


if __name__ == "__main__":
    main()
