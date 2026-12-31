"""Production exports, deterministic rigs and offline reader interactions."""
from __future__ import annotations

from copy import deepcopy
from pathlib import Path
import importlib.util
import io
import json
import math
import os
import shutil
import struct
import subprocess
import sys
import tempfile
import unittest
from unittest import mock
import wave

from PIL import Image

SKILL = Path(__file__).resolve().parents[1] / "plugins/courseforge-picture-book/skills/courseforge-picture-book"
spec = importlib.util.spec_from_file_location("picture_book_builder", SKILL / "scripts/build_book.py")
builder = importlib.util.module_from_spec(spec)
spec.loader.exec_module(builder)


def glb(external=False):
    """A textured triangle with one deforming bone. Generated in memory, no model files in git."""
    raw, views, attributes = bytearray(), [], []

    def part(data):
        views.append({"buffer": 0, "byteOffset": len(raw), "byteLength": len(data)})
        raw.extend(data)
        raw.extend(b"\x00" * (-len(raw) % 4))
        return len(views) - 1

    def floats(values, kind, n, **fields):
        view = part(struct.pack("<%df" % len(values), *values))
        attributes.append(dict(bufferView=view, componentType=5126, type=kind, count=n, **fields))
        return len(attributes) - 1

    xyz = floats([-.6, 0, 0, .6, 0, 0, 0, 1, 0], "VEC3", 3, min=[-.6, 0, 0], max=[.6, 1, 0])
    uv = floats([0, 0, 1, 0, .5, 1], "VEC2", 3)
    weight = floats([1, 0, 0, 0] * 3, "VEC4", 3)
    attrs = {"POSITION": xyz, "TEXCOORD_0": uv, "WEIGHTS_0": weight, "JOINTS_0": len(attributes)}
    attributes.append(dict(bufferView=part(bytes(12)), componentType=5121, type="VEC4", count=3))
    times = floats([0, 1], "SCALAR", 2, min=[0], max=[1])
    poses = floats([0, 0, 0, 1, .4, 0], "VEC3", 2)
    image = io.BytesIO()
    Image.new("RGB", (4, 4), "#ffd680").save(image, format="PNG")
    texture = {"uri": "https://example.invalid/image"} if external else {
        "bufferView": part(image.getvalue()), "mimeType": "image/png"}
    doc = dict(asset={"version": "2.0"}, scene=0, scenes=[dict(nodes=[0, 1])],
               nodes=[dict(name="arm.socket"), dict(mesh=0, skin=0)], skins=[dict(joints=[0])],
               meshes=[dict(primitives=[dict(attributes=attrs, material=0)])],
               materials=[dict(doubleSided=True, pbrMetallicRoughness={
                   "baseColorTexture": {"index": 0}, "baseColorFactor": [.86, .21, .04, 1],
                   "metallicFactor": 0, "roughnessFactor": 1})],
               images=[texture], textures=[dict(source=0)],
               animations=[dict(name="tilt", samplers=[dict(input=times, output=poses)],
                                channels=[dict(sampler=0, target=dict(node=0, path="translation"))])],
               buffers=[dict(byteLength=len(raw))], bufferViews=views, accessors=attributes)
    data = json.dumps(doc).encode()
    data += b" " * (-len(data) % 4)
    return (struct.pack("<4sIII4s", b"glTF", 2, 28 + len(data) + len(raw), len(data), b"JSON")
            + data + struct.pack("<I4s", len(raw), b"BIN\0") + raw)


def act(name, at, span, **fields):
    return dict(action=name, cue=at, duration_ms=span, **fields)


def leaf(key, **fields):
    return dict(id=key, title=key, image="纸.png", text="快看！", alt="彩色图形", **fields)


def mesh_story(directory):
    (directory / "triangle.glb").write_bytes(glb())
    actor = dict(id="arm", at=[240, 230], model3d={
        "file": "triangle.glb", "clip": "tilt", "sockets": {"grip": "arm.socket"},
        "units": 100, "loop": False, "frame": 4, "resolution": 320})
    prop = dict(id="payload", at=[0, 0], size=[24, 16], fill="#20b0ad", grips=[[7, -3]],
                heldBy="arm", joint="grip", hands=1)
    return dict(id="shape", title="形状", cover="纸.png", pages=[
        leaf("one", motion=dict(size=[480, 360], actors=[actor], props=[prop],
                                duration_ms=1300, poster_ms=500))])


def save_book(d, story):
    Image.new("RGB", (480, 360), "#fcf7ee").save(d / "纸.png")
    src = d / "book.json"
    src.write_text(json.dumps(story, ensure_ascii=False), encoding="utf-8")
    return src


def two_leaves():
    actor = dict(id="helper", at=[150, 760], joints=[dict(
        id="trailing", parent="neck", follow=dict(lag_ms=120, settle_ms=460, swing=32))])
    prop = dict(id="tile", at=[500, 730], fill="#cc461d", size=[82, 60],
                mass=3, grips=[[-26, 4], [26, 4]])
    left = dict(spread=True, duration_ms=3200, actors=[actor], props=[prop], actions=[
        act("pickUp", 40, 1760, target="tile"), act("carry", 1820, 1380, target="tile", to=[1380, 760])])
    right = dict(continues="left", duration_ms=3150, actions=[
        act("carry", 0, 1160, target="tile", to=[2030, 760]),
        act("putDown", 1170, 1210, target="tile", to=[2130, 730])])
    return dict(id="testbook", title="搭一搭", cover="纸.png",
                pages=[leaf("left", motion=left), leaf("right", motion=right)])


def activity(kind):
    items = [dict(id=str(i), label=word, target=slot, hint="再看看", result=f"发现{word}",
                  box=[4+i*32, 22, 28, 56])
             for i, (word, slot) in enumerate([("甲", "左"), ("乙", "中"), ("丙", "右")])]
    return dict(type=kind, title="练习", items=items)


def timed(d):
    # A real PCM stream with two separated intervals, not a JS timer or a TTS request.
    rate = 8000
    with wave.open(str(d / "语音.wav"), "wb") as output:
        output.setparams((1, 2, rate, 0, "NONE", ""))
        output.writeframes(b"".join(struct.pack("<h", int(1000*math.sin(2*math.pi*330*i/rate))
                                            if 800 <= i < 2800 or 4800 <= i < 7600 else 0)
                                    for i in range(rate)))
    track = builder.companion("narrate").build_track("快看！", 1000, [(100, 350), (600, 950)])
    return dict(actors=[dict(id="a", at=[600, 730])], audio="语音.wav", track=track, speaker="a")


def blank_wav(width=2):
    data = io.BytesIO()
    with wave.open(data, "wb") as f:
        f.setparams((1, width, 8000, 0, "NONE", ""))
        f.writeframes((b"\x80" if width == 1 else b"\0" * width) * 8000)
    return data.getvalue()


