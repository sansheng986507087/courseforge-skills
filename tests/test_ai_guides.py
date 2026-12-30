"""The copy-paste entry points must remain usable outside the plugin host."""
import json
from pathlib import Path
import re
import unittest

ROOT = Path(__file__).resolve().parents[1]


class PortableGuides(unittest.TestCase):
    def test_guides_cover_every_skill(self):
        index = json.loads((ROOT / ".agents/plugins/marketplace.json").read_text(encoding="utf8"))
        self.assertEqual(len(index["plugins"]), 9)
        self.assertIn("courseforge-math-tutor", {p["name"] for p in index["plugins"]})
        names = {p["name"].removeprefix("courseforge-") for p in index["plugins"]}
        self.assertEqual({p.stem for p in (ROOT / "prompts").glob("*.md")}, names)
        readme = (ROOT / "README.md").read_text(encoding="utf8")
        top = (ROOT / "AI.md").read_text(encoding="utf8")
        self.assertIn("](AI.md)", readme)
        for name in names:
            with self.subTest(name=name):
                guide = f"prompts/{name}.md"
                body = (ROOT / guide).read_text(encoding="utf8")
                self.assertIn("](" + guide + ")", readme)
                self.assertRegex(body, "未实测|未能运行")
                self.assertIn("Word" if name == "document" else "index.html", body)
                self.assertIn("courseforge-" + name + "@courseforge", readme)
        for label in ["绘本", "记忆卡", "数学讲解", "动态课件", "玩一玩", "动画演示", "3D 演示", "数据图表", "知识文档"]:
            self.assertIn(label, top)

    def test_no_plugin_or_machine_paths_needed(self):
        files = [ROOT / "AI.md", *sorted((ROOT / "prompts").glob("*.md"))]
        for path in files:
            with self.subTest(path=path.name):
                text = path.read_text(encoding="utf8")
                self.assertGreater(len(text), 300)
                self.assertNotRegex(text, r"(?i)(?:codex|\$courseforge-|SKILL\.md|https?://|[a-z]:[\\/])")

    def test_documentation_links_resolve_locally(self):
        for path in [ROOT / "README.md", *(ROOT / "plugins").glob("*/README.md"),
                     *(ROOT / "plugins").glob("*/skills/*/SKILL.md")]:
            for target in re.findall(r"\]\(([^)]+)\)", path.read_text(encoding="utf8")):
                if "://" in target or target.startswith("#"):
                    continue
                with self.subTest(src=path.name, target=target):
                    self.assertTrue((path.parent / target.split("#")[0]).exists(), target)
