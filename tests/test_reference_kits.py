"""Offline chart and Word kits. Set TEST_COURSEFORGE=1 to run browser checks."""
import base64
import json
import os
import re
import subprocess
import sys
import tempfile
import unittest
import xml.etree.ElementTree as ET
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
CHART = "courseforge-data-chart"
DOC = "courseforge-document"
WORD_NS = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"


def kit(name):
    return ROOT / "plugins" / name / "skills" / name


def example(kind, *, parse_float=float):
    """Complete the guide's single row or block in memory for the CLI and rule checks."""
    name = "courseforge-" + kind.removeprefix("courseforge-")
    if name not in (CHART, DOC):
        raise ValueError(kind)
    guide = (kit(name) / "references" / "authoring.md").read_text(encoding="utf-8")
    raw = re.search(r"\x60{3}json\n(.*?)\n\x60{3}", guide, re.S)[1]
    fragment = json.loads(raw, parse_float=parse_float)
    common = dict(id="test", title="T", audience="A")
    if name == CHART:
        return dict(common, measure="M", unit="U", digits=1, itemName="项",
                    source="S", period="P", method="F",
                    rows=[fragment, dict(fragment, label="B", value=parse_float("2.5")),
                          dict(fragment, label="C", group="组二", value=None)])
    return dict(common, goal="G",
                blocks=[dict(type="heading", text="H"), dict(type="paragraph", text="P"), fragment],
                answers=[dict(type="paragraph", text="A"), dict(type="equation", text="1 + 1 = 2")])


def read_word(raw):
    with ZipFile(BytesIO(raw)) as z:
        if z.testzip():
            raise AssertionError("Word 包校验失败")
        documents = {name: ET.fromstring(z.read(name)) for name in z.namelist()}
        return documents["word/document.xml"]


def words(tree):
    return "".join(n.text or "" for n in tree.iter(WORD_NS + "t"))


