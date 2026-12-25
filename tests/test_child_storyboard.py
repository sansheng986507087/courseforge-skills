"""Paper-only storyboard tests. No artwork, sound or reader build is required."""

import importlib.util
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest


PLUGIN = Path(__file__).resolve().parents[1] / "plugins" / "courseforge-picture-book"
SCRIPT = PLUGIN / "skills" / PLUGIN.name / "scripts" / "storyboard.py"
spec = importlib.util.spec_from_file_location("child_storyboard", SCRIPT)
storyboard = importlib.util.module_from_spec(spec)
spec.loader.exec_module(storyboard)


def page(uid, motion=None, **shot):
    plan = dict(place="廊下", framing="中景", background="台阶上有一圈水印", goal="找雨滴",
                focus="叶尖", before="叶尖挂着水珠", after="叶尖挂着水珠",
                reaction="水珠拉长，叶尖跟着垂下", bridge="谁能接住它？")
    plan.update(shot)
    return dict(id=uid, text="水珠摇呀摇。", shot=plan, motion=motion or {})


class StoryMoments(unittest.TestCase):
    def test_optional_defaults_and_stable_order(self):
        for shot in ({}, {"moments": []}):
            self.assertEqual(storyboard.story_moments(shot, "雨"), [])
        first = dict(ms=240, subject="叶尖", joint="末节", note="  看露珠  ", radius=17.5)
        marks = [first, dict(ms=240, subject="水珠")] + [dict(ms=i, subject="叶") for i in reversed(range(10))]
        result = storyboard.story_moments({"moments": marks}, "雨")
        self.assertEqual([m["ms"] for m in result], list(range(10)) + [240, 240])
        self.assertEqual(result[-2], dict(first, note="看露珠"))
        self.assertEqual(result[-1], dict(ms=240, subject="水珠", joint="root", note="", radius=0))
        self.assertEqual(marks[0]["note"], "  看露珠  ")

    def test_bad_values_name_the_page(self):
        mark = dict(ms=0, subject="leaf")
        bad = [None, {}, 0, "", [None], [mark] * 13, [{}], [{"subject": "leaf"}], [{"ms": 0}]]
        for key, values in {
            "ms": [-1, True, 1.0, "1", None], "subject": [None, " ", " leaf", "constructor", {}],
            "joint": ["", "  ", "end ", False, "__proto__"], "note": [[], None, 0],
            "radius": [False, "0", -1, float("nan"), float("inf"), 10 ** 400], "raidus": [4]
        }.items():
            bad.extend([[dict(mark, **{key: v})] for v in values])
        for value in bad:
            with self.subTest(value=value), self.assertRaisesRegex(ValueError, "雨页.*shot.moments"):
                storyboard.story_moments({"moments": value}, "雨页")
        with self.assertRaisesRegex(ValueError, "雨页"):
            storyboard.story_moments(None, "雨页")


