"""Exercise the compiler and real time sampler with numbers and asset IDs only."""
from copy import deepcopy
import importlib.util
import json
from pathlib import Path
import re
import shutil
import subprocess
import unittest

SKILL = Path(__file__).resolve().parents[1] / "plugins/courseforge-picture-book/skills/courseforge-picture-book"
spec = importlib.util.spec_from_file_location("motion", SKILL / "scripts/compile_motion.py")
motion = importlib.util.module_from_spec(spec)
spec.loader.exec_module(motion)


class MemoryBook(motion.MotionBook):
    def __init__(self, library=None):
        super().__init__(SKILL, library or {}, None)

    def asset(self, name, audio=False):
        assert not audio
        return "asset-" + name


def pose(name, point):
    return dict(image=name, size=[150, 210], sockets={"palm": point})


def opening():
    poses = {"wait": pose("a", [32, -90]), "wave": pose("b", [64, -150])}
    poses["wave"].update(size=[180, 220], pivot=[.4, .95])
    return dict(size=[600, 800], duration_ms=1000,
                actors=[dict(id="kid", at=[200, 500], poses=poses)],
                poseTrack={"kid": [dict(cue=0, pose="wait"), dict(cue=421, pose="wave")]})


def page(key, text=""):
    return dict(id=key, text=text)


def spread(right=None):
    left = opening()
    left.update(spread=True, size=[1200, 800], narrowFocus=["kid"],
                props=[dict(id="load", at=[0, 0], image="load", heldBy="kid", joint="palm",
                            offset=[2, -3], angle=25, grips=[[9, -4]])],
                actions=[dict(id="move", actor="kid", action="moveTo", cue=0,
                              duration_ms=1000, to=[620, 450], arc=80)])
    left["actors"][0].update(facing="left", scale=1.25)
    book = MemoryBook()
    book.add(page("a"), left, .75, 0)
    book.add(page("b"), dict(continues="a", duration_ms=773, **(right or {})), .75, 1)
    return book.payload()["pages"]


