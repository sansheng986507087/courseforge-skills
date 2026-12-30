"""Check the offline, per-lesson boundary between the reader and revision deck."""
import importlib.util
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

from PIL import Image

ROOT = Path(__file__).resolve().parents[1] / "plugins"


def tool(skill, filename):
    key = "courseforge-" + skill
    path = ROOT / key / "skills" / key / "scripts" / filename
    spec = importlib.util.spec_from_file_location("local_" + skill, path)
    result = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(result)
    return result


builder = tool("picture-book", "build_book.py")
cards = tool("study-cards", "build_deck.py")


class Literacy(unittest.TestCase):
    def setUp(self):
        root = tempfile.TemporaryDirectory()
        self.addCleanup(root.cleanup)
        self.folder = Path(root.name)
        Image.new("RGB", (320, 240), "#cecbd7").save(self.folder / "page.png")
        self.source = self.folder / "book.json"
        self.base = dict(id="blue", title="小路", cover="page.png", coverHasTitle=True,
                         pages=[dict(id="p1", title="第一站", text="银行行长走在人行道上。",
                                     image="page.png", alt="人行道")])
        self.row = dict(char="行", word="银行", page=1, example="银行。", ruby=["yín", "háng", ""])

    def compile(self, items=None, **extra):
        data = {**self.base, **extra}
        if items is not None:
            data.update(literacy=dict(items=items))
        self.source.write_text(json.dumps(data), encoding="utf-8")
        return builder.read_book(self.source)

    def test_offline_subset_and_no_node_manual_ruby(self):
        with patch.object(shutil, "which", return_value=None):
            plain = builder.render(self.compile())
            self.assertNotIn("literacy-licenses", plain)
            book = self.compile([self.row])
            self.assertTrue(book["coverHasTitle"])
            self.assertEqual(list(book["literacy"]["glyphs"]), ["行"])
            self.assertEqual(book["literacy"]["items"][0]["pinyin"], "háng")
            self.assertEqual(book["pages"][0]["text"], self.base["pages"][0]["text"])
            html = builder.render(book)
            self.assertIn("ARPHIC PUBLIC LICENSE", html)
            self.assertRegex(html, r"\d{4}-\d{2}-\d{2} 由 CourseForge 按本课选字")
            self.assertIn("connect-src 'none'", html)
            self.assertNotIn("pinyin-pro.cjs", html)
            with self.assertRaisesRegex(ValueError, "Node.js"):
                self.compile(["行"])

    @unittest.skipUnless(shutil.which("node"), "自动注音需要 Node")
    def test_phrase_reading_and_explicit_polyphone(self):
        book = self.compile([dict(char="行", word="人行道", index=7)])
        row = book["literacy"]["items"][0]
        self.assertEqual([row["ruby"][i] for i in [1, 2, 7]], ["háng", "háng", "xíng"])
        self.assertEqual(row["pinyin"], "xíng")
        self.assertEqual(row["ruby"][-1], "")
        row = self.compile([dict(self.row, pinyin="háng", ruby=["yín", "xíng", ""])])
        self.assertEqual(row["literacy"]["items"][0]["ruby"][1], "háng")

    def test_reject_mismatches(self):
        for row in (dict(self.row, char="../"), dict(self.row, page=True),
                    dict(self.row, page=2), dict(self.row, word="花"), dict(self.row, index=0),
                    dict(self.row, ruby=["yín"]), dict(self.row, ruby=[2, "háng", ""]),
                    dict(self.row, pinyin="<script>"), dict(self.row, path="x")):
            with self.subTest(row=row), self.assertRaises(ValueError):
                self.compile([row])
        for items in ([], [self.row, self.row], ["鸟"]):
            with self.assertRaises(ValueError):
                self.compile(items)
        with self.assertRaises(ValueError):
            self.compile(coverHasTitle=1)

    def test_deck_limits_match_the_card_builder(self):
        # One emoji occupies two UTF-16 units in the browser.
        row = dict(self.row, example="行" + "🙂"*110, ruby=["háng"] + [""]*110)
        lesson = self.compile([row])["literacy"]
        with self.assertRaisesRegex(ValueError, "缩短 example"):
            builder.companion("literacy").deck_from_lesson(lesson)

    def test_deck_build_and_collision(self):
        self.compile([self.row])
        html = self.folder / "reader.html"
        deck = self.folder / "cards.json"
        cmd = [sys.executable, "-B", builder.__file__, str(self.source), str(html), "--deck-json", str(deck)]
        deck.write_text("original")
        self.assertNotEqual(subprocess.run(cmd, capture_output=True).returncode, 0)
        self.assertFalse(html.exists())
        self.assertEqual(deck.read_text(), "original")
        deck.unlink()
        subprocess.run(cmd, check=True, capture_output=True)
        obj = json.loads(deck.read_text(encoding="utf-8"))
        cards.validate(obj)
        self.assertEqual(obj["literacyId"], "blue")
        self.assertEqual(obj["cards"][0]["hanzi"], "行")
        self.assertNotIn("行", obj["cards"][0]["prompt"])
        self.assertNotIn("glyphs", obj)
        obj["cards"][0]["hanzi"] = "行长"
        with self.assertRaises(ValueError):
            cards.validate(obj)

    @unittest.skipUnless(os.environ.get("TEST_COURSEFORGE") == "1", "需要 Chrome 和 Playwright")
    def test_review_import_is_local_and_does_not_replace_other_progress(self):
        from playwright.sync_api import sync_playwright
        lesson = self.compile([self.row, dict(char="银", word="银行", example="银行。", ruby=["yín","háng",""])])
        obj = builder.companion("literacy").deck_from_lesson(lesson["literacy"])
        document = self.folder / "deck.html"
        document.write_text(cards.render(obj), encoding="utf-8")
        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel="chrome")
            page = browser.new_page(offline=True, viewport={"width": 375, "height": 740})
            page.set_default_timeout(3500)
            page.goto(document.as_uri())
            def upload(chars, key="blue"):
                payload = json.dumps(dict(version=1, id=key, review=chars)).encode()
                page.locator("#study-wrong-data").set_input_files(
                    {"name":"review.json", "mimeType":"application/json", "buffer":payload})
            upload(["行"], "other")
            page.wait_for_selector(".study-import p:text('不匹配')")
            upload(["雨"])
            page.wait_for_selector(".study-import p:text('超出')")
            upload([])
            page.wait_for_selector(".study-import p:text('没有错字')")
            upload(["银"])
            page.wait_for_selector("#study-prompt")
            self.assertIn("□行", page.locator("#study-prompt").inner_text())
            page.reload()
            page.wait_for_selector("#study-import")
            upload(["行"])
            page.wait_for_selector("#study-prompt")
            self.assertIn("银□", page.locator("#study-prompt").inner_text())
            state = page.evaluate("key=>JSON.parse(localStorage.getItem(key))",
                                  "courseforge-study-cards:v1:" + obj["id"])
            self.assertEqual(len(state), 2)
            browser.close()


if __name__ == "__main__":
    unittest.main()
