"""Exercise the production picture book builder, not a generated example."""
from __future__ import annotations

from copy import deepcopy
from pathlib import Path
import hashlib
import importlib.util
import io
import json
import math
import re
import shutil
import struct
import subprocess
import sys
import tempfile
import unittest
from unittest import mock
import wave

from PIL import Image


ROOT = Path(__file__).resolve().parents[1] / "plugins/courseforge-picture-book/skills/courseforge-picture-book"
spec = importlib.util.spec_from_file_location("picturebook", ROOT / "scripts/build_book.py")
builder = importlib.util.module_from_spec(spec)
spec.loader.exec_module(builder)
narrate_spec = importlib.util.spec_from_file_location("picturebook_narrate", ROOT / "scripts/narrate.py")
narrator = importlib.util.module_from_spec(narrate_spec)
narrate_spec.loader.exec_module(narrator)
split_spec = importlib.util.spec_from_file_location("picturebook_split", ROOT / "scripts/split_spread.py")
splitter = importlib.util.module_from_spec(split_spec)
split_spec.loader.exec_module(splitter)
Node = shutil.which("node")


def _sample_wav_bytes(rate=24000, segments=((0.05, 0.75), (1.25, 2.05)), total=2.2):
    nframes = int(round(rate * total))
    samples = [0] * nframes
    for t0, t1 in segments:
        i0, i1 = int(round(t0 * rate)), min(nframes, int(round(t1 * rate)))
        for i in range(i0, i1):
            samples[i] = int(12000 * math.sin(2 * math.pi * 440 * i / rate))
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(rate)
        wf.writeframes(struct.pack(f"<{len(samples)}h", *samples))
    return buf.getvalue()


class PictureBookTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(prefix="离线 book ")
        self.addCleanup(self.tmp.cleanup)
        self.d = Path(self.tmp.name)
        self.book = self.d / "book.json"
        Image.new("RGB", (160, 120), "#274669").save(self.d / "scene.png")
        Image.new("RGBA", (23, 41), "#edc289").save(self.d / "part.png")
        self.page = dict(id="p", title="拿稳", image="scene.png", text="嘿，嘿！", alt="两个伙伴")
        self.story = dict(id="book-test", title="桥", cover="scene.png", pages=[self.page])
        self.motion = {
            "version": 2, "duration_ms": 2600,
            "actors": [dict(id="a", at=[180, 520]), dict(id="b", at=[460, 520], facing="left")],
            "props": [dict(id="x", at=[300, 480], image="part.png", grips=[[-11,-16], [11,-16]])],
            "actions": [
                dict(action="grab", actor="a", target="x", cue=0, duration_ms=610),
                dict(action="lift", actor="a", target="x", cue=640, duration_ms=400),
                dict(action="give", actor="a", target="x", toActor="b", cue=1100, duration_ms=700),
                dict(action="place", actor="b", target="x", to=[380,471], cue=1810, duration_ms=700),
            ],
        }

    def load(self):
        self.book.write_text(json.dumps(self.story, ensure_ascii=False), encoding="utf-8")
        return builder.read_book(self.book)

    def test_static_keeps_existing_reader_and_no_animation_or_media(self):
        result = builder.render(self.load())
        self.assertNotIn("motion-data", result)
        self.assertNotIn("media-src", result)
        self.assertNotIn("CourseForgeBookMotion", result)
        for name in ["reader.js", "reader-turn.js", "reader-text.js", "reader.css", "page-flip.browser.js"]:
            self.assertEqual(result.count((ROOT / "assets" / name).read_text(encoding="utf-8")), 1)

    def test_one_runtime_and_one_shared_asset_for_mixed_story(self):
        self.page["motion"] = "动作.json"
        (self.d / "动作.json").write_text(json.dumps(self.motion), encoding="utf-8")
        self.story["pages"].extend([{**self.page, "id": "q"}, {k:v for k,v in self.page.items() if k!="motion"}])
        self.story["pages"][2]["id"] = "r"
        summary = self.load()
        self.assertEqual(len(summary["motion"]["pool"]), 1)
        self.assertEqual(len(summary["motion"]["pages"]), 2)
        text = builder.render(summary)
        self.assertEqual(text.count(next(iter(summary["motion"]["pool"].values()))),1)
        self.assertNotIn("<video", text)
        self.assertIn("connect-src 'none'", text)
        self.assertNotIn("media-src", text)
        self.assertNotIn("ClassicArt=", text)
        self.assertIn((ROOT / "assets/reader.js").read_text(encoding="utf-8"), text)
        self.assertEqual(text, builder.render(summary))
        self.assertNotIn(str(self.d), text)

    def test_track_cue_uses_nth_word_and_utf16(self):
        self.page.update(text="🌙嘿，嘿！", motion=self.motion)
        self.motion["track"] = {"text": self.page["text"], "words":[{"text":"嘿","ms":100},{"text":"嘿","ms":1650}]}
        self.motion["actions"].append(dict(action="blink", actor="a", cue={"word":"嘿","nth":2,"offset_ms":-41},duration_ms=114))
        row = self.load()["motion"]["pages"][0]
        self.assertEqual([w["start"] for w in row["track"]["words"]], [2,4])
        self.assertEqual(row["scene"]["actions"][3]["ms"], 1609)
        self.motion["actions"][-1]["cue"]["nth"] = 3
        with self.assertRaisesRegex(ValueError, "第 3 处"):
            self.load()
        self.page["text"] = "换了一句话"
        with self.assertRaisesRegex(ValueError, "正文"):
            self.load()

    def test_bad_references_and_impossible_holds_fail_before_render(self):
        invalid = [
            {"action":"lift","actor":"a","target":"x"},
            {"action":"grab","actor":"a","target":"y"},
            {"action":"grab","actor":"a","target":"x","joint":"missing"},
            {"action":"unknown","actor":"a"},
            {"action":"wave","actor":"missing"},
            {"action":"sit","actor":"a","cue":2300},
            {"action":"keyframes","actor":"a","joint":"root","keys":[{"t":1},{"t":0}]},
        ]
        for case in invalid:
            with self.subTest(case=case):
                self.page["motion"] = {**self.motion,"actions":[dict({"cue":0,"duration_ms":500}, **case)]}
                with self.assertRaisesRegex(ValueError, "第 1 页"):
                    self.load()
        self.motion["actions"][2]["toActor"] = "a"
        self.page["motion"] = self.motion
        with self.assertRaisesRegex(ValueError,"接收角色"):
            self.load()

    def test_motion_is_data_and_cannot_load_external_code(self):
        for data in ("https://example.invalid/x.json", "../outside.json", "scene.png"):
            self.page["motion"] = data
            with self.assertRaises(ValueError):
                self.load()
        self.page["motion"] = self.motion
        self.page["text"] = "</script><script>throw new Error(42)</script>"
        text = builder.render(self.load())
        self.assertNotIn(self.page["text"], text)
        self.motion["props"][0]["image"] = "../forbidden.png"
        with self.assertRaises(ValueError):
            self.load()

    def test_existing_output_preserved_on_invalid_input(self):
        self.page["motion"] = "broken.json"
        self.book.write_text(json.dumps(self.story), encoding="utf8")
        out = self.d / "成品.html"
        out.write_bytes(b"old")
        r = subprocess.run([sys.executable,"-B",str(ROOT/"scripts/build_book.py"),str(self.book),str(out)],capture_output=True)
        self.assertNotEqual(r.returncode,0)
        self.assertEqual(out.read_bytes(),b"old")

    def test_motion_export_keeps_existing_edition_and_scheduler_notice(self):
        self.page["motion"] = self.motion
        self.load()
        command = [sys.executable, "-B", str(ROOT / "scripts/build_book.py"), str(self.book)]
        out = self.d / "动画 成品.html"
        subprocess.run([*command, str(out)], capture_output=True, check=True, timeout=15)
        original = out.read_bytes()
        assets = ROOT / "assets/motion"
        scheduler = (assets / "transport.js").read_text(encoding="utf-8")
        notice = (assets / "NOTICE.txt").read_text(encoding="utf-8")
        self.assertFalse((assets / "oula.js").exists())
        self.assertNotIn("QuizBoard", scheduler)
        document = out.read_text(encoding="utf-8")
        self.assertIn(notice, document)
        self.assertIn(scheduler, document)
        self.story["title"] = "修订版"
        self.load()
        result = subprocess.run([*command, str(out)], capture_output=True, timeout=15)
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(out.read_bytes(), original)

    def test_documented_example_compiles(self):
        docs = (ROOT / "references/animation.md").read_text(encoding="utf8")
        blocks = re.findall(r"```json\n([\s\S]*?)```", docs)
        self.story = json.loads(blocks[0])
        self.assertEqual(set(self.story), {"pages", "motionLibrary"})
        self.assertEqual(set(self.story["pages"][0]), {"motion"})
        self.story.update(id="test", title="fixture", cover="scene.png")
        self.story["pages"][0].update(id="p1", title="p1", text="甲。", alt="p1", image="scene.png")
        self.assertEqual(len(self.load()["motion"]["pages"][0]["scene"]["actions"]), 10)

        # Also verify the documented spread example compiles cleanly
        spread_block = next(json.loads(b) for b in blocks if '"spread":true' in b or '"spread": true' in b)
        (self.d / "插画").mkdir(exist_ok=True)
        Image.new("RGB", (320, 120), "#335544").save(self.d / "插画/全景.webp")
        self.story = dict(id="spread-doc-test", title="跨页文档示例", cover="scene.png", pages=spread_block["pages"])
        for p in self.story["pages"]:
            self.assertEqual(set(p), {"id", "motion"})
            p.update(title=p["id"], text="甲。", image="scene.png", alt=p["id"])
        compiled = self.load()
        self.assertEqual(len(compiled["motion"]["pages"]), 2)
        self.assertEqual(compiled["motion"]["pages"][0]["spread"]["side"], "left")
        self.assertEqual(compiled["motion"]["pages"][1]["spread"]["side"], "right")

    @unittest.skipUnless(Node, "Optional JavaScript verification uses Node")
    def test_packaged_javascript_parses(self):
        motion = ROOT/"assets/motion"
        self.page["motion"] = self.motion
        document = builder.render(self.load())
        for script in motion.glob("*.js"):
            subprocess.run([Node,"--check",str(script)],capture_output=True,check=True)
        for script in re.findall(r"<script>([\s\S]*?)</script>",document):
            subprocess.run([Node,"--check","-"], input=script.encode(), capture_output=True, check=True)

    @unittest.skipUnless(Node, "Optional numerical pose checks use Node")
    def test_transfer_and_custom_joint_are_independent_of_render_order(self):
        self.page["motion"] = self.motion
        scene = self.load()["motion"]["pages"][0]["scene"]
        code = (ROOT / "assets/motion/pose.js").read_text(encoding="utf8")
        code += "\nconst input = " + json.dumps(scene) + ";\n"
        code += """
const assert = require('node:assert/strict');
const clips = input.actions.map(o=>({...o,start:o.ms}));
Rig.prepare(input,clips);
const at=t=>Rig.sample(input,clips,t);
const snapshot=JSON.stringify(at(1730));
at(2400);at(101);at(1536);
assert.equal(JSON.stringify(at(1730)),snapshot);
for (let t=610;t<2510;t+=7) {
  const state=at(t),p=state.props.x;
  const hand=state.actors[t<1800?'a':'b'].nodes.hand;
  const grip=Rig.local(p.root,Rig.point(...p.model.grips[0]));
  assert.ok(Math.hypot(hand.x-grip.x,hand.y-grip.y)<1e-6);
}
for (const [t,id] of [[1800,'a'],[2510,'b']]) {
  for (const hand of ['hand','farHand']) {
    const before=at(t-1).actors[id].nodes[hand],after=at(t).actors[id].nodes[hand];
    assert.ok(Math.hypot(before.x-after.x,before.y-after.y)<.05);
  }
}
const loader={actors:[{id:'machine',rig:'free',at:[375,600],scale:.8,facing:'left',
  joints:[{id:'arm',at:[0,-175]},{id:'tip',at:[144,22],parent:'arm'}]}],
  props:[{id:'box',at:[221,431],angle:31,grips:[[5,-47]]}]};
const ops=[
 {action:'grab',target:'box',joint:'tip',start:0,span:600},
 {action:'keyframes',joint:'arm',start:610,span:1200,keys:[{t:0},{t:.6,angle:45},{t:1,angle:-31}]},
 {action:'release',target:'box',start:1850,span:300},
 {action:'moveTo',to:[642,610],start:1930,span:1000}
].map(o=>({...o,actor:'machine'}));
Rig.prepare(loader,ops);
for(let t=600;t<1850;t+=7) {
  const f=Rig.sample(loader,ops,t), tip=f.actors.machine.nodes.tip;
  const g=Rig.local(f.props.box.root,Rig.point(5,-47));
  assert.ok(Math.hypot(g.x-tip.x,g.y-tip.y)<1e-6);
}
assert.deepEqual(Rig.sample(loader,ops,1850).props.box.at,Rig.sample(loader,ops,3220).props.box.at);
"""
        r = subprocess.run([Node,"-"],input=code.encode(),capture_output=True)
        self.assertEqual(r.returncode,0,r.stderr.decode("utf-8","replace")[:700])

    def test_narrate_track_alignment_utf16_and_book_compilation(self):
        wav_bytes = _sample_wav_bytes()
        duration_ms, regions = narrator.detect_wav_regions(wav_bytes)
        self.assertEqual(duration_ms, 2200)
        self.assertEqual(len(regions), 2)

        text = "🌙天慢慢暗下来，小狐狸走过2026号桥。"
        track = narrator.build_track(text, duration_ms, regions)
        self.assertEqual(track["text"], text)
        self.assertEqual(track["duration"], 2200)
        words = track["words"]
        self.assertEqual(words[0]["text"], "天")
        self.assertEqual(words[0]["start"], 2)  # emoji takes 2 UTF-16 code units
        fox = next(w for w in words if w["text"] == "小")
        self.assertGreaterEqual(fox["ms"], 1200)  # snapped past the real pause
        self.assertTrue(any(w["text"] == "2026" for w in words))

        audio_dir = self.d / "配音"
        audio_dir.mkdir()
        (audio_dir / "p.wav").write_bytes(wav_bytes)
        (audio_dir / "p.json").write_text(json.dumps(track, ensure_ascii=False), encoding="utf-8")
        self.page["text"] = text
        self.page["motion"] = {"version": 2, "audio": "配音/p.wav", "track": "配音/p.json"}
        compiled = self.load()
        self.assertEqual(compiled["motion"]["pages"][0]["track"]["duration"], 2200)
        html_doc = builder.render(compiled)
        self.assertIn("media-src data:", html_doc)

    def test_narrate_voice_selection_discovery_and_overwrite_guard(self):
        home = self.d / "tts_home"
        voices_dir = home / "voices"
        voices_dir.mkdir(parents=True)
        wav_bytes = _sample_wav_bytes()
        for name in ("MOM_SOFT", "MOM_CLEAR", "CUSTOM_DAD"):
            (voices_dir / f"{name}.wav").write_bytes(wav_bytes)
            (voices_dir / f"{name}.txt").write_text("测试参考文本", encoding="utf-8")

        discovered = {v["name"]: v for v in narrator.discover_local_voices(home)}
        self.assertTrue(discovered["MOM_SOFT"]["installed"])
        self.assertTrue(discovered["MOM_CLEAR"]["installed"])
        self.assertTrue(discovered["CUSTOM_DAD"]["installed"])
        self.assertFalse(discovered["F3"]["installed"])

        self.story["narrationVoice"] = "MOM_CLEAR"
        self.story["pages"] = [
            dict(id="p1", title="页一", image="scene.png", text="夜晚安静下来。", alt="夜空", motion={"version": 2, "duration_ms": 1000}),
            dict(id="p2", title="页二", image="scene.png", text="星星眨眼睛。", alt="星星", narrationVoice="MOM_SOFT", motion={"version": 2, "duration_ms": 1000}),
        ]
        self.book.write_text(json.dumps(self.story, ensure_ascii=False), encoding="utf-8")
        out_dir = self.d / "配音输出"

        captured_voices = []

        def fake_local(items, **_kwargs):
            for item in items:
                captured_voices.append((item["id"], item["voice"]))
                Path(str(item["tmp_wav"])).write_bytes(wav_bytes)

        args = narrator.build_parser().parse_args([str(self.book), str(out_dir), "--tts-home", str(home)])
        with mock.patch.object(narrator, "synthesize_local", side_effect=fake_local):
            rows = narrator.narrate_book(args)
        self.assertEqual(captured_voices, [("p1", "MOM_CLEAR"), ("p2", "MOM_SOFT")])
        self.assertEqual(len(rows), 2)
        original_json = (out_dir / "p1.json").read_text(encoding="utf-8")

        # Existing output protected unless --replace is given
        with mock.patch.object(narrator, "synthesize_local", side_effect=fake_local):
            with self.assertRaisesRegex(ValueError, "已存在"):
                narrator.narrate_book(args)
        self.assertEqual((out_dir / "p1.json").read_text(encoding="utf-8"), original_json)

        # CLI --voice overrides book/page narrationVoice when --replace is provided
        captured_voices.clear()
        args_override = narrator.build_parser().parse_args(
            [str(self.book), str(out_dir), "--voice", "MOM_SOFT", "--replace", "--tts-home", str(home)]
        )
        with mock.patch.object(narrator, "synthesize_local", side_effect=fake_local):
            narrator.narrate_book(args_override)
        self.assertEqual(captured_voices, [("p1", "MOM_SOFT"), ("p2", "MOM_SOFT")])

        # Unsafe local voice name cannot traverse outside voices/
        bad_home = self.d / "bad_tts_home"
        (bad_home / "base" / "speech_tokenizer").mkdir(parents=True)
        (bad_home / "base" / "config.json").write_text(json.dumps({"tts_model_type": "base"}), encoding="utf-8")
        (bad_home / "base" / "speech_tokenizer" / "config.json").write_text("{}", encoding="utf-8")
        with self.assertRaisesRegex(ValueError, "音色名无效"):
            narrator.synthesize_local(
                [{"id": "p1", "text": "你好", "voice": "../escape", "tmp_wav": self.d / "x.wav"}],
                home=bad_home, temperature=0.65, seed=42,
            )

        # Unsafe page ID is rejected before synthesis
        self.story["pages"][0]["id"] = "../escape"
        self.book.write_text(json.dumps(self.story, ensure_ascii=False), encoding="utf-8")
        with self.assertRaisesRegex(ValueError, "文件名"):
            narrator.narrate_book(args_override)

    def test_spread_scene_compiles_validates_and_matches_handoff_pose(self):
        Image.new("RGB", (320, 120), "#537a5a").save(self.d / "pano.png")
        left_motion = {
            "version": 2, "spread": True, "duration_ms": 4000, "background": "pano.png",
            "actors": [{"id": "fox", "at": [400, 860], "scale": 1.3}],
            "props": [{"id": "umb", "at": [560, 820], "fill": "#c8493b", "size": [40, 140], "radius": 12, "grips": [[0, -35]]}],
            "actions": [
                {"action": "grab", "actor": "fox", "target": "umb", "hands": 1, "cue": 0, "duration_ms": 600},
                {"action": "lift", "actor": "fox", "target": "umb", "offset": [60, -160], "cue": 700, "duration_ms": 700},
                {"action": "carry", "actor": "fox", "to": [1720, 860], "cue": 1500, "duration_ms": 2300},
            ],
        }
        right_motion = {
            "version": 2, "continues": "cross", "duration_ms": 3000,
            "actions": [
                {"action": "carry", "actor": "fox", "to": [2280, 860], "cue": 0, "duration_ms": 1400},
                {"action": "place", "actor": "fox", "target": "umb", "to": [2400, 820], "cue": 1500, "duration_ms": 700},
                {"action": "wave", "actor": "fox", "cue": 2250, "duration_ms": 650},
            ],
        }
        self.story["pages"] = [
            dict(id="cross", title="过桥", image="scene.png", text="小狐狸抱着伞走过桥。", alt="左页", motion=left_motion),
            dict(id="arrive", title="到了", image="scene.png", text="桥那头已经亮起了灯。", alt="右页", motion=right_motion),
        ]
        compiled = self.load()
        p_left, p_right = compiled["motion"]["pages"]
        self.assertEqual(p_left["scene"]["view"], [0, 1440])
        self.assertEqual(p_right["scene"]["view"], [1440, 1440])
        self.assertEqual(p_left["spread"], {"partner": "arrive", "side": "left"})
        self.assertEqual(p_right["spread"], {"partner": "cross", "side": "right"})
        self.assertEqual(len(p_right["history"]), 3)
        self.assertTrue(all(h["ms"] < 0 for h in p_right["history"]))

        html_doc = builder.render(compiled)
        self.assertIn("motion-data", html_doc)

        if Node:
            for script in re.findall(r"<script>([\s\S]*?)</script>", html_doc):
                subprocess.run([Node, "--check", "-"], input=script.encode(), capture_output=True, check=True)
            pose_code = (ROOT / "assets/motion/pose.js").read_text(encoding="utf-8")
            check_js = pose_code + "\n" + f"const L = {json.dumps(p_left)}; const R = {json.dumps(p_right)};\n" + """
const assert = require('node:assert/strict');
const lc = L.scene.actions.map(a => ({...a, start: a.ms}));
Rig.prepare(L.scene, lc);
const endL = Rig.sample(L.scene, lc, L.track.duration);
const rh = R.history.map(a => ({...a, start: a.ms}));
const rc = R.scene.actions.map(a => ({...a, start: a.ms}));
Rig.prepare(R.scene, [...rh, ...rc]);
const startR = Rig.sample(R.scene, [...rh, ...rc], 0);
assert.ok(Math.hypot(endL.actors.fox.at[0] - startR.actors.fox.at[0], endL.actors.fox.at[1] - startR.actors.fox.at[1]) < 1e-4);
assert.equal(startR.props.umb.owner, 'fox');
assert.ok(startR.actors.fox.at[0] > 1440);
"""
            res = subprocess.run([Node, "-"], input=check_js.encode(), capture_output=True)
            self.assertEqual(res.returncode, 0, res.stderr.decode("utf-8", "replace")[:700])

        # Missing right continuation fails
        self.story["pages"] = [self.story["pages"][0]]
        with self.assertRaisesRegex(ValueError, "continues"):
            self.load()

        # Starting spread on right page (index 1) fails
        self.story["pages"] = [
            dict(id="intro", title="开场", image="scene.png", text="先看一眼。", alt="开场"),
            dict(id="cross", title="过桥", image="scene.png", text="跨页不能从右页开始。", alt="错位", motion=left_motion),
        ]
        with self.assertRaisesRegex(ValueError, "左页开始"):
            self.load()

        # Redefining actors on continuation page fails
        self.story["pages"] = [
            dict(id="cross", title="过桥", image="scene.png", text="左页。", alt="左页", motion=left_motion),
            dict(id="arrive", title="到了", image="scene.png", text="右页。", alt="右页",
                 motion={**right_motion, "actors": [{"id": "fox", "at": [1800, 860]}]}),
        ]
        with self.assertRaisesRegex(ValueError, "沿用左页的舞台"):
            self.load()

    def test_split_spread_crops_halves_and_protects_existing(self):
        pano = self.d / "全景.png"
        img = Image.new("RGB", (320, 120), "#2244aa")
        for x in range(160, 320):
            for y in range(120):
                img.putpixel((x, y), (200, 60, 40))
        img.save(pano)
        left, right = self.d / "左页.png", self.d / "右页.png"
        w, h = splitter.split(pano, left, right)
        self.assertEqual((w, h), (160, 120))
        with Image.open(left) as li, Image.open(right) as ri:
            self.assertEqual(li.size, (160, 120))
            self.assertEqual(ri.size, (160, 120))
            self.assertEqual(li.getpixel((80, 60)), (34, 68, 170))
            self.assertEqual(ri.getpixel((80, 60)), (200, 60, 40))
        with self.assertRaisesRegex(ValueError, "已存在"):
            splitter.split(pano, left, right)
        splitter.split(pano, left, right, replace=True)


if __name__ == "__main__":
    unittest.main()
