"""Inspect what actually ships in the four authoring plugins, including opaque assets."""
import base64
import hashlib
import json
from pathlib import Path
import re
import unittest
from zipfile import ZipFile


PLUGINS = Path(__file__).resolve().parents[1] / "plugins"
NAMES = ("courseware", "math-tutor", "picture-book", "study-cards")
GLYPHS = "skills/courseforge-picture-book/assets/literacy/glyphs.zip"
GRAPH = "skills/courseforge-courseware/assets/mathlab/vendor/jsxgraphcore.js"
MANIFESTS = {"plugin.json", ".codex-plugin/plugin.json"}
# Public, unbound HTML has an explicit slot for content. The actor editor starts empty.
HTML = {
    "courseware": {"index.html", "mathlab/index.html", "sciencelab/index.html", "leverlab/index.html"},
    "picture-book": {"actor/index.html"},
    "math-tutor": {"index.html"},
}
MEDIA = re.compile(r"data:([\w.+'/-]+);base64,([A-Za-z0-9+/=]{24,})", re.I)


class PublicPackages(unittest.TestCase):
    def test_distribution_is_code_documentation_and_unbound_templates(self):
        # New data formats deserve review before being added to this list.
        for kind in NAMES:
            name = "courseforge-" + kind
            root = PLUGINS / name
            self.assertTrue(root.is_dir())
            templates = set()
            for path in root.rglob("*"):
                rel = path.relative_to(root).as_posix()
                if "__pycache__" in path.parts or path.name == ".DS_Store":
                    continue
                self.assertFalse(path.is_symlink(), rel)
                if not path.is_file():
                    continue
                if rel in MANIFESTS or (kind == "picture-book" and rel == GLYPHS):
                    continue
                with self.subTest(plugin=kind, file=rel):
                    self.assertIn(path.suffix.lower(), {
                        ".md", ".py", ".css", ".js", ".cjs", ".mjs", ".ps1", ".yaml",
                        ".html", ".txt", ".license", ".mit",
                    }, "Keep lesson manuscripts, exports, recordings and pictures outside plugins")
                    body = path.read_text(encoding="utf-8")
                    if path.suffix == ".html":
                        key = path.relative_to(root / "skills" / name / "assets").as_posix()
                        templates.add(key)
                        if kind == "picture-book":
                            self.assertRegex(body, r'<textarea id="source"[^>]*>\s*</textarea>')
                        elif kind == "math-tutor":
                            self.assertRegex(body, r"const work\s*=\s*/\*data\*/")
                        else:
                            self.assertRegex(body, r'<script [^>]*type="application/json"[^>]*>\s*{{DATA}}\s*</script>')
                    for match in MEDIA.finditer(body):
                        # JSXGraph includes its upstream license logo, never a lesson image.
                        self.assertEqual((kind, rel, match[1]), ("courseware", GRAPH, "image/svg+xml"))
                        self.assertEqual(hashlib.sha256(base64.b64decode(match[2])).hexdigest(),
                                         "6dd56aedcc39a8c9c9645ac72656075708b736413453b784496f9304458a0499")
                    self.assertIsNone(re.search(r"[A-Za-z0-9+/]{2500,}", body),
                                      f"Review embedded payload in {rel}")
            self.assertEqual(templates, HTML.get(kind, set()))

    def test_markdown_describes_fields_without_shipping_complete_manuscripts(self):
        for kind in NAMES:
            root = PLUGINS / ("courseforge-" + kind)
            for path in root.rglob("*.md"):
                body = path.read_text(encoding="utf-8")
                for match in re.finditer(r"```json\s*\n(.*?)\n```", body, re.S):
                    with self.subTest(file=path, line=body.count("\n", 0, match.start())+1):
                        value = json.loads(match[1])
                        if isinstance(value, dict) and "title" in value:
                            self.assertFalse({"pages", "lessons", "cards", "model"} & value.keys(),
                                             "Keep only schema details and partial fields in skills")

    def test_only_public_stroke_data_in_archive(self):
        # Pin the reviewed distribution of hanzi-writer-data. A change requires rechecking it.
        path = PLUGINS / "courseforge-picture-book" / GLYPHS
        self.assertEqual(hashlib.sha256(path.read_bytes()).hexdigest(),
                         "30295e85b59a688e49dd234c9fd33e7276e9352d97804e2f1d6a0a074ccd7433")
        with ZipFile(path) as z:
            self.assertIsNone(z.testzip())
            self.assertEqual(len(z.namelist()), len(set(z.namelist())))
            docs = {n for n in z.namelist() if not re.fullmatch(r"[^/\\]\.json", n)}
            self.assertEqual(docs, {"ARPHICPL.TXT", "README.md"})
            self.assertEqual(len(z.namelist()) - len(docs), 9574)