class Fixture(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.tmp = Path(tmp.name)

    def build(self, name, model, output="lesson.html", error=False):
        file = self.tmp / "work.json"
        file.write_text(json.dumps(model, ensure_ascii=False, allow_nan=False), encoding="utf-8")
        dest = self.tmp / output
        run = subprocess.run([sys.executable, "-B", "-X", "utf8", str(kit(name) / "scripts/build.py"),
                              str(file), str(dest)], cwd=self.tmp, capture_output=True, timeout=20)
        if error:
            self.assertNotEqual(run.returncode, 0)
            self.assertNotIn(b"Traceback", run.stderr)
        else:
            self.assertEqual(run.returncode, 0, run.stderr.decode("utf-8", errors="replace"))
            self.assertTrue(dest.is_file())
        return dest


class BuildTests(Fixture):
    def test_guides_reproduce_without_overwrite(self):
        for name in (CHART, DOC):
            with self.subTest(name=name):
                data = example(name)
                a = self.build(name, data, name+".html")
                original = a.read_bytes()
                b = self.build(name, data, name+"-copy.html")
                self.assertEqual(original, b.read_bytes())
                self.assertIn(b"default-src 'none'", original)
                self.assertNotRegex(original, rb'<(?:script|link|img)\s[^>]*(?:src|href)="https?://')
                self.build(name, dict(data, title="另一个标题"), a.name, error=True)
                self.assertEqual(a.read_bytes(), original)

    def test_round_after_summing_clips_and_auto_group(self):
        data = example(CHART)
        data.update(unit="秒", digits=2, rows=[
            {"label": "A", "clips": [{"frames": 1, "rate": 3}]*3},
            {"label": "B", "clips": [{"frames": 1, "rate": 8}]},
            {"label": "C", "clips": [{"frames": 1, "rate": 10}]*10},
        ])
        page = self.build(CHART, data).read_text(encoding="utf-8")
        rows = json.loads(re.search(r'id="model">(.*?)</script>', page, re.S)[1])["rows"]
        self.assertEqual([r["ticks"] for r in rows], [100,13,100])
        self.assertEqual([r["group"] for r in rows], ["3 段录音","1 段录音","10 段录音"])

    def test_invalid_measurements_and_malformed_tables(self):
        base = example(CHART)
        for value in [-1, False, "12", None]:
            with self.subTest(value=value):
                data = dict(base, rows=[dict(row, value=value) for row in base["rows"]])
                self.assertFalse(self.build(CHART, data, error=True).exists())
        rows = [{"label":"甲","clips":[{"frames":1,"rate":0}]},
                {"label":"乙","clips":[{"frames":1,"rate":1}]}]
        self.assertFalse(self.build(CHART,dict(base,unit="秒",rows=rows),error=True).exists())
        for block in ({"type":"grid","cells":["10","0010"],"label":"对折"},
                      {"type":"table","headers":["A","B"],"rows":[[None]]},
                      {"type":"heading","level":4,"text":"标题"}):
            bad = dict(example(DOC), blocks=[block])
            self.assertFalse(self.build(DOC, bad, error=True).exists())
        bad = dict(example(DOC), answers=[{"type":"table","headers":["A"],"rows":[[None]]}])
        self.assertFalse(self.build(DOC, bad, error=True).exists())

    def test_native_document_and_literal_text(self):
        title = "A & B </script><b>练习</b> @@STYLE@@"
        chart = self.build(CHART,dict(example(CHART),title=title),"chart.html").read_text(encoding="utf-8")
        self.assertNotIn(title,chart)
        self.assertEqual(json.loads(re.search(r'id="model">(.*?)</script>',chart,re.S)[1])["title"],title)
        doc = example(DOC)
        doc.update(title=title)
        doc["blocks"].extend([{"type":"list","items":["看题","验算"]},
                              {"type":"callout","title":"检查","text":"写出单位"},
                              {"type":"grid","cells":["1001"],"label":"中线"}])
        page = self.build(DOC,doc).read_text(encoding="utf-8")
        self.assertNotIn(title,page)
        raw = base64.b64decode(re.search(r'wordprocessingml.document;base64,([^"]+)', page)[1], validate=True)
        with ZipFile(BytesIO(raw)) as z:
            self.assertEqual({x.date_time for x in z.infolist()}, {(2024,1,1,0,0,0)})
        tree = read_word(raw)
        self.assertIn(title, words(tree))
        self.assertIn("参考答案", words(tree))
        self.assertEqual(len(list(tree.iter(WORD_NS+"tbl"))), 2)
        self.assertTrue(list(tree.iter(WORD_NS+"numPr")))
        self.assertTrue(list(tree.iter(WORD_NS+"pageBreakBefore")))
        self.assertFalse(list(tree.iter(WORD_NS+"drawing")))


@unittest.skipUnless(os.environ.get("TEST_COURSEFORGE") == "1", "设置 TEST_COURSEFORGE=1 启用浏览器实测")
class BrowserTests(Fixture):
    @classmethod
    def setUpClass(cls):
        from playwright.sync_api import sync_playwright
        cls.engine = sync_playwright().start()
        cls.addClassCleanup(cls.engine.stop)

    def exercise(self, path, run):
        for name in ("chromium", "webkit"):
            with self.subTest(browser=name):
                browser = getattr(self.engine, name).launch()
                try:
                    context = browser.new_context(offline=True,has_touch=True,accept_downloads=True,
                                                  viewport={"width":320,"height":720})
                    page = context.new_page()
                    page.set_default_timeout(6000)
                    errors = []
                    page.on("pageerror", lambda error: errors.append(str(error)))
                    page.on("console", lambda msg: errors.append(msg.text) if msg.type == "error" else None)
                    page.goto(path.as_uri())
                    self.assertLessEqual(page.evaluate("document.body.scrollWidth"),320)
                    run(page)
                    page.set_viewport_size({"width":1160,"height":790})
                    self.assertLessEqual(page.evaluate("document.body.scrollWidth"),1160)
                    self.assertFalse(errors)
                finally:
                    browser.close()

    def test_chart_selection_filter_table_reset(self):
        model = example(CHART)
        model["rows"].extend([{"label":"D","group":"组一","value":2.5},
                              {"label":"E","group":"组一","value":0}])
        def run(page):
            at = page.locator
            at(".bar").nth(0).tap()
            self.assertEqual(at("#feedback").get_attribute("data-state"),"try")
            at(".bar").nth(1).press("Enter")
            self.assertIn("并列",at("#feedback").inner_text())
            at("#sort").select_option("asc")
            at("#details summary").tap()
            self.assertEqual(at(".number").all_text_contents(),["0.0","1.5","2.5","2.5","缺测"])
            self.assertEqual(at("#values td:last-child").all_text_contents(),at(".number").all_text_contents())
            at("#switch").tap()
            at(".bar").first.tap()
            self.assertEqual(at("#feedback").get_attribute("data-state"),"good")
            at("#group").select_option(label="组二")
            self.assertTrue(at(".bar").is_disabled())
            self.assertIn("缺测",at("#feedback").inner_text())
            at("#reset").tap()
            self.assertEqual(at(".bar").count(),5)
            self.assertEqual(at("#sort").input_value(),"source")
            self.assertFalse(at("#details").evaluate("x=>x.open"))
            self.assertEqual(at('[aria-pressed="true"]').count(),0)
        self.exercise(self.build(CHART,model),run)

    def test_document_entry_state_word_and_answers(self):
        model = example(DOC)
        model["blocks"].append({"type":"grid","cells":["1000"],"label":"试着对折"})
        def run(page):
            at = page.locator
            at(".fold").tap()
            self.assertIn("1 对",at(".explain").inner_text())
            at(".fold").tap()
            value = "甲 & 乙 <填入>\n第二行"
            at("textarea").first.fill(value)
            at("#read").press("Enter")
            self.assertEqual(at("#progress").inner_text(),"已读")
            if "本机" in at("#saved").text_content():
                page.reload()
                self.assertEqual(at("#progress").inner_text(),"已读")
            at("#read").tap()
            self.assertEqual(at("#progress").inner_text(),"阅读中")
            self.assertEqual(at("textarea").first.input_value(),value)
            for selector, answer in (("#download",False),("#teacher",True)):
                if answer:
                    at("#answers summary").tap()
                with page.expect_download() as data:
                    at(selector).click()
                self.assertTrue(data.value.suggested_filename.endswith(".docx"))
                record = read_word(data.value.path().read_bytes())
                self.assertIn(value.replace("\n",""),words(record))
                self.assertEqual("参考答案" in words(record),answer)
                self.assertTrue(list(record.iter(WORD_NS+"br")))
            page.emulate_media(media="print")
            self.assertFalse(at("textarea").first.is_visible())
            self.assertEqual(at(".printed").first.text_content(),value)
        self.exercise(self.build(DOC,model),run)


if __name__ == "__main__":
    unittest.main()
