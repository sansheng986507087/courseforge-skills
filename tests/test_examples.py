"""Distribution checks for the public, standalone classroom examples."""
import base64
import hashlib
import json
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
import zipfile


ROOT = Path(__file__).resolve().parents[1]
BOOKS = ROOT / "examples"
ITEMS = json.loads((BOOKS / "catalog.json").read_text(encoding="utf-8"))


class Examples(unittest.TestCase):
    def test_catalog_and_downloads(self):
        guide = (BOOKS / "README.md").read_text(encoding="utf-8")
        ids = {item["id"] for item in ITEMS}
        self.assertEqual(len(ids), len(ITEMS))
        self.assertEqual(ids, {p.name for p in BOOKS.iterdir() if p.is_dir()})
        self.assertTrue({"tide-isle", "lotus-pod", "fir-lift", "armillary",
                         "pond-post", "shadow", "water-cycle", "dice", "paper-bridge"} <= ids)
        for item in ITEMS:
            key = item["id"]
            with self.subTest(key=key):
                self.assertRegex(key, r"^[a-z][a-z0-9-]+$")
                self.assertIn("/examples/" + key + "/index.html)", guide)
                self.assertIn(item["title"], guide)
                self.assertGreater(len(item["prompt"]), 40)
                self.assertNotIn("$courseforge-", item["prompt"])
                self.assertGreater(item["units"], 0)
                folder = BOOKS / key
                self.assertEqual((folder / "cover.webp").read_bytes()[8:12], b"WEBP")
                source = folder / ("src" if key == "tide-isle" else "source") / "work.json"
                model = json.loads(source.read_text(encoding="utf-8-sig"))
                self.assertEqual(item["title"], model["title"])
                if item["kind"] == "scene3d":
                    self.assertEqual(item["units"], len(model["parts"]))
        for href in re.findall(r"\]\(([^)]+)\)", guide):
            if "://" not in href:
                self.assertTrue((BOOKS / href).exists(), href)

    def test_standalone_scripts_and_credits(self):
        for path in BOOKS.glob("*/*.html"):
            with self.subTest(file=path):
                html = path.read_text(encoding="utf-8")
                self.assertIn("default-src 'none'", html)
                self.assertNotRegex(html, r'(?i)(?:src|href)=["\x27](?:file:|https?://|//)')
                self.assertNotRegex(html, r'(?i)[a-z]:[\\/]Users[\\/]')
                hashes = re.findall(r"'sha256-([\w+/=]+)'", html)
                for attrs, code in re.findall(r"<script\b([^>]*)>(.*?)</script>", html, re.S | re.I):
                    if "application/json" in attrs or not hashes:
                        continue
                    digest = hashlib.sha256(code.encode("utf-8")).digest()
                    self.assertIn(base64.b64encode(digest).decode("ascii"), hashes)
                if any(w["kind"] == "scene3d" and w["id"] == path.parent.name for w in ITEMS):
                    self.assertIn("Permission is hereby granted", html)

    def test_student_and_teacher_documents(self):
        folder = BOOKS / "paper-bridge"
        for role, title in [("index", "学生"), ("teacher", "教师")]:
            web = (folder / (role + ".html")).read_text(encoding="utf-8")
            self.assertIn(title, re.search(r"<title>(.*?)</title>", web)[1])
            doc = "student.docx" if role == "index" else "teacher.docx"
            with zipfile.ZipFile(folder / doc) as z:
                self.assertIsNone(z.testzip())
                text = z.read("word/document.xml").decode("utf-8")
                self.assertIn("纸桥", text)
                if role == "index":
                    self.assertNotIn("教师", text)
                else:
                    self.assertIn("教师", text)

    def test_rebuild_portable_examples(self):
        scene = ROOT / "plugins/courseforge-scene-3d/skills/courseforge-scene-3d/scripts/build.py"
        for item in ITEMS:
            key = item["id"]
            if key in ("paper-bridge", "tide-isle"):  # Require python-docx or Node.
                continue
            with self.subTest(key=key), tempfile.TemporaryDirectory() as tmp:
                source = Path(tmp) / "source"
                shutil.copytree(BOOKS / key / "source", source)
                target = Path(tmp) / "index.html"
                cmd = [sys.executable, "-B", "-X", "utf8"]
                if item["kind"] == "scene3d":
                    cmd.extend([scene, "work.json", target])
                else:
                    cmd.append("build.py")
                    if key in ("pond-post", "shadow"):
                        cmd.extend(["work.json", target])
                result = subprocess.run(cmd, cwd=source, capture_output=True, timeout=60)
                self.assertEqual(result.returncode, 0, result.stderr.decode("utf8", "replace"))
                expected = (BOOKS / key / "index.html").read_text(encoding="utf-8")
                # Compare digests so an error cannot dump an entire packed 3D scene.
                self.assertEqual(hashlib.sha256(expected.encode()).hexdigest(),
                                 hashlib.sha256(target.read_text(encoding="utf-8").encode()).hexdigest())