class PoseTests(unittest.TestCase):
    def test_reference_cues_and_inherited_socket(self):
        guide = (SKILL / "references/pose-track.md").read_text(encoding="utf-8")
        left, right = [json.loads(item) for item in re.findall(r"```json\n(.*?)\n```", guide, re.S)]
        book = MemoryBook()
        book.add(page("p1"), left, .75, 0)
        book.add(page("p2"), right, .75, 1)
        for record, start, end in zip(book.payload()["pages"], [[80, -180], [126, -282]],
                                      [[126, -282], [80, -180]]):
            track = next(c for c in record["scene"]["actions"] if c["joint"] == "palm")
            self.assertEqual(track["keys"][0], dict(t=0, x=start[0], y=start[1]))
            self.assertEqual(track["keys"][-1], dict(t=1, x=end[0], y=end[1]))

    def test_library_word_cues_and_private_fields(self):
        recipe = opening()
        form = recipe["actors"][0]
        library = {"actors": {"child": {"poses": form.pop("poses")}}}
        form["model"] = "child"
        original = deepcopy(library)
        recipe["track"] = {"words": [dict(text="抬", ms=180), dict(text="抬", ms=540)]}
        recipe["poseTrack"]["kid"][1]["cue"] = dict(word="抬", nth=2, offset_ms=-20)
        book = MemoryBook(library)
        book.add(page("left", "抬一抬"), recipe, .75)
        self.assertEqual(library, original)
        scene = book.pages[0]["scene"]
        actor = scene["actors"][0]
        self.assertEqual(actor["rig"], "free")
        self.assertNotIn("poses", actor)
        self.assertNotIn("poseTrack", scene)
        self.assertEqual([p["image"] for p in actor["parts"]], ["asset-a", "asset-b"])
        self.assertEqual([p["pivot"] for p in actor["parts"]], [[.5, 1], [.4, .95]])
        self.assertEqual(len(scene["actions"]), 3)
        for action in scene["actions"]:
            self.assertEqual(action["interpolation"], "step")
            self.assertEqual([k["t"] for k in action["keys"]], [0, .52, 1])

    def test_ordinary_scene_keeps_authored_ids_and_channels(self):
        book = MemoryBook()
        source = dict(size=[600, 800], duration_ms=200,
                      actors=[dict(id="kid", at=[200, 420])],
                      actions=[dict(action="nod", cue=0, duration_ms=200)])
        book.add(page("one"), source, .75)
        scene = book.pages[0]["scene"]
        self.assertEqual(scene["actors"], [dict(id="kid", at=[200, 420], rig="biped")])
        self.assertEqual(scene["actions"], [dict(action="nod", cue=0, duration_ms=200,
                                                ms=0, span=200, order=0, id="clip1", actor="kid")])

    def test_whole_drawings_require_real_receiving_sockets_across_a_spread(self):
        source = opening()
        source.update(size=[1200, 800], spread=True,
                      props=[dict(id="item", image="x", at=[232, 410], heldBy="kid", joint="palm")])
        source["actors"].append(dict(id="friend", at=[264, 500],
                                     poses={"wait": pose("friend", [-32, -90])}))
        source["poseTrack"]["friend"] = [dict(cue=0, pose="wait")]
        for name in ("give", "handOver"):
            action = dict(action=name, actor="kid", target="item", toActor="friend", joint="palm",
                          hands=1, cue=0, duration_ms=300)
            for target in ({}, {"toJoint": "missing"}, {"toJoint": "pose.wait"}):
                with self.assertRaisesRegex(ValueError, "toJoint"):
                    MemoryBook().add(page("a"), dict(source, actions=[{**action, **target}]), .75, 0)
            book = MemoryBook()
            book.add(page("a"), dict(source, actions=[dict(action, toJoint="palm")]), .75, 0)
            book.add(page("b"), dict(continues="a", duration_ms=700, actions=[
                dict(action="place", actor="friend", joint="palm", to=[232, 410], cue=30, duration_ms=200)]),
                .75, 1)
            self.assertEqual(next(a["toJoint"] for a in book.pages[-1]["history"] if a["action"] == "give"), "palm")

    def test_bad_tracks(self):
        wait = dict(cue=0, pose="wait")
        for track in [None, {}, {"kid": []}, {"kid": [None]}, {"kid": [dict(cue=0)]},
                      {"other": [wait]}, {"kid": [{**wait, "fade": 1}]},
                      {"kid": [wait, wait]}, {"kid": [{**wait, "pose": "missing"}]},
                      {"kid": [{**wait, "cue": 5}]}, {"kid": [wait, {**wait, "cue": 1001}]},
                      {"kid": [wait, {**wait, "cue": float("nan")}]},
                      {"kid": [wait, {**wait, "cue": True}]},
                      {"kid": [wait, {**wait, "cue": dict(word="抬", typo=0)}]}]:
            with self.subTest(track=track), self.assertRaises(ValueError):
                MemoryBook().add(page("a"), {**opening(), "poseTrack": track}, .75)
        data = opening()
        del data["poseTrack"]
        with self.assertRaisesRegex(ValueError, "poseTrack"):
            MemoryBook().add(page("a"), data, .75)
        with self.assertRaisesRegex(ValueError, "左页末姿势"):
            spread({"poseTrack": {"kid": [wait]}})
        with self.assertRaisesRegex(ValueError, "第 2 版"):
            MemoryBook().add(page("a"), {**opening(), "version": 1}, .75)

    def test_bad_artwork(self):
        for update in [dict(size=[0, 3]), dict(image=""), dict(opacity=.2), dict(pivot=[-.1, 1]),
                       dict(pivot=[0, True]), dict(sockets={}), dict(sockets=[]),
                       dict(sockets={"palm": [0, float("inf")]}),
                       dict(sockets={"palm": [0, False]})]:
            recipe = opening()
            recipe["actors"][0]["poses"]["wave"].update(update)
            with self.subTest(update=update), self.assertRaises(ValueError):
                MemoryBook().add(page("a"), recipe, .75)
        for update in [dict(rig="biped"), dict(poses={}), dict(model3d={}),
                       dict(joints=[{"id": "palm"}]), dict(joints=[{"id": "pose.wait"}])]:
            recipe = opening()
            recipe["actors"][0].update(update)
            with self.subTest(update=update), self.assertRaises(ValueError):
                MemoryBook().add(page("a"), recipe, .75)

    def test_authored_actions_cannot_double_drive_the_pose_or_socket(self):
        for joint in ("palm", "pose.wait"):
            data = dict(action="keyframes", actor="kid", joint=joint, cue=0, duration_ms=100,
                        keys=[dict(t=0, x=15), dict(t=1, x=3)])
            with self.subTest(joint=joint), self.assertRaisesRegex(ValueError, "同时操作"):
                MemoryBook().add(page("a"), {**opening(), "actions": [data]}, .75)
        for recipe in [
            dict(props=[dict(id="thing", at=[50, 0], image="x", heldBy="kid")]),
            dict(props=[dict(id="thing", at=[50, 0], image="x")],
                 actions=[dict(action="grab", actor="kid", cue=0, duration_ms=250, target="thing")])
        ]:
            with self.subTest(recipe=recipe), self.assertRaisesRegex(ValueError, "joint"):
                MemoryBook().add(page("a"), {**opening(), **recipe}, .75)

    def test_right_page_can_hold_or_repeat_the_last_left_pose(self):
        left, right = spread()
        repeated = spread(dict(poseTrack={"kid": [dict(cue=0, pose="wave")]}))[1]
        self.assertEqual(right, repeated)
        self.assertTrue(right["history"])
        for channel in right["scene"]["actions"]:
            end = next(a["keys"][-1] for a in left["scene"]["actions"]
                       if a.get("joint") == channel["joint"])
            self.assertEqual(channel["keys"], [{**end, "t": 0}, end])

    def test_multiple_actors_can_hold_independently_and_share_the_last_cue(self):
        source = opening()
        source.update(spread=True, size=[1200, 800])
        source["poseTrack"]["kid"][1]["cue"] = 1000
        source["actors"].extend([
            dict(id="guest", at=[880, 500],
                 poses={k: dict(image=k, size=[220, 350]) for k in ("wait", "hello")}),
            dict(id="guide", at=[440, 500], rig="biped"),
        ])
        source["poseTrack"]["guest"] = [dict(cue=0, pose="wait")]
        book = MemoryBook()
        book.add(page("left"), source, .75, 0)
        book.add(page("right"), dict(continues="left", duration_ms=800,
                                     poseTrack={"guest": [dict(cue=375, pose="hello")]}), .75, 1)
        actions = book.payload()["pages"][1]["scene"]["actions"]
        channels = {(a["actor"], a["joint"]): a["keys"] for a in actions}
        self.assertEqual(len(channels), 5)
        self.assertEqual(channels["kid", "pose.wave"], [dict(t=0, opacity=1), dict(t=1, opacity=1)])
        self.assertEqual(channels["guest", "pose.hello"][1], dict(t=375 / 800, opacity=1))

    @unittest.skipUnless(shutil.which("node"), "需要 Node.js 运行绘本采样器")
    def test_step_boundaries_grab_release_and_reverse_seek(self):
        pages = spread(dict(poseTrack={"kid": [dict(cue=233, pose="wait")]}))
        source = opening()
        source.update(props=[dict(id="load", at=[232, 410], image="prop")], actions=[
            dict(action="grab", actor="kid", target="load", joint="palm", cue=0, duration_ms=50),
            dict(action="place", actor="kid", target="load", to=[264, 350], cue=360, duration_ms=210)])
        source["poseTrack"]["kid"].append(dict(cue=710, pose="wait"))
        book = MemoryBook()
        book.add(page("a"), source, .75)
        scripts = SKILL / "assets/motion"
        code = "\n".join((scripts / name).read_text(encoding="utf-8")
                         for name in ("pose.js", "transport.js"))
        code += "\nconst pages=" + json.dumps(pages + book.pages) + ";\n" + r"""
        const assert=require("node:assert/strict");
        const samples=pages.map(page=>{
          const score=compile(page);
          return t=>Rig.sample(page.scene,[...score.history,...score.clips.filter(c=>c.start<=t)],t);
        });
        function verify(world,picture,point,attached=true){
          const a=world.actors.kid,p=world.props.load;
          const states=a.model.parts.map(part=>[part.image,a.nodes[part.on].opacity]);
          assert.deepEqual(states,[['asset-a',+(picture==='a')],['asset-b',+(picture==='b')]]);
          const palm=a.nodes.palm,expected=Rig.local(a.root,Rig.point(...point));
          const same=(u,v)=>assert.ok(Math.hypot(u.x-v.x,u.y-v.y)<1e-7);
          same(palm,expected);
          if(attached){
            assert.equal(p.owner,'kid');
            const contact=Rig.local(palm,Rig.point(...(p.model.offset||[0,0])));
            const grip=Rig.local(p.root,Rig.point(...(p.model.grips?.[0]||[0,0])));
            same(grip,contact);
          }else{
            assert.equal(p.owner,null);
            assert.deepEqual(p.at,[264,350]);
          }
          return [p.at,a.nodes];
        }
        const [left,right,one]=samples,A=[32,-90],B=[64,-150];
        const edge=verify(left(1000),'b',B);
        assert.deepEqual(verify(right(0),'b',B),edge);
        for(const t of [421,0,420.999,421.001,740,300,421,1000]){
          verify(left(t),t<421?'a':'b',t<421?A:B);
        }
        for(const t of [233,232.999,772,0,234,30,773,233]){
          verify(right(t),t<233?'b':'a',t<233?B:A);
        }
        for(const t of [1000,421,569.999,570,320,710,0,50,422]){
          const current=t<421||t>=710;
          verify(one(t),current?'a':'b',current?A:B,t<570);
        }
        """
        proc = subprocess.run(["node", "-"], input=code.encode(), capture_output=True, timeout=15)
        self.assertEqual(proc.returncode, 0, proc.stderr.decode())


if __name__ == "__main__":
    unittest.main()