class Features(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory(prefix="通用绘本 测试 ")
        self.addCleanup(tmp.cleanup)
        self.d = Path(tmp.name)

    def build(self, book):
        return builder.read_book(save_book(self.d, book))

    def run_rig(self, book, script):
        if not shutil.which("node"):
            self.skipTest("需要 Node.js")
        pages = json.dumps(self.build(book)["motion"]["pages"], ensure_ascii=False)
        rig = (SKILL / "assets/motion/pose.js").read_text(encoding="utf-8")
        code = rig + "\nconst pages=" + pages + ";\n" + """
            const assert=require('node:assert/strict');
            const timeline=p=>{
              const clips=[...(p.history||[]),...p.scene.actions].map(a=>({...a,start:a.ms,end:a.ms+a.span}));
              Rig.prepare(p.scene,clips);
              return t=>Rig.sample(p.scene,clips.filter(c=>c.ms<=t),t);
            };
        """ + script
        result = subprocess.run(["node", "-"], input=code.encode(), capture_output=True, timeout=15)
        self.assertEqual(result.returncode, 0, result.stderr.decode("utf-8", "replace")[-1300:])

    def test_cel_swap_is_discrete_and_reversible_on_either_leaf(self):
        story = two_leaves()
        left, right = (page["motion"] for page in story["pages"])
        model = left["actors"][0]
        model.update(rig="free", joints=[dict(id=joint) for joint in ("waiting", "smiling")],
                     custom=True, parts=[dict(on=joint, image="纸.png", size=[300, 200])
                                         for joint in ("waiting", "smiling")])
        left.update(props=[], actions=[])
        for idx, joint in enumerate(("waiting", "smiling")):
            frames = [dict(t=t, opacity=int(index % 2 == idx)) for index, t in enumerate((0, .25, .5, 1))]
            left["actions"].append(act("keyframes", 0, 3200, actor="helper", joint=joint,
                                       interpolation="step", keys=frames))
        right["actions"] = [act("keyframes", 0, 1000, actor="helper",
                                keys=[dict(t=0, x=0), dict(t=1, x=20)])]
        self.run_rig(story, """
            const a=timeline(pages[0]),b=timeline(pages[1]);
            function testPose(at, t, smiling){
              const n=at(t).actors.helper.nodes;
              assert.deepEqual([n.waiting.opacity,n.smiling.opacity],[1-smiling,smiling]);
            }
            for (const t of [0, 799.999, 800, 1200, 1599.99, 1600, 3199.99, 3200, 831, 10])
              testPose(a,t,Number(t>=800&&t<1600||t>=3200));
            testPose(b,0,1); testPose(b,500,1);
            assert.equal(b(500).actors.helper.root.x,160); // ordinary interpolation stays smooth
        """)
        for bad in (False, 1, None, "hold", "ease", [], {}):
            left["actions"][0]["interpolation"] = bad
            with self.subTest(value=bad), self.assertRaisesRegex(ValueError, "interpolation"):
                self.build(story)
        invalid = two_leaves()
        invalid["pages"][0]["motion"]["actions"][0]["interpolation"] = "step"
        with self.assertRaisesRegex(ValueError, "interpolation"):
            self.build(invalid)

    def test_narrow_frame_requires_a_focused_spread_and_valid_coordinates(self):
        story = two_leaves()
        left, right = [p["motion"] for p in story["pages"]]
        left.update(size=[2880, 1080], narrowFocus=["helper", "tile"])
        default = dict(scale=.82, anchorY=760)
        for frame in (default, dict(scale=.5, anchorY=0, panX=-720),
                      dict(scale=1, anchorY=1080, panX=720)):
            left["narrowFrame"] = frame
            pages = self.build(story)["motion"]["pages"]
            for page in pages:
                self.assertEqual(page["scene"]["narrowFrame"], {"panX": 0, **frame})
        for frame in (None, 1, [], {}, {"scale": .82}, {"anchorY": 760},
                      {**default, "zoom": 1}, {**default, "scale": .49},
                      {**default, "scale": 1.01}, {**default, "anchorY": -1},
                      {**default, "anchorY": 1081}, {**default, "panX": 721},
                      {**default, "panX": -721}):
            with self.subTest(frame=frame), self.assertRaisesRegex(ValueError, "narrowFrame"):
                left["narrowFrame"] = frame
                self.build(story)
        for field in ("scale", "anchorY", "panX"):
            for value in (True, "1", float("nan"), float("inf"), -float("inf"), 10**500):
                with self.subTest(field=field, value=value), self.assertRaisesRegex(
                        ValueError, "narrowFrame." + field):
                    left["narrowFrame"] = {**default, field: value}
                    self.build(story)
        left["narrowFrame"] = default
        right["narrowFrame"] = default
        with self.assertRaisesRegex(ValueError, "narrowFrame"):
            self.build(story)
        del right["narrowFrame"]
        del left["narrowFocus"]
        with self.assertRaisesRegex(ValueError, "narrowFocus"):
            self.build(story)
        for version in (1, 2):
            left.update(version=version, spread=False, narrowFocus=["helper"])
            with self.assertRaisesRegex(ValueError, "narrowFrame"):
                self.build(story)

    def test_narrow_frame_clamps_only_after_offset_and_uses_current_pose(self):
        story = two_leaves()
        story["pages"][0]["motion"].update(
            size=[2880, 1080], narrowFocus=["helper", "tile"],
            narrowFrame=dict(scale=.75, anchorY=840, panX=600))
        painter = (SKILL / "assets/motion/paint.js").read_text(encoding="utf-8")
        self.run_rig(story, painter + """
            const s=pages[0].scene, a=timeline(pages[0]), b=timeline(pages[1]);
            const first=a(0);
            // Initial midpoint (150+500)/2 = 325. Clamp after adding 600.
            assert.equal(StageArt.viewLeft(s,first),205);
            assert.deepEqual(StageArt.foregroundFrame(s,205),{scale:.75,x:231.25,y:210});
            assert.equal(StageArt.viewLeft({...s,narrowFrame:undefined},first),0);
            const last=a(3200), next=b(0);
            assert.equal(StageArt.viewLeft(s,last),StageArt.viewLeft(pages[1].scene,next));
            const start=StageArt.viewLeft(s,a(2000));
            const far=StageArt.viewLeft(s,b(2800));
            assert.equal(far,1440);
            assert.equal(StageArt.viewLeft(s,a(2000)),start);
            assert.equal(StageArt.viewLeft({...s,narrowFrame:{...s.narrowFrame,panX:-720}},first),0);
        """)

    def test_grips_foot_plant_secondary_motion_and_history(self):
        self.run_rig(two_leaves(), """
            const a=timeline(pages[0]),b=timeline(pages[1]);
            const before=a(3200),after=b(0);
            for(const tag of ['foot','farFoot','hand','farHand','trailing']){
              const old=before.actors.helper.nodes[tag],next=after.actors.helper.nodes[tag];
              assert.ok(['x','y','angle','sx','sy'].every(k=>Math.abs(old[k]-next[k])<1e-8),tag);
            }
            assert.equal(before.props.tile.owner,'helper');
            assert.deepEqual(before.props.tile.at,after.props.tile.at);
            assert.equal(b(2600).props.tile.owner,null);
            assert.deepEqual(b(2600).props.tile.at,[2130,730]);
            const deflection=t=>b(t).actors.helper.nodes.trailing.angle-b(t).actors.helper.nodes.neck.angle;
            assert.ok(Math.abs(deflection(1210))>1);
            assert.equal(deflection(3100),0);
            assert.ok(a(1060).actors.helper.bend>.25);
            const snapshot=b(830).actors.helper.nodes;
            b(1600);a(100);assert.deepEqual(snapshot,b(830).actors.helper.nodes);
            let previous=null,planted=0;
            for(let t=1850;t<3170;t+=10){
              const w=a(t),c=w.actors.helper,p=w.props.tile;
              for(const [idx,tag] of ['hand','farHand'].entries()){
                const pt=Rig.local(p.root,Rig.point(...p.model.grips[idx]));
                assert.ok(Math.hypot(pt.x-c.nodes[tag].x,pt.y-c.nodes[tag].y)<.001);
              }
              const pos=[c.nodes.foot.x,c.nodes.farFoot.x];
              if(previous&&pos.some((x,i)=>Math.abs(x-previous[i])<.01))planted++;
              previous=pos;
            }
            assert.ok(planted>117);
        """)

    def test_move_item_react_handover_trace_and_layers(self):
        d = two_leaves()
        left = d["pages"][0]["motion"]
        del left["spread"]
        d["pages"] = d["pages"][:1]
        left["duration_ms"] = 10000
        left["actors"].append(dict(id="other", at=[1160, 760], facing="left"))
        left["props"][0].update(tip=[10, 20])
        left["layers"] = [dict(id="shape", size=[24, 10], plane="back", fill="green", opacity=0)]
        params = dict(actor="helper", target="tile")
        left["actions"] = [
            act("inspect", 0, 620, **params),
            act("moveItem", 630, 3400, to=[920, 730], **params),
            act("pickUp", 4190, 1360, approach=False, **params),
            act("trace", 5800, 1300, points=[[915, 620], [920, 590], [960, 610]], **params),
            act("walkTo", 6050, 1000, actor="helper", to=[850, 760]),
            act("handOver", 7400, 1260, toActor="other", **params),
            act("change", 7300, 900, target="shape", opacity=1, scale=1.8)]
        self.run_rig(d, """
            const at=timeline(pages[0]);
            assert.ok(at(200).actors.helper.bend>0);
            assert.equal(at(3000).props.tile.owner,'helper');
            assert.deepEqual(at(4100).props.tile.at,[920,730]);
            assert.equal(at(4100).props.tile.owner,null);
            const w=at(6810),p=w.props.tile,point=Rig.local(p.root,Rig.point(10,20));
            const tip=w.traces[0].path.at(-1);
            assert.ok(Math.hypot(point.x-tip[0],point.y-tip[1])<1e-6);
            assert.deepEqual(at(7100).traces[0].path.at(-1),[960,610]);
            assert.deepEqual(at(7100).props.tile.at,[950,590]);
            assert.equal(at(8500).props.tile.owner,'other');
            assert.equal(at(8600).actors.helper.grip,null);
            assert.equal(at(7360).props.shape.model.z,-300);
            assert.equal(at(7750).props.shape.alpha,.5);
            assert.equal(at(8300).props.shape.root.sx,1.8);
        """)

    def test_voice_gaps_and_mouth_follow_same_intervals(self):
        motion = timed(self.d)
        n = builder.companion("narrate")
        duration, regions = n.detect_wav_regions((self.d / "语音.wav").read_bytes())
        self.assertEqual((duration, regions), (1000, [(100, 350), (600, 950)]))
        self.assertEqual([(w["ms"], w["stop"]) for w in motion["track"]["words"]], regions)
        story = dict(id="pause", title="停顿", cover="纸.png", pages=[leaf("one", motion=motion)])
        self.run_rig(story, """
            const at=timeline(pages[0]);
            for(const t of [0,82,350,480,590,960,1000])assert.equal(at(t).actors.a.mouth,0);
            assert.ok(at(220).actors.a.mouth>.9&&at(770).actors.a.mouth>.9);
        """)
        motion["track"]["words"][0]["stop"] = 700
        with self.assertRaisesRegex(ValueError, "发音区间重叠"):
            self.build(story)

    def test_storyboard_works_before_assets_and_reports_discontinuity(self):
        planner = builder.companion("storyboard")
        draft = two_leaves()
        draft["pages"][0].update(text="它捡起垫片。", shot=dict(place="室内", goal="找零件", after="拿稳"))
        draft["pages"][1].update(text="轻轻放下。", shot=dict(place="室外"))
        src = self.d / "计划.json"
        src.write_text(json.dumps(draft, ensure_ascii=False), encoding="utf-8")
        title, rows = planner.plan(src)
        self.assertEqual(rows[0]["closing"], rows[1]["opening"])
        self.assertEqual(rows[1]["closing"], {})
        self.assertIn("pickUp", rows[0]["hints"][0][0])
        self.assertIn("地点切换", str(rows[1]["warnings"]))
        self.assertIn("垫片", planner.markdown(title, rows))
        output = self.d / "计划.md"
        command = [sys.executable, str(SKILL / "scripts/storyboard.py"), str(src), str(output)]
        subprocess.run(command, check=True, capture_output=True)
        prior = output.read_bytes()
        self.assertNotEqual(subprocess.run(command, capture_output=True).returncode, 0)
        self.assertEqual(output.read_bytes(), prior)

    def test_mesh_bindings_deduplication_and_validation(self):
        story = mesh_story(self.d)
        motion = story["pages"][0]["motion"]
        copy = deepcopy(motion["actors"][0])
        copy["id"] = "other"
        copy["model3d"].update(clip=None, actions={"walkTo": "tilt"})
        motion["actors"].append(copy)
        motion["actions"] = [act("motionClip", 0, 1000, actor="other", clip="tilt", hold=True)]
        b = self.build(story)
        self.assertEqual(len(b["motion"]["pool"]), 1)
        binding = b["motion"]["pages"][0]["scene"]["actors"][0]["model3d"]
        self.assertEqual(binding["sockets"]["grip"], 0)
        self.assertEqual(binding["clip"], 0)
        html = builder.render(b)
        self.assertIn("three.js authors", html)
        self.assertIn("connect-src 'none'", html)
        self.assertNotIn("triangle.glb", html)
        self.assertNotIn("three.js authors", builder.render(self.build(two_leaves())))
        copy["model3d"]["sockets"]["grip"] = "invalid"
        with self.assertRaisesRegex(ValueError, "挂点"):
            self.build(story)
        for binary in (glb(True), glb()[:-20], b"abc"):
            (self.d / "triangle.glb").write_bytes(binary)
            with self.assertRaisesRegex(ValueError, "GLB"):
                self.build(story)

    def test_invalid_instructions_rejected_before_export(self):
        for patch, error in [
            ({"actions": [act("pickUp", 0, 300, target="missing")]}, "道具"),
            ({"actions": [act("putDown", 0, 600, target="tile", to=[90, 620])]}, "抓住"),
            ({"actions": [act("moveItem", 0, 800, target="tile")]}, "落点"),
            ({"actions": [act("trace", 0, 700, target="tile", points=[[2, 3], [2, 5]])]}, "运笔"),
            ({"actions": [act("change", 0, 200, target="tile", opacity=2)]}, "opacity"),
            ({"layers": [dict(id="other", plane="near")]}, "plane"),
            ({"obstacles": [dict(id="x", rect=[0, 0, 3, 2], targets=["absent"])]}, "对象"),
        ]:
            with self.subTest(error=error):
                story = two_leaves()
                story["pages"][0]["motion"].update(patch)
                with self.assertRaisesRegex(ValueError, error):
                    self.build(story)

    def test_lite_and_caption_options_leave_unconfigured_books_alone(self):
        story = two_leaves()
        legacy = self.build(story)
        self.assertNotIn("captionMode", legacy)
        self.assertNotIn("quality", legacy["motion"]["pages"][0]["scene"])
        story["playback"] = dict(captions="off", quality="lite")
        result = self.build(story)
        self.assertEqual(result["captionMode"], "off")
        self.assertTrue(all(p["scene"].get("quality") == "lite" for p in result["motion"]["pages"]))
        story["pages"] = [leaf("static")]
        self.assertNotIn("motion", self.build(story))
        story["playback"].update(continuous=True)
        self.assertEqual(self.build(story)["motion"]["pages"], [])

    def test_attached_item_across_spine_with_late_joint_motion_and_seek(self):
        # The socket starts moving *after* place starts. Its last frame, not
        # the position when the action was queued, determines the landing.
        arm = dict(id="arm", at=[300, 600], rig="free", joints=[
            dict(id="hook", at=[60, -60])], parts=[dict(on="hook", shape="rect", size=[20, 20])])
        load = dict(id="load", at=[350, 544], grips=[[10, -4]], fill="red")
        start = dict(spread=True, actors=[arm], props=[load], duration_ms=800, actions=[
            act("grab", 0, 300, joint="hook", target="load", hands=1)])
        end = dict(continues="left", duration_ms=1600, actions=[
            act("putDown", 0, 1000, target="load", joint="hook", hands=1, to=[450, 584]),
            act("keyframes", 110, 500, joint="hook", keys=[dict(t=0), dict(t=1, x=100, y=40)]),
            act("keyframes", 730, 500, joint="hook", keys=[dict(t=0, x=100, y=40), dict(t=1)])])
        story = dict(id="transfer", title="落地", cover="纸.png",
                     pages=[leaf("left", motion=start), leaf("right", motion=end)])
        self.run_rig(story, """
          const at=timeline(pages[1]);
          for(const t of [0,100,170,602,310,609,50]){
            const w=at(t),p=w.props.load,c=w.actors.arm.nodes.hook;
            assert.equal(p.link.joint,'hook');
            const g=Rig.local(p.root,Rig.point(10,-4));
            assert.ok(Math.hypot(g.x-c.x,g.y-c.y)<1e-6);
          }
          for(const t of [610,740,1520,610]){
            const p=at(t).props.load;
            assert.equal(p.owner,null);assert.deepEqual(p.at,[450,584]);
          }
        """)
        end["actions"][0]["joint"] = "root"
        with self.assertRaisesRegex(ValueError, "持物挂点"):
            self.build(story)

    def test_silence_does_not_create_words_or_overwrite_prior_outputs(self):
        narrator = builder.companion("narrate")
        for width in (1, 2, 3, 4):
            duration, regions = narrator.detect_wav_regions(blank_wav(width))
            self.assertEqual((duration, regions), (1000, []))
            self.assertEqual(narrator.build_track("快看！", duration, regions)["words"], [])
        self.assertTrue(narrator.build_track("快看！", 1000)["words"])
        motion = timed(self.d)
        normal = (self.d / motion["audio"]).read_bytes()
        story = dict(id="audio", title="试听", cover="纸.png",
                     pages=[leaf("one", motion=motion), leaf("two", motion=motion)])
        src = save_book(self.d, story)
        out = self.d / "朗读"
        out.mkdir()
        previous = out / "one.wav"
        previous.write_bytes(b"preserve")
        args = narrator.build_parser().parse_args([str(src), str(out), "--replace"])

        def synthesize(items, **kwargs):
            for item in items:
                Path(item["tmp_wav"]).write_bytes(blank_wav() if item["id"] == "two" else normal)

        with mock.patch.object(narrator, "synthesize_local", side_effect=synthesize):
            with self.assertRaisesRegex(ValueError, "two.*声音"):
                narrator.narrate_book(args)
        self.assertEqual(previous.read_bytes(), b"preserve")
        self.assertEqual(list(out.iterdir()), [previous])

    def test_attachment_transfers_only_when_receiver_makes_contact(self):
        arm = dict(id="a", at=[400, 540], rig="free", joints=[dict(id="tip", at=[110, -60])],
                   parts=[dict(on="tip", shape="rect", size=[25, 15])])
        actors = [arm, dict(id="b", at=[640, 710], facing="left")]
        load = dict(id="rod", at=[510, 480], fill="teal", grips=[[3, -6]],
                    joint="tip", heldBy="a", offset=[-7, 5], hands=1)
        motions = [act("handOver", 0, 1000, actor="a", toActor="b", target="rod", joint="tip", hands=1),
                   act("keyframes", 300, 500, actor="a", joint="tip", keys=[dict(t=0), dict(t=1, x=32, y=22)])]
        scene = dict(duration_ms=1450, actors=actors, props=[load], actions=motions)
        self.run_rig(dict(id="pass", title="接住", cover="纸.png", pages=[leaf("one", motion=scene)]), """
          const at=timeline(pages[0]);
          for(const t of [0,220,545,799,800,830,1220,795]){
            const {actors,props}=at(t),p=props.rod;
            assert.equal(p.owner,t<800?'a':'b');
            const dest=Rig.local(p.root,Rig.point(3,-6));
            const source=Rig.local(actors.a.nodes.tip,Rig.point(-7,5));
            if(t<800)assert.ok(Math.hypot(dest.x-source.x,dest.y-source.y)<1e-6);
            const hand=actors.b.nodes.hand;
            if(t>=795)assert.ok(Math.hypot(dest.x-hand.x,dest.y-hand.y)<1e-6);
          }
          assert.ok(Math.abs(at(799.99).props.rod.at[0]-at(800).props.rod.at[0])<.001);
        """)

    def test_activity_revision_includes_the_local_artwork(self):
        quiz = activity("explore")
        quiz["board"] = "底图.png"
        quiz["items"][0].update(image="选项.png", after="反馈.png")
        story = dict(id="exercise", title="找找看", cover="纸.png",
                     pages=[leaf("a", activity=quiz), leaf("b", activity=activity("match"))])
        files = [self.d / name for name in ("底图.png", "选项.png", "反馈.png")]
        for path in files:
            Image.new("RGB", (24, 18), "blue").save(path)

        def revisions():
            return [p["activity"]["revision"] for p in self.build(story)["pages"]]

        before = revisions()
        self.assertEqual(before, revisions())
        for path in files:
            Image.new("RGB", (24, 18), "red").save(path)
            after = revisions()
            self.assertNotEqual(after[0], before[0])
            self.assertEqual(after[1], before[1])
            before = after

    def test_activities_are_opt_in_and_safe(self):
        d = dict(id="demo", title="练习", cover="纸.png", pages=[leaf("one")])
        self.assertNotIn("CourseForgeActivity=function", builder.render(self.build(d)))
        for name in ("sequence", "assemble", "match", "explore", "cause"):
            data = activity(name)
            d["pages"][0]["activity"] = data
            data["prompt"] = "</script><script>alert(1)</script>"
            saved = self.build(d)
            self.assertNotIn("motion", saved)
            self.assertNotIn(data["prompt"], builder.render(saved))
            code = saved["pages"][0]["activity"]["revision"]
            data["items"][0]["label"] = "修订"
            self.assertNotEqual(self.build(d)["pages"][0]["activity"]["revision"], code)
            data["items"][0]["id"] = data["items"][1]["id"]
            with self.assertRaisesRegex(ValueError, "重复"):
                self.build(d)
        for bad in (dict(board="../other.png"), dict(onclick="bad"), dict(board="https://example.invalid/")):
            d["pages"][0]["activity"] = {**activity("match"), **bad}
            with self.assertRaises(ValueError):
                self.build(d)
        for bad in (dict(continuous="yes"), dict(captions="any"), dict(staticPageMs=-1), dict(quality="high")):
            d["playback"] = bad
            with self.assertRaises(ValueError):
                self.build(d)


@unittest.skipUnless(os.environ.get("TEST_COURSEFORGE") == "1", "离线试读需要 Playwright 和 Chrome")
class OfflineFeatures(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory(prefix="离线动态书 ")
        self.addCleanup(tmp.cleanup)
        self.d = Path(tmp.name)

    def audit(self, story, *args, failure=False):
        src = save_book(self.d, story)
        doc = self.d / "输出.html"
        doc.write_text(builder.render(builder.read_book(src)), encoding="utf-8")
        report = self.d / "检查.json"
        command = [sys.executable, str(SKILL / "scripts/audit_book.py"), str(src),
                   "--html", str(doc), "--channel", "chrome", "--report", str(report), *args]
        result = subprocess.run(command, capture_output=True, timeout=150)
        self.assertTrue(report.is_file(), result.stderr.decode("utf-8", "replace")[-600:])
        data = json.loads(report.read_text(encoding="utf-8"))
        self.assertEqual(result.returncode, int(failure), data)
        return data

    def test_narrow_frame_projects_attachments_layers_and_ink_but_not_paper(self):
        from playwright.sync_api import sync_playwright

        def motion(first):
            frames = [dict(t=0, x=0 if first else 40), dict(t=1, x=40 if first else 0)]
            return dict(duration_ms=800, actions=[
                act("keyframes", 0, 800, actor="arm", joint="hook", keys=frames),
                act("keyframes", 0, 800, actor="edge", keys=[dict(t=0), dict(t=1)])])

        arm = dict(id="arm", at=[430, 230], rig="free", shadow=True,
                   joints=[dict(id="hook", at=[240, -90])], parts=[
                       dict(shape="rect", at=[0, -40], size=[40, 20], fill="#da2424"),
                       dict(shape="rect", on="hook", at=[10, 0], size=[20, 20], fill="#da2424")])
        load = dict(id="load", at=[660, 140], grips=[[10, 0]], size=[20, 20],
                    heldBy="arm", joint="hook", hands=1, fill="#175bee")
        # Outside the original crop [230,710), inside after projection. The
        # inspector must evaluate the same narrow viewport as the reader.
        edge = dict(id="edge", rig="free", at=[850, 20], shadow=False,
                    parts=[dict(shape="rect", size=[30, 30], fill="#368740")])
        layer = dict(id="flag", at=[770, 60], size=[24, 24], fill="#992277",
                     plane="front", pivot=[.5, .5])
        left = dict(**motion(True), spread=True, size=[960, 360], background="纸.png",
                    paper="#44CCDD", actors=[arm, edge], props=[load], layers=[layer],
                    narrowFocus=["arm"], narrowFrame=dict(scale=.5, anchorY=300, panX=40))
        story = dict(id="frame", title="举起来", cover="纸.png", pages=[
            leaf("left", motion=left), leaf("right", motion=dict(**motion(False), continues="left"))])
        report = self.audit(story, "--strict")
        self.assertEqual(report["review"], 0)
        data = builder.read_book(self.d / "book.json")["motion"]
        code = "(function(){\n" + builder.stage_source(data) + """
            window.sample=async data=>{
              const frames=[],legacy=[],staticChecks=[];
              for(const p of data.pages){
                const cv=document.createElement('canvas'),score=compile(p);
                const draw=await createScene(p,data.pool,cv,new Map());
                const at=t=>[...score.history,...score.clips.filter(c=>c.scheduled<=t)];
                const rgba=(x,y)=>Array.from(cv.getContext('2d').getImageData(x,y,1,1).data);
                const signature=t=>{
                  draw(t,at(t),p.scene,true);
                  return cv.toDataURL();
                };
                const middle=signature(400),start=signature(0),end=signature(800);
                const again=signature(400);
                // The 20-unit grip at a .5 scale and its neighbouring hook
                // must share exactly the same edge at x=350 at this instant.
                frames.push({start,end,replay:again===middle,
                  corner:rgba(1,1),inside:rgba(220,245),outside:rgba(208,245),
                  load:rgba(349,220),hook:rgba(351,220),edge:rgba(430,160),
                  layer:rgba(390,180),shadow:rgba(220,265)});
                draw(800,[...at(800),{actor:'arm',target:'load',action:'trace',start:0,span:800,
                     from:[660,140],points:[[400,70],[500,70]],distances:[0,100],length:100,
                     color:'#762731',width:10}],p.scene,true);
                frames.at(-1).ink=rgba(230,185);
                const plain=JSON.parse(JSON.stringify(p));
                delete plain.scene.narrowFrame;
                const old=document.createElement('canvas');
                const drawOld=await createScene(plain,data.pool,old,new Map());
                draw(400,at(400));drawOld(400,at(400));
                legacy.push(old.toDataURL()===cv.toDataURL());
                staticChecks.push((await posterFor(p,data.pool,400))===(await posterFor(plain,data.pool,400)));
              }
              const seam=frames[0].end===frames[1].start;
              for(const f of frames){delete f.start;delete f.end;}
              return {frames,seam,legacy,staticChecks};
            };
        })()"""
        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel="chrome")
            try:
                page = browser.new_page(offline=True)
                page.add_script_tag(content=code)
                # Check the actual reader too, so the narrow-only paint flag
                # cannot regress while the lower-level projection still passes.
                reader = browser.new_page(offline=True, viewport={"width": 375, "height": 812})
                reader.set_default_timeout(6000)
                reader.goto((self.d / "输出.html").as_uri())
                for number, key in enumerate(("left", "right"), 1):
                    reader.evaluate("key=>CourseForgeBookReader.goTo(key,false)", key)
                    reader.wait_for_function("""n=>{const s=CourseForgeBookMotion.read();
                        return !s.folding&&s.active===n&&s.pages[n-1].loaded}""", arg=number)
                    reader.evaluate("CourseForgeBookMotion.seek(400,false)")
                    canvas = reader.locator(f'.sheet[data-slot="{number}"] .leaf-canvas').first
                    actual = canvas.evaluate("""c=>Array.from(c.getContext('2d')
                        .getImageData(349,220,1,1).data)""")
                    self.assertEqual(actual, [23, 91, 238, 255])

                summary = page.evaluate("sample", data)
            finally:
                browser.close()
        self.assertTrue(summary["seam"])
        self.assertTrue(all(summary["legacy"]))
        self.assertTrue(all(summary["staticChecks"]))
        for row in summary["frames"]:
            self.assertTrue(row["replay"])
            self.assertEqual(row["corner"], [252, 247, 238, 255])
            self.assertEqual(row["outside"], row["corner"])
            self.assertEqual(row["inside"], [218, 36, 36, 255])
            self.assertEqual(row["load"], [23, 91, 238, 255])
            self.assertEqual(row["hook"], row["inside"])
            self.assertEqual(row["edge"], [54, 135, 64, 255])
            self.assertEqual(row["layer"], [153, 34, 119, 255])
            self.assertLess(row["shadow"][0], row["corner"][0])
            self.assertEqual(row["ink"], [118, 39, 49, 255])

    def test_kinematics_seam_and_posters(self):
        story = two_leaves()
        src = save_book(self.d, story)
        for p in story["pages"]:
            p["image"] = p["id"] + ".png"
        save_book(self.d, story)
        command = [sys.executable, str(SKILL / "scripts/render_posters.py"), str(src), "--channel", "chrome"]
        subprocess.run(command, check=True, capture_output=True, timeout=40)
        self.assertTrue((self.d / "right.png").is_file())
        frames = self.d / "抽查"
        data = self.audit(story, "--frames", str(frames))
        self.assertEqual(data["scenes"][1]["seamDifference"], 0)
        for scene in data["scenes"]:
            self.assertGreater(scene["holds"], 3)
            self.assertGreater(scene["plants"], 0)
            self.assertLess(scene["maxGripError"], .0001)
            self.assertLess(scene["maxFootSlide"], .01)
        self.assertEqual(len(list(frames.glob("*.jpg"))), 10)

    def test_inspector_detects_forbidden_contact_and_occlusion(self):
        story = two_leaves()
        m = story["pages"][0]["motion"]
        m["obstacles"] = [dict(id="barrier", rect=[10, 750, 290, 15], targets=["helper"], joints=["foot"])]
        m["layers"] = [dict(id="front", plane="front", at=[0, 0], size=[290, 830], fill="#ee7722")]
        data = self.audit(story, failure=True)
        reasons = {item["code"] for item in data["scenes"][0]["issues"]}
        self.assertTrue({"obstacle", "occlusion"} <= reasons, reasons)

    def test_verify_each_trip_including_low_fps_blinks_slopes_and_intentional_slides(self):
        actions = [
            act("moveTo", 0, 1400, id="glide", to=[950, 740]),
            act("blink", 300, 170), act("wave", 350, 660),
            act("walkTo", 1400, 940, id="back", to=[280, 800]),
            act("runTo", 2340, 730, id="dash", to=[1150, 800]),
            act("moveTo", 3100, 800, id="skate", gait="slide", to=[600, 800])]
        motion = dict(duration_ms=3900, actors=[dict(id="actor", at=[130, 740])], actions=actions)
        story = dict(id="trips", title="来回", cover="纸.png", pages=[leaf("one", motion=motion, shot=dict(
            goal="从起点走到终点", place="运动场", after="回到中线", background="两条线"))])
        cutout = dict(id="flat", at=[120, 740], custom=True,
                      parts=[dict(shape="rect", at=[0, -100], size=[50, 200])])
        story["pages"].append(leaf("flat", motion=dict(duration_ms=800, actors=[cutout],
                                   actions=[act("walkTo", 0, 800, to=[780, 740])])))
        data = self.audit(story, "--fps", "1", "--strict", failure=True)
        self.assertEqual(data["errors"], 0)
        self.assertFalse(data["scenes"][1]["gaits"][0]["rendered"])
        self.assertEqual(data["scenes"][1]["issues"][0]["code"], "rigid")
        scene = data["scenes"][0]
        self.assertEqual([i["code"] for i in scene["issues"]], ["rigid"])
        self.assertIn("glide", scene["issues"][0]["detail"])
        self.assertTrue(data["editorial"])
        self.assertLess(scene["maxFootSlide"], .01)
        self.assertGreater(scene["plants"], 0)
        legs = {c["clip"]: c for c in scene["gaits"]}
        self.assertEqual(set(legs), {"glide", "back", "dash"})
        self.assertEqual(legs["glide"]["lift"], [0, 0])
        for step in ("back", "dash"):
            self.assertGreater(min(legs[step]["lift"]), 10)
            self.assertGreater(legs[step]["switches"], 0)
            self.assertGreater(min(legs[step]["supports"]), 0)

    def test_visibility_checks_crop_and_composite_vector_layers(self):
        left = dict(duration_ms=1050, spread=True, size=[1920, 720],
                    actors=[dict(id="actor", at=[1250, 555])],
                    actions=[act("walkTo", 0, 1050, to=[1680, 555])])
        right = dict(continues="left", duration_ms=600, actions=[act("nod", 0, 530)])
        part = dict(shape="rect", size=[960, 720], at=[480, 360], fill="#7d5130")
        front = dict(id="screen", plane="front", parts=[part])
        blocked = dict(duration_ms=800, size=[960, 720], actors=[dict(id="actor", at=[435, 555])],
                       actions=[act("nod", 0, 760)], layers=[front])
        clear = deepcopy(blocked)
        clear["layers"][0]["parts"][0]["opacity"] = .1
        clear["layers"].append(dict(id="behind", plane="front", z=-300, parts=[part]))
        story = dict(id="visibility", title="视野", cover="纸.png", pages=[
            leaf("left", motion=left), leaf("right", motion=right), leaf("occluded", motion=blocked),
            leaf("clear", motion=clear), leaf("focused", motion={**left, "narrowFocus": ["actor"]}),
            leaf("following", motion={**right, "continues": "focused"})])
        scenes = self.audit(story)["scenes"]
        self.assertEqual(scenes[1]["seamDifference"], 0)
        self.assertEqual([{i["code"] for i in s["issues"]} for s in scenes],
                         [{"viewport"}, set(), {"occlusion"}, set(), set(), set()])
        self.assertEqual(scenes[5]["seamDifference"], 0)
        from playwright.sync_api import sync_playwright
        with sync_playwright() as pw:
            b = pw.chromium.launch(channel="chrome")
            try:
                tab = b.new_page(offline=True, viewport={"width": 375, "height": 820})
                tab.set_default_timeout(6000)
                tab.goto((self.d / "输出.html").as_uri())
                # Count painted pixels on the real single-page canvas. The
                # default crop remains unchanged, even in the same book.
                for n, key, expected in ((1, "left", False), (5, "focused", True), (6, "following", True)):
                    tab.evaluate("id=>CourseForgeBookReader.goTo(id,false)", key)
                    tab.wait_for_function("""i=>{const s=CourseForgeBookMotion.read()
                        return !s.folding&&s.active===i&&s.pages[i-1].loaded}""", arg=n)
                    tab.evaluate("CourseForgeBookMotion.seek(320,false)")
                    painted = tab.locator(f'.sheet[data-slot="{n}"] .leaf-canvas').first.evaluate("""cv=>{
                        const pix=cv.getContext('2d').getImageData(0,0,cv.width,cv.height).data;
                        return pix.some((c,i)=>i%4===0&&c<200);
                    }""")
                    self.assertEqual(painted, expected)
            finally:
                b.close()
        left["narrowFocus"] = ["missing"]
        with self.assertRaisesRegex(ValueError, "narrowFocus"):
            builder.read_book(save_book(self.d, story))

    def test_glb_place_tracks_socket_and_reports_unreachable_landing(self):
        story = mesh_story(self.d)
        motion = story["pages"][0]["motion"]
        # The fixture linearly moves the socket by (100, -40) in 1000 ms.
        # putDown releases at 610 ms. The grip is (7, -3) from the pivot.
        motion["actions"] = [act("putDown", 0, 1000, joint="grip", hands=1,
                                 target="payload", to=[294, 208.6])]
        other = deepcopy(motion)
        other["actions"][0].update(to=[380, 260])
        story["pages"].append(leaf("two", motion=other))
        one, two = self.audit(story, "--cpu", failure=True)["scenes"]
        self.assertEqual(one["issues"], [])
        self.assertLess(one["maxPlacementError"], .001)
        for scene in (one, two):
            self.assertGreater(scene["holds"], 7)
            self.assertLess(scene["maxGripError"], .001)
        self.assertEqual([i["code"] for i in two["issues"]], ["placement"])
        self.assertGreater(two["maxPlacementError"], 80)

    def test_silent_recording_does_not_animate_the_mouth_or_light_stale_words(self):
        silent = timed(self.d)
        (self.d / silent["audio"]).write_bytes(blank_wav())
        demo = deepcopy(silent)
        del demo["audio"]
        story = dict(id="voicing", title="静默", cover="纸.png", pages=[
            leaf("one", motion=silent), leaf("two", motion=demo)], playback=dict(continuous=True, captions="spoken"))
        result = self.audit(story, "--playthrough", failure=True)
        self.assertEqual(result["errors"], 1)
        self.assertEqual(result["scenes"][0]["issues"][0]["code"], "silent-audio")
        for r in result["readers"]:
            self.assertEqual(r["issues"], [])
            self.assertGreater(r["playthrough"]["spoken"], 0)  # explicit, timed, soundless demo
        tracks = builder.read_book(self.d / "book.json")["motion"]["pages"]
        self.assertEqual(tracks[0]["scene"]["actions"][0]["sounds"], [])
        self.assertEqual(len(tracks[1]["scene"]["actions"][0]["sounds"]), 2)

    def test_audio_silence_full_run_and_final_static_leaf(self):
        m = timed(self.d)
        story = dict(id="mixed", title="停与走", cover="纸.png", pages=[
            leaf("start", motion=m), leaf("rest"), leaf("again", motion=m), leaf("last")],
            playback=dict(captions="spoken", continuous=True, staticPageMs=390))
        data = self.audit(story, "--playthrough")
        for r in data["readers"]:
            self.assertEqual(r["playthrough"]["audio"], ["start", "again"])
            self.assertEqual(r["playthrough"]["active"], [1, 2, 3, 4])
            self.assertGreater(r["playthrough"]["hidden"], 10)
            self.assertGreater(r["playthrough"]["spoken"], 10)
            self.assertTrue(r["reopened"])

    def test_mesh_pixels_and_socket_are_time_addressable_in_both_renderers(self):
        from playwright.sync_api import sync_playwright
        story = mesh_story(self.d)
        book = builder.read_book(save_book(self.d, story))
        pages = book["motion"]
        code = "(function(){\n" + builder.stage_source(pages) + """
            window.sample = async data=>{
              const p=data.pages[0],cv=document.createElement('canvas');
              const draw=await createScene(p,data.pool,cv,new Map()),score=compile(p);
              const out=[0,500,1000,500].map(t=>{
                const w=draw(t,score.clips),a=w.actors.arm,s=a.nodes.grip,g=w.props.payload;
                const pixel=Array.from(cv.getContext('2d').getImageData(s.x,s.y-30,1,1).data);
                return [s.x,s.y,g.at[0]+7,g.at[1]-3,pixel,MeshStage.mode(a.model)]
              });
              MeshStage.release(p.scene);return out;
            };
        })()"""
        with sync_playwright() as pw:
            for flags in (["--enable-unsafe-swiftshader"], ["--disable-webgl"]):
                b = pw.chromium.launch(channel="chrome", headless=True, args=flags)
                try:
                    page = b.new_page(offline=True)
                    faults = []
                    page.on("pageerror", lambda e: faults.append(str(e)))
                    page.on("console", lambda m: faults.append(m.text) if m.type == "error" else None)
                    page.add_script_tag(content=code)
                    values = page.evaluate("sample", pages)
                    self.assertEqual(values[1], values[-1])
                    for (x, y, gx, gy, pixel, mode), expected in zip(values, (240, 290, 340, 290)):
                        self.assertAlmostEqual(x, expected)
                        self.assertAlmostEqual(y, 230 - (expected - 240)*.4, places=4)
                        self.assertAlmostEqual(x, gx)
                        self.assertAlmostEqual(y, gy)
                        self.assertGreater(pixel[0] - pixel[1], 40)
                        if flags[0] == "--disable-webgl":
                            self.assertEqual(mode, "cpu")
                        else:
                            self.assertIn(mode, ("webgl2", "cpu"))
                    # A named non-looping action is remapped to its duration,
                    # continues holding its last pose and can rewind without history.
                    keyed = deepcopy(story)
                    m = keyed["pages"][0]["motion"]
                    m["actors"][0]["model3d"].update(clip=None, blend_ms=0)
                    m["actions"] = [act("motionClip", 0, 800, clip="tilt", hold=True)]
                    keyed.update(playback=dict(quality="lite"))
                    poses = page.evaluate("sample", builder.read_book(save_book(self.d, keyed))["motion"])
                    self.assertEqual(poses[1][-1], "cpu")
                    self.assertAlmostEqual(poses[1][0], 302.5)
                    self.assertAlmostEqual(poses[2][0], 340)
                    self.assertEqual(poses[-1], poses[1])
                    dest = self.d / "模型.html"
                    dest.write_text(builder.render(book), encoding="utf-8")
                    page.goto(dest.as_uri())
                    page.click(".open-pages")
                    page.locator(".thumbnail").nth(1).click()
                    page.wait_for_function("()=>CourseForgeBookMotion.read().pages[0].loaded", timeout=7500)
                    result = page.evaluate("""async ()=>{
                      const reader=CourseForgeBookMotion;
                      reader.pause();
                      const img=await reader.poster('one');
                      await reader.seek(500,false);return [img.slice(0,15),reader.read().ms];
                    }""")
                    self.assertEqual(result, ["data:image/webp", 500])
                    self.assertEqual(page.evaluate("CourseForgeBookMotion.read().errors"), [])
                    self.assertEqual(faults, [])
                finally:
                    b.close()

    def test_static_only_playthrough_and_no_text(self):
        story = dict(id="static", title="图册", cover="纸.png",
                     pages=[leaf("one"), leaf("two"), leaf("three")],
                     playback=dict(continuous=True, captions="off", staticPageMs=340))
        report = self.audit(story, "--playthrough")
        for reader in report["readers"]:
            self.assertEqual(reader["playthrough"]["spoken"], 0)
            self.assertEqual(reader["playthrough"]["active"], [1, 2, 3])

    def test_comparison_then_read_all_and_caption_preference_survive_page_turn(self):
        from playwright.sync_api import sync_playwright
        Image.new("RGB", (480, 360), "teal").save(self.d / "对照.png")
        versions = [dict(image="纸.png", label="原图", alt="原图"), dict(image="对照.png", label="对照", alt="对照")]
        m = timed(self.d)
        story = dict(id="compare", title="比较", cover="纸.png", pages=[
            leaf("a", motion=m), leaf("b", motion=m, alternatives=versions), leaf("c", motion=m)],
            playback=dict(continuous=True, captions="spoken"))
        doc = self.d / "对照.html"
        doc.write_text(builder.render(builder.read_book(save_book(self.d, story))), encoding="utf-8")
        with sync_playwright() as pw:
            b = pw.chromium.launch(channel="chrome")
            try:
                for width, back in [(375, "返回封面"), (1280, "重新阅读整本")]:
                    tab = b.new_page(offline=True, viewport=dict(width=width, height=820))
                    tab.set_default_timeout(8000)
                    tab.goto(doc.as_uri())
                    tab.click(".open-pages")
                    tab.locator(".thumbnail").nth(2).click()
                    tab.wait_for_function("""()=>{const s=CourseForgeBookMotion.read()
                       return !s.folding&&s.visible.includes(2)&&s.pages[1].loaded}""")
                    tab.locator(".extras-toggle").click()
                    tab.locator(".compare-controls button").nth(1).click()
                    tab.wait_for_function("()=>!CourseForgeBookMotion.read().pages[1].loaded")
                    tab.locator(".close-extras").click()
                    if back == "重新阅读整本":
                        tab.click(".open-pages")
                    tab.locator(f'[aria-label="{back}"]').click()
                    tab.wait_for_function("""()=>{const s=CourseForgeBookMotion.read()
                       return !s.folding&&s.visible.includes(0)}""")
                    tab.locator(".start-series").click()
                    tab.wait_for_function("()=>CourseForgeBookMotion.read().active===1")
                    tab.locator(".art-toggle").click()
                    tab.wait_for_function("""()=>{const s=CourseForgeBookMotion.read()
                       return s.active===2&&s.autoTurn&&s.playing&&s.pages[1].loaded}""")
                    tab.wait_for_function("""()=>{const s=CourseForgeBookMotion.read()
                       return s.active===3&&!s.folding&&document.querySelector('.caption.speaking')}""")
                    self.assertEqual(tab.locator(".art-toggle").get_attribute("aria-label"), "开字幕")
                    self.assertEqual(tab.locator(".art-toggle").get_attribute("aria-pressed"), "false")
                    self.assertFalse(tab.locator(".caption.speaking").first.is_visible())
                    tab.locator(".art-toggle").click()
                    tab.evaluate("CourseForgeBookMotion.seek(120,true)")
                    tab.locator(".caption.speaking").first.wait_for(state="visible")
                    tab.wait_for_function("()=>!CourseForgeBookMotion.read().autoTurn")
                    self.assertEqual(tab.evaluate("CourseForgeBookMotion.read().errors"), [])
                    tab.close()
            finally:
                b.close()

    def test_half_fold_stops_caption_and_clock_then_recovers(self):
        from playwright.sync_api import sync_playwright
        story = two_leaves()
        story.update(playback=dict(continuous=True, captions="spoken"))
        story["pages"].extend([leaf("static"), leaf("tail")])
        story["pages"][0]["motion"]["track"] = dict(words=[
            dict(text="快", ms=0, stop=1750), dict(text="看", ms=1850, stop=3000)])
        doc = self.d / "试翻.html"
        doc.write_text(builder.render(builder.read_book(save_book(self.d, story))), encoding="utf-8")
        with sync_playwright() as pw:
            b = pw.chromium.launch(channel="chrome")
            try:
                for w in (1280, 375):
                    tab = b.new_page(offline=True, viewport=dict(width=w, height=840))
                    tab.set_default_timeout(7200)
                    tab.goto(doc.as_uri())
                    tab.locator(".start-series").click()
                    tab.wait_for_function("()=>CourseForgeBookMotion.read().ms>150")
                    page_side = 2 if w > 840 else 1
                    rect = tab.locator(f'.sheet[data-slot="{page_side}"]:visible').first.bounding_box()
                    x = rect["x"] + .955 * rect["width"]
                    y = rect["y"] + .64 * rect["height"]
                    tab.mouse.move(x, y)
                    tab.mouse.down()
                    tab.mouse.move(x - .39 * rect["width"], y-16, steps=12)
                    tab.wait_for_function("()=>CourseForgeBookMotion.read().folding")
                    pos = tab.evaluate("CourseForgeBookMotion.read().ms")
                    tab.wait_for_timeout(140)
                    self.assertFalse(tab.evaluate("CourseForgeBookMotion.read().playing"))
                    self.assertAlmostEqual(tab.evaluate("CourseForgeBookMotion.read().ms"), pos, delta=55)
                    self.assertEqual(tab.locator(".caption:visible").count(), 0)
                    tab.mouse.move(x + .08 * rect["width"], y, steps=5)
                    tab.mouse.up()
                    tab.wait_for_function("()=>{const s=CourseForgeBookMotion.read();return !s.folding&&s.playing}")
                    self.assertEqual(tab.evaluate("CourseForgeBookMotion.read().active"), 1)
                    tab.locator(".listen-main").click()
                    tab.locator(".listen-speed").click()
                    tab.locator('.tempo-choice[data-rate="1.25"]').click()
                    self.assertEqual(tab.evaluate("CourseForgeBookMotion.read().rate"), 1.25)
                    tab.locator(".stop-series").click()
                    self.assertFalse(tab.evaluate("CourseForgeBookMotion.read().autoTurn"))
                    self.assertEqual(tab.evaluate("CourseForgeBookMotion.read().errors"), [])
                    tab.close()
            finally:
                b.close()

    def test_activity_pointer_keyboard_touch_wrong_answers_and_reload(self):
        from playwright.sync_api import sync_playwright
        kinds = ("assemble", "sequence", "match", "explore", "cause")
        story = dict(id="tasks", title="练习", cover="纸.png", pages=[
            leaf(str(i), activity=activity(k), motion=timed(self.d)) for i, k in enumerate(kinds, 1)])
        doc = self.d / "五种活动.html"
        doc.write_text(builder.render(builder.read_book(save_book(self.d, story))), encoding="utf-8")
        with sync_playwright() as pw:
            b = pw.chromium.launch(channel="chrome")
            try:
                for width in (1280, 375):
                    tab = b.new_page(offline=True, viewport=dict(width=width, height=820), has_touch=width < 600)
                    tab.set_default_timeout(7500)
                    errors = []
                    tab.on("pageerror", lambda err: errors.append(str(err)))
                    tab.goto(doc.as_uri())

                    def panel(number):
                        tab.click(".open-pages")
                        tab.locator(".thumbnail").nth(number).click()
                        tab.wait_for_function("""n=>{const m=CourseForgeBookMotion.read();
                              return m.visible.includes(n)&&!m.folding&&m.pages[n-1].loaded}""", arg=number)
                        tab.locator(".extras-toggle").click()
                        area = tab.locator(".cf-task").nth((number-1) % 2 if width >= 840 else 0)
                        area.locator("summary").click()
                        area.locator(".task-progress").wait_for(state="visible")
                        tab.wait_for_function("()=>!CourseForgeBookMotion.read().playing")
                        return area

                    def activate(node):
                        if width < 600:
                            node.tap()
                        else:
                            node.press("Enter")

                    for number, kind in enumerate(kinds, 1):
                        area = panel(number)
                        if kind == "sequence":
                            activate(area.locator(".task-choice").filter(has_text="丙"))
                            self.assertIn("0 / 3", area.locator(".task-progress").inner_text())
                            self.assertIn("再看看", area.locator(".task-feedback").inner_text())
                        for j, label in enumerate("甲乙丙"):
                            option = area.locator(".task-choice").filter(has_text=label)
                            slot = area.locator(".task-slot").nth(j)
                            if kind == "assemble" and width >= 840 and j == 0:
                                option.drag_to(slot)
                            else:
                                if kind != "explore":
                                    activate(option)
                                if kind != "sequence":
                                    activate(slot)
                            self.assertIn(f"{j+1} / 3", area.locator(".task-progress").inner_text())
                        tab.locator(".close-extras").click()
                    tab.reload()
                    area = panel(1)
                    self.assertIn("3 / 3", area.locator(".task-progress").inner_text())
                    area.locator(".task-reset").click()
                    self.assertIn("0 / 3", area.locator(".task-progress").inner_text())
                    self.assertEqual(errors, [])
                    tab.close()
            finally:
                b.close()


if __name__ == "__main__":
    unittest.main()