class ChildStoryboard(unittest.TestCase):
    def setUp(self):
        workspace = tempfile.TemporaryDirectory()
        self.addCleanup(workspace.cleanup)
        self.root = Path(workspace.name)

    def write(self, name, data):
        path = self.root / name
        path.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
        return path

    def source(self, *pages, **more):
        return self.write("书稿.json", dict(title="雨来了", pages=pages, **more))

    @staticmethod
    def run_cli(*args):
        return subprocess.run([sys.executable, "-B", "-X", "utf8", SCRIPT, *args],
                              encoding="utf-8", capture_output=True)

    def test_old_mode_unchanged_and_strict_writes_first(self):
        src = self.source(page("a", reaction="  ", bridge=None))
        title, old = storyboard.plan(src)
        self.assertFalse(old[0]["warnings"])
        self.assertNotIn("moments", old[0])
        self.assertNotIn("结尾回应", storyboard.markdown(title, old))
        self.assertEqual(self.run_cli(src).stdout, storyboard.markdown(title, old) + "\n")
        review = self.run_cli(src, "--child")
        self.assertEqual(review.returncode, 0, review.stderr)
        self.assertIn("补充 shot.reaction", review.stdout)
        self.assertIn("补充 shot.bridge", review.stdout)
        self.assertNotIn("关键时刻", review.stdout)
        output = self.root / "审读.md"
        strict = self.run_cli("--child", "--strict", src, output)
        self.assertEqual(strict.returncode, 1)
        self.assertEqual(output.read_text(encoding="utf-8"), review.stdout.rstrip("\n") + "\n")
        original = output.read_bytes()
        self.assertNotEqual(self.run_cli(src, output).returncode, 0)
        self.assertEqual(output.read_bytes(), original)

    def test_missing_fields_ask_specific_questions(self):
        shot = dict(focus="\t", before="  ", after="\u3000", goal=None, framing="", reaction=False, bridge={})
        src = self.source(page("first", **shot), dict(id="last", text="滴答。"))
        title, frames = storyboard.plan(src, child=True)
        for frame in frames:
            issues = " ".join(frame["warnings"])
            for k in shot:
                self.assertIn(f"shot.{k}", issues)
            self.assertNotIn("moments", issues)
        self.assertIn("下一页", str(frames[0]["warnings"]))
        self.assertIn("结尾回应", str(frames[1]["warnings"]))
        self.assertIn("翻页线索", storyboard.markdown(title, frames))

    def test_moments_in_markdown_do_not_require_assets_or_validate_timing(self):
        src = self.source(page("a", dict(duration_ms=2), moments=[
            dict(ms=9999, subject="还未建模", joint="喙尖", radius=16, note="看|这里\n<雨>"),
            dict(ms=1, subject="水珠")]))
        result = self.run_cli("--strict", "--child", src)
        self.assertEqual(result.returncode, 0, result.stderr + result.stdout)
        self.assertLess(result.stdout.index("1 ms | 水珠 | root"), result.stdout.index("9999 ms"))
        self.assertIn("喙尖 | 16 | 看｜这里 &lt;雨&gt;", result.stdout)
        src = self.source(page("错字", moments=[dict(ms=0, subject="水珠", point="tip")]))
        self.assertEqual(self.run_cli(src).returncode, 0)
        message = self.run_cli(src, "--child")
        self.assertNotEqual(message.returncode, 0)
        self.assertRegex(message.stderr, "错字.*point")

    def test_linked_custom_attachment_and_implicit_handoff(self):
        library = dict(actors=dict(bird=dict(rig="free", joints=[dict(id="喙尖")])),
                       props=dict(leaf=dict(heldBy="鸟", joint="喙尖")))
        self.write("库.json", library)
        self.write("左.json", dict(spread=True, actors=[dict(id="鸟", model="bird"), dict(id="娃")],
                                 props=[dict(id="叶", model="leaf")],
                                 actions=[dict(action="look", actor="娃", target="叶", cue={"word": "叶"})]))
        right = dict(continues="left", actions=[dict(action="give", actor="鸟", toActor="娃")])
        end = dict(actors=[dict(id="娃")], props=[dict(id="叶", heldBy="娃")], actions=[dict(action="release")])
        src = self.source(page("left", "左.json"), page("right", right), page("end", end), motionLibrary="库.json")
        title, frames = storyboard.plan(src, child=True)
        self.assertFalse(any(f["warnings"] for f in frames))
        self.assertEqual(frames[1]["opening_joints"], {"叶": "喙尖"})
        self.assertEqual(frames[1]["closing_joints"], {})
        self.assertEqual(frames[1]["closing"], {"叶": "娃"})
        self.assertEqual(frames[2]["closing"], {})
        text = storyboard.markdown(title, frames)
        self.assertIn("叶 挂在 鸟 的 喙尖 上", text)
        self.assertIn('{"word": "叶"}', text)

    def test_reappearing_object_and_unexplained_opening(self):
        first = dict(actors=[dict(id="鸟", rig="free")], props=[dict(id="叶"), dict(id="石")],
                     actions=[dict(action="grab", target="叶", joint="喙尖", cue=1),
                              dict(action="release", cue=2)])
        missing = dict(actors=[dict(id="鸟", rig="free")])
        last = dict(actors=[dict(id="鸟", rig="free")],
                    props=[dict(id="叶"), dict(id="石"), dict(id="花", heldBy="鸟", joint="喙尖")])
        src = self.source(page("a", first), page("b", missing), page("c", last))
        _, frames = storyboard.plan(src, child=True)
        issues = " ".join(frames[-1]["warnings"])
        self.assertIn("第 1 页的关键道具 叶", issues)
        self.assertIn("开场就拿着 花", issues)
        self.assertNotIn("石", issues)
        self.assertEqual(storyboard.plan(src)[1][-1]["warnings"], ["核对主体表演，只有位移、场景变化或静止"])

    def test_layer_grab_survives_a_page_turn_and_checks_changed_joint(self):
        arm = dict(id="臂", model3d=dict(sockets={"钩": "hook", "夹": "clamp"}))
        first = dict(spread=True, actors=[arm], layers=[dict(id="桶")],
                     actions=[dict(action="grab", target="桶", joint="钩")])
        right = dict(continues="first")
        cut = dict(actors=[arm], layers=[dict(id="桶", heldBy="臂", joint="夹")])
        src = self.source(page("first", first), page("right", right), page("cut", cut))
        _, frames = storyboard.plan(src, child=True)
        self.assertFalse(any(f["warnings"] for f in frames[:2]))
        self.assertEqual(frames[1]["opening_joints"], {"桶": "钩"})
        self.assertEqual(frames[1]["closing"], {"桶": "臂"})
        self.assertEqual(frames[2]["opening_joints"], {"桶": "夹"})
        self.assertIn("换了挂点", str(frames[2]["warnings"]))

    def test_broken_attachments_and_handoff_ask_for_review(self):
        stage = dict(actors=[dict(id="臂", rig="free")],
                     props=[dict(id="桶", heldBy="不存在"), dict(id="水", joint=" ")],
                     actions=[dict(action="give", target="桶", toActor="旁人")])
        _, frames = storyboard.plan(self.source(page("cut", stage)), child=True)
        issues = " ".join(frames[0]["warnings"])
        for clue in ("开场持有者 不存在", "joint", "toActor"):
            self.assertIn(clue, issues)

    def test_only_repeated_active_spreads_on_one_side(self):
        def pair(uid, end=250, framing="中景", verb="walkTo"):
            motion = dict(spread=True, size=[1200, 800], actors=[dict(id="娃", at=[120, 300])],
                          actions=[dict(action=verb, to=[end, 300])])
            return [page(uid, motion, framing=framing),
                    page(uid + "2", dict(continues=uid, actions=[dict(action="blink")]))]

        for second, repeated in [(pair("b"), True), (pair("b", end=1000), False),
                                 (pair("b", framing="站定后看水珠"), False), (pair("b", verb="blink"), False)]:
            src = self.source(*pair("a"), *second)
            _, frames = storyboard.plan(src, child=True)
            self.assertFalse(any(f["warnings"] for f in frames[:-1]))
            self.assertEqual("都在左半边" in str(frames[-1]["warnings"]), repeated)

    def test_still_life_and_deliberate_poses(self):
        src = self.source(page("a", dict(props=[dict(id="花")]), framing="静物"),
                          page("b", dict(actors=[dict(id="鸟")]), framing="站定不动"),
                          page("c", dict(actors=[dict(id="鸟")], actions=[dict(action="moveTo", gait="slide")])),
                          page("d", dict(actors=[dict(id="鸟", poses={"探头": {}})], poseTrack={"鸟": [{}]})))
        _, frames = storyboard.plan(src, child=True)
        self.assertFalse(any(f["warnings"] for f in frames))

    def test_pose_tracks_count_as_performance_in_both_modes(self):
        library = dict(actors={"小鸟": dict(poses={"低头": {}, "抬头": {}})})
        bird = dict(id="鸟", model="小鸟", at=[120, 310])
        track = {"鸟": [dict(cue=0, pose="低头"), dict(cue={"word": "摇"}, pose="抬头")]}
        first = dict(spread=True, actors=[bird], poseTrack=track)
        right = dict(continues="left")
        travel = dict(actors=[bird], poseTrack=track, actions=[dict(action="moveTo", to=[600, 320])])
        src = self.source(page("left", first), page("right", right), page("new", travel), motionLibrary=library)
        for child in (False, True):
            with self.subTest(child=child):
                _, frames = storyboard.plan(src, child=child)
                self.assertFalse(any(f["warnings"] for f in frames))
                self.assertIn("原画姿势 抬头", frames[0]["actions"][1])
                self.assertIn("延续上页", frames[1]["actions"][0])

    def test_pose_exemption_is_per_actor(self):
        bird = dict(id="鸟", poses={"抬头": {}})
        track = {"鸟": [dict(cue=0, pose="抬头")]}
        mixed = dict(actors=[bird, dict(id="娃")], poseTrack=track,
                     actions=[dict(action="moveTo", actor=name, to=[600, 320]) for name in ("鸟", "娃")])
        unrelated = dict(actors=[dict(id="娃")], poseTrack=track)
        src = self.source(page("mixed", mixed), page("other", unrelated))
        for child in (False, True):
            with self.subTest(child=child):
                _, frames = storyboard.plan(src, child=child)
                self.assertIn("核对 娃 的平移", str(frames[0]["warnings"]))
                self.assertNotIn("鸟", str(frames[0]["warnings"]))
                self.assertIn("核对主体表演", str(frames[1]["warnings"]))


if __name__ == "__main__":
    unittest.main()
