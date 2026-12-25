"""Check optional author-only performance notes using paper data alone."""

import importlib.util
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest


PLUGIN = Path(__file__).resolve().parents[1] / "plugins" / "courseforge-picture-book"
SCRIPT = PLUGIN / "skills" / PLUGIN.name / "scripts" / "storyboard.py"
spec = importlib.util.spec_from_file_location("cast_storyboard", SCRIPT)
storyboard = importlib.util.module_from_spec(spec)
spec.loader.exec_module(storyboard)

PROFILE = dict(silhouette="肩膀稍低", habit="动之前停一拍", limit="不能向后弯")


def page(name, motion=None, **notes):
    shot = dict(goal="找到变化", framing="中景", focus="边缘", place="室内", background="地上有线",
                before="靠在线边", after="靠在线边", reaction="转向亮处", bridge="看向画外")
    return dict(id=name, text="看。", motion=motion or {}, shot=dict(shot, **notes))


class CastNotes(unittest.TestCase):
    def setUp(self):
        work = tempfile.TemporaryDirectory()
        self.addCleanup(work.cleanup)
        self.root = Path(work.name)

    def write(self, name, data):
        path = self.root / name
        path.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
        return path

    def source(self, *pages, **book):
        return self.write("draft.json", dict(pages=pages, **book))

    def review(self, *pages, **book):
        return storyboard.plan(self.source(*pages, **book), child=True)[1]

    def test_optional_notes_never_change_default_output(self):
        title, plain = storyboard.plan(self.source(page("one")))
        old = storyboard.markdown(title, plain)
        annotated = self.source(page("one", performance={"甲": "收回手"}), actingNotes={"甲": PROFILE})
        title, frames = storyboard.plan(annotated)
        self.assertNotIn("cast", frames[0])
        self.assertEqual(storyboard.markdown(title, frames), old)
        omitted = self.review(page("one"))
        self.assertNotIn("actingNotes", omitted[0])
        self.assertNotIn("cast", omitted[0])
        self.assertEqual(omitted[0]["warnings"], [])
        empty = self.review(page("one", performance={}), actingNotes={})
        self.assertEqual(storyboard.markdown(title, empty), storyboard.markdown(title, omitted))

    def test_paper_roles_and_plain_text_round_trip_in_tables(self):
        key = "甲|乙"
        frames = self.review(page("one", performance={key: "  转身|站稳\n<停>  "}),
                             page("two", performance={"丙": "向前探"}),
                             actingNotes={key: dict(PROFILE, habit=" <慢>|快 "), "丁": PROFILE})
        self.assertFalse(any(f["warnings"] for f in frames))
        self.assertEqual(frames[0]["cast"][key]["design"], key)
        self.assertIsNone(frames[1]["cast"]["丙"]["design"])
        text = storyboard.markdown("稿", frames)
        self.assertLess(text.index("角色表演设计"), text.index("## 1"))
        self.assertEqual(text.count("角色表演设计"), 1)
        self.assertIn("| 丁 | 肩膀稍低 | 动之前停一拍 | 不能向后弯 |", text)
        self.assertIn("| 甲｜乙 | 肩膀稍低 | &lt;慢&gt;｜快 |", text)
        self.assertIn("| 甲｜乙 | 甲｜乙 | 转身｜站稳 &lt;停&gt; |", text)
        self.assertIn("| 丙 | — | 向前探 |", text)

    def test_id_overrides_model_independently_on_linked_pages(self):
        self.write("models.json", dict(actors={"base": dict(rig="free")}))
        self.write("scene.json", dict(spread=True, actors=[dict(id="A", model="base"),
                                                         dict(id="B", model="base")]))
        frames = self.review(page("left", "scene.json", performance={"base": "转向右边", "A": "先转头"}),
                             page("right", dict(continues="left"), performance={"B": "慢慢停住", "base": "站稳"}),
                             motionLibrary="models.json", actingNotes={"base": PROFILE, "B": dict(PROFILE, habit="快两拍")})
        self.assertFalse(any(f["warnings"] for f in frames))
        self.assertEqual(frames[0]["cast"], {
            "A": dict(design="base", source="A", performance="先转头"),
            "B": dict(design="B", source="base", performance="转向右边"),
        })
        self.assertEqual(frames[1]["cast"], {
            "A": dict(design="base", source="base", performance="站稳"),
            "B": dict(design="B", source="B", performance="慢慢停住"),
        })

    def test_only_one_map_is_needed_and_no_extra_actors_are_invented(self):
        stage = dict(actors=[dict(id="A", model="base", rig="free")])
        framed = self.review(page("one", stage), actingNotes={"base": PROFILE, "外": dict(PROFILE, habit="停两拍")})
        self.assertEqual(framed[0]["cast"], {"A": dict(design="base", source=None, performance="")})
        self.assertEqual(framed[0]["warnings"], [])
        framed = self.review(page("one", stage, performance={"新角色": "边缘抬高"}))
        self.assertEqual(framed[0]["actors"], ["A"])
        self.assertIn("新角色", framed[0]["cast"])
        self.assertEqual(framed[0]["warnings"], [])

    def test_profile_review_requires_all_three_fields_to_be_identical(self):
        profiles = {"A": PROFILE, "B": dict(PROFILE, limit="能向后弯"),
                    "C": dict(limit=PROFILE["limit"], habit=" 动之前停一拍 ", silhouette=PROFILE["silhouette"])}
        frames = self.review(page("one"), page("two"), actingNotes=profiles)
        self.assertEqual(len(frames[0]["warnings"]), 1)
        self.assertRegex(frames[0]["warnings"][0], "actingNotes.*A 和 C.*逐字")
        self.assertFalse(frames[1]["warnings"])

    def test_shared_model_and_alias_are_not_copied_directions(self):
        cast = dict(actors=[dict(id="A", model="base", rig="free"), dict(id="B", model="base", rig="free")])
        for role in ["A", "B"]:
            frames = self.review(page("one", cast, performance={"base": "站稳"}),
                                 page("two", cast, performance={role: "站稳"}), actingNotes={"base": PROFILE})
            self.assertFalse(any(f["warnings"] for f in frames))
        frames = self.review(page("one", cast, performance={"A": "低头", "B": "低头"}))
        self.assertEqual(len(frames[0]["warnings"]), 1)
        self.assertRegex(frames[0]["warnings"][0], "B.*shot.performance.*A")
        frames = self.review(page("one", cast, performance={"base": "转身"}),
                             page("two", cast, performance={"A": "转身", "B": "转身"}))
        self.assertEqual(frames[0]["warnings"], [])
        self.assertRegex(frames[1]["warnings"][0], "B.*第 2 页 A")

    def test_one_model_repeated_throughout_even_when_actor_ids_change(self):
        pages = [page(i, dict(actors=[dict(id=i, model="base", rig="free")]), performance={"base": "低头"})
                 for i in ["A", "B", "C"]]
        frames = self.review(*pages)
        self.assertFalse(any(f["warnings"] for f in frames[:-1]))
        self.assertEqual(len(frames[-1]["warnings"]), 1)
        self.assertRegex(frames[-1]["warnings"][0], "base.*全书每页")

    def test_exact_copy_between_roles_in_different_scenes(self):
        frames = self.review(page("one", performance={"A": "抬手又缩回"}), page("two"),
                             page("three", performance={"B": " 抬手又缩回 "}))
        self.assertFalse(frames[0]["warnings"] or frames[1]["warnings"])
        self.assertEqual(len(frames[2]["warnings"]), 1)
        self.assertRegex(frames[2]["warnings"][0], "B.*第 1 页 A.*逐字")

    def test_short_or_deliberate_echoes_and_incomplete_drafts_are_left_alone(self):
        a = {"A": "轻轻后退"}
        for middle in [[], [page("two")], [page("two", performance={"A": "向前一步"})],
                       [page("two", performance=a), page("three", performance={"A": "停一下"})]]:
            with self.subTest(middle=middle):
                frames = self.review(page("first", performance=a), *middle, page("last", performance=a))
                self.assertFalse(any(f["warnings"] for f in frames))

    def test_repetition_review_once_and_only_strict_child_returns_nonzero(self):
        pages = [page(str(i), performance={"A": "轻轻后退", "B": f"向前走{i}步"}) for i in range(1, 5)]
        frames = self.review(*pages)
        self.assertFalse(any(f["warnings"] for f in frames[:-1]))
        self.assertEqual(len(frames[-1]["warnings"]), 1)
        self.assertRegex(frames[-1]["warnings"][0], "A.*全书每页.*有意呼应")
        source = self.source(*pages)
        for args, code in [(("--strict",), 0), (("--child",), 0), (("--strict", "--child"), 1)]:
            result = subprocess.run([sys.executable, "-B", "-X", "utf8", SCRIPT, source, *args],
                                    capture_output=True, encoding="utf-8")
            self.assertEqual(result.returncode, code, result.stderr)
            self.assertEqual("全书每页" in result.stdout, "--child" in args)

    def test_invalid_new_fields_are_checked_only_in_child_mode(self):
        for invalid in [None, [], "A", {"": PROFILE}, {" A": PROFILE}, {"A": []}, {"A": {}},
                        {"A": dict(PROFILE, limits="错字")}, {"A": dict(PROFILE, habit="  ")},
                        {"A": dict(PROFILE, limit=True)}, {"A": dict(PROFILE, silhouette={"x": 2})}]:
            with self.subTest(actingNotes=invalid):
                source = self.source(page("one"), actingNotes=invalid)
                storyboard.plan(source)
                with self.assertRaisesRegex(ValueError, "actingNotes"):
                    storyboard.plan(source, child=True)
        for invalid in [None, False, [], "A", {" ": "停"}, {"A": ""}, {"A": []}, {"A": 3}, {"A": PROFILE}]:
            with self.subTest(performance=invalid):
                source = self.source(page("末页", performance=invalid))
                storyboard.plan(source)
                with self.assertRaisesRegex(ValueError, "末页.*shot.performance"):
                    storyboard.plan(source, child=True)


if __name__ == "__main__":
    unittest.main()
