"""课件离线导出。可选的浏览器测试始终使用隔离配置与临时书稿。"""
import json
import os
import re
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1] / "plugins"


def scripts(name):
    plugin = "courseforge-" + name
    return ROOT / plugin / "skills" / plugin / "scripts"


BOOK = scripts("picture-book") / "build_book.py"
DECK = scripts("study-cards") / "build_deck.py"


class CourseForgeTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve() / "夏夜 小课堂"
        self.root.mkdir()
        self.deck = {
            "id": "summer", "title": "夏夜记忆卡", "sources": {"hidden-ref": "备课资料"},
            "blueprint": {"typeCounts": {"flip": 1, "choice": 1, "cloze": 1}},
            "cards": [
                {"id": "one", "type": "choice", "prompt": "枣树下有什么？",
                 "options": ["饭桌", "冰箱"], "correctOption": 0, "answer": "饭桌"},
                {"id": "two", "type": "cloze", "prompt": "小满看见了什么？", "answer": "星星"},
                {"id": "three", "type": "flip", "prompt": "小狗的颜色？", "answer": "黄色",
                 "explanation": "这是小黄狗。", "internalNote": "教师批注不外发"},
            ],
        }
        for card in self.deck["cards"]:
            card["sourceIds"] = ["hidden-ref"]
        self.book = {
            "id": "star", "title": "枣树下", "cover": "封面.jpg",
            "pages": [{"id": key, "title": f"第 {i} 页", "text": "夏夜的风", "image": "小 黄狗.png",
                       "alt": "一只小黄狗", "observationLabel": f"第 {i} 页看见了什么？"}
                      for i, key in enumerate(("constructor", "dog", "star"), 1)],
        }
        Image.new("RGB", (120, 90), "navy").save(self.root / "封面.jpg")
        Image.new("RGB", (120, 120), "gold").save(self.root / "小 黄狗.png")

    def build(self, script, data, ok=True):
        source = self.root / (script.stem + ".json")
        source.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8-sig")
        target = source.with_suffix(".html")
        result = subprocess.run([sys.executable, script, source, target], capture_output=True,
                                text=True, timeout=15)
        self.assertEqual(result.returncode == 0, ok, result.stderr)
        self.assertEqual(json.loads(source.read_text(encoding="utf-8-sig")), data)
        return target if ok else result.stderr

    def test_private_fields_and_markup_not_exported_as_html(self):
        self.deck["cards"][1]["prompt"] = "请照读 </script> & <b>文字</b>"
        html = self.build(DECK, self.deck).read_text(encoding="utf-8")
        for text in ("hidden-ref", "教师批注不外发", "备课资料", "typeCounts", "<b>文字</b>"):
            self.assertNotIn(text, html)
        raw = re.search(r'id="deck-data">(.*?)</script>', html).group(1)
        cards = json.loads(raw)["cards"]
        self.assertEqual(cards[1]["prompt"], self.deck["cards"][1]["prompt"])
        self.assertEqual(cards[2]["explanation"], "这是小黄狗。")
        self.assertEqual(cards[0]["correctOption"], 0)

    def test_outputs_cannot_replace_previous_edition(self):
        for script, source in [(BOOK, self.book), (DECK, self.deck)]:
            dest = self.build(script, source)
            before = dest.read_bytes()
            source["title"] = "修订版"
            self.assertIn("已存在", self.build(script, source, ok=False))
            self.assertEqual(dest.read_bytes(), before)

    def test_cover_metadata_is_explicit_and_non_executable(self):
        self.book["lang"] = 'en" hidden'
        self.assertIn("lang", self.build(BOOK, self.book, ok=False))
        self.book.update(lang="en-US", subtitle="A & B", intro="</script><b>test</b>",
                         authorDraft="PRIVATE_STAGE_NOTES")
        html = self.build(BOOK, self.book).read_text(encoding="utf-8")
        self.assertIn('<html lang="en-US">', html)
        self.assertIn("A & B", html)
        self.assertNotIn("</script><b>test</b>", html)
        self.assertNotIn("PRIVATE_STAGE_NOTES", html)

    def test_book_embeds_images_and_rejects_incomplete_sources(self):
        self.book["pages"][1]["id"] = "constructor"
        self.assertIn("重复", self.build(BOOK, self.book, ok=False))
        self.book["pages"][1]["id"] = "dog"
        self.book["pages"][1]["image"] = "missing.png"
        self.assertIn("missing.png", self.build(BOOK, self.book, ok=False))
        self.book["pages"][1]["image"] = "小 黄狗.png"
        html = self.build(BOOK, self.book).read_text(encoding="utf-8")
        self.assertIn("data:image/jpeg;base64,", html)
        self.assertIn("data:image/png;base64,", html)
        self.assertNotIn(str(self.root), html)

    def test_invalid_answers_and_duplicate_options(self):
        card = self.deck["cards"][0]
        card["correctOption"] = True
        self.assertIn("不匹配", self.build(DECK, self.deck, ok=False))
        card.update(correctOption=0, options=["a b", "a   b"], answer="a b")
        self.assertIn("不匹配", self.build(DECK, self.deck, ok=False))

    @unittest.skipUnless(os.environ.get("TEST_COURSEFORGE") == "1", "浏览器试读需要 Playwright 与 Chrome")
    def test_continuous_static_pages_fit_after_the_end_dialog(self):
        from playwright.sync_api import expect, sync_playwright

        self.book.update(lang="en", playback=dict(continuous=True, staticPageMs=320))
        book = self.build(BOOK, self.book)
        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel="chrome")
            tab = browser.new_page(offline=True, has_touch=True, is_mobile=True,
                                   viewport={"width": 320, "height": 568}, reduced_motion="no-preference")
            tab.set_default_timeout(8500)
            tab.goto(book.as_uri())
            tab.click(".start-series")
            tab.click(".reading-end .close-ending")
            expect(tab.locator(".page-status")).to_have_text("Page 3 / 3")
            self.assertEqual(tab.locator(".listen-review button").count(), 3)
            self.assertTrue(tab.locator(".reader-footer").evaluate("""footer=>
                [...footer.querySelectorAll('.page-status,.listen-review button')].every(node=>{
                  const box=node.getBoundingClientRect();
                  return box.width>0&&box.left>=0&&box.right<=innerWidth&&box.bottom<=innerHeight;
                })"""))
            tab.click(".listen-review button:first-child")
            tab.click(".reading-end .read-again")
            tab.wait_for_function("()=>CourseForgeBookMotion.read().active===1")
            tab.click(".listen-main")
            self.assertEqual(tab.evaluate("CourseForgeBookMotion.read().errors"), [])
            browser.close()

    @unittest.skipUnless(os.environ.get("TEST_COURSEFORGE") == "1", "浏览器试读需要 Playwright 与 Chrome")
    def test_exported_reader_and_deck_offline(self):
        from playwright.sync_api import expect, sync_playwright

        book = self.build(BOOK, self.book)
        deck = self.build(DECK, self.deck)
        subprocess.run([sys.executable, DECK.with_name("check_deck.py"), deck, "--channel", "chrome"],
                       check=True, timeout=150)
        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel="chrome")
            for width in (370, 1280):
                with self.subTest(width=width):
                    context = browser.new_context(offline=True, reduced_motion="reduce",
                                                  viewport={"width": width, "height": 800})
                    page = context.new_page()
                    page.set_default_timeout(6000)
                    errors = []
                    page.on("pageerror", lambda err: errors.append(str(err)))
                    page.on("request", lambda r: errors.append(r.url) if r.url.startswith(("http:", "https:")) else None)
                    page.goto(book.as_uri())
                    expect(page.locator(".page-status")).to_contain_text("封面")
                    page.locator(".listen-start").click()
                    expect(page.locator(".page-status")).to_contain_text("第 1–2 页" if width > 840 else "第 1 页")
                    # The paper and transcript are drawn. Notes must remain native editable text.
                    copyable = """e=>e.dispatchEvent(new Event('copy',{cancelable:true,bubbles:true}))"""
                    paper = page.locator(".sheet:visible .caption canvas").first
                    expect(paper).to_have_attribute("aria-label", self.book["pages"][0]["text"])
                    self.assertFalse(paper.evaluate(copyable))
                    self.assertEqual(paper.evaluate("e=>e.parentElement.textContent"), "")
                    page.locator(".open-text").click()
                    full = page.locator(".story-row canvas")
                    self.assertEqual(full.count(), len(self.book["pages"]))
                    self.assertFalse(full.first.evaluate(copyable))
                    self.assertEqual(full.first.evaluate("e=>getComputedStyle(e).userSelect"), "none")
                    page.locator(".close-drawer").click()
                    self.assertEqual(full.count(), 0)
                    page.locator(".extras-toggle").click()
                    notes = page.locator("textarea").first
                    expect(notes).to_have_value("")
                    notes.fill("星星")
                    self.assertTrue(notes.evaluate(copyable))
                    notes.press("ControlOrMeta+a")
                    self.assertEqual(notes.evaluate("e=>e.selectionEnd-e.selectionStart"), 2)
                    page.reload()
                    expect(page.locator(".page-status")).to_contain_text("封面")
                    page.locator(".listen-start").click()
                    page.locator(".extras-toggle").click()
                    expect(page.locator("textarea").first).to_have_value("星星")
                    page.get_by_role("button", name="收起陪读与观察").click()
                    page.locator(".open-pages").click()
                    page.locator(".thumbnail").last.click()
                    expect(page.locator(".page-status")).to_contain_text("第 3 页")
                    expect(page.locator(".next")).to_be_disabled()
                    page.click(".open-pages")
                    page.click(".reader-reset")
                    expect(page.locator(".page-status")).to_contain_text("封面")
                    answers = "CourseForgeBookReader.getState().responses"
                    self.assertEqual(page.evaluate(answers), {"constructor": "星星"})
                    page.click(".open-pages")
                    page.click(".ask-reset")
                    page.click(".keep-progress")
                    self.assertTrue(page.evaluate(answers))
                    page.click(".ask-reset")
                    page.click(".erase-progress")
                    page.reload()
                    self.assertEqual(page.evaluate(answers), {})
                    self.assertFalse(page.locator(".resume-book").is_visible())
                    self.assertFalse(errors)
                    context.close()
            browser.close()


if __name__ == "__main__":
    unittest.main()
