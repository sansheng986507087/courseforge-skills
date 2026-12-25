"""Verify marketplace metadata and offline playback boundaries."""
import json
from pathlib import Path
import shutil
import subprocess
import unittest

ROOT = Path(__file__).resolve().parents[1]
CLOCK = ROOT / "plugins/courseforge-picture-book/skills/courseforge-picture-book/assets/motion/transport.js"


class Distribution(unittest.TestCase):
    def test_marketplace_and_compatibility_manifests(self):
        def load(path):
            return json.loads(path.read_text(encoding="utf-8"))

        market = load(ROOT / ".agents/plugins/marketplace.json")
        self.assertEqual(market["name"], "courseforge")
        names = [p["name"] for p in market["plugins"]]
        self.assertEqual(len(names), len(set(names)))
        self.assertTrue({"courseforge-picture-book", "courseforge-study-cards"} <= set(names))
        for item in market["plugins"]:
            with self.subTest(name=item["name"]):
                root = ROOT / item["source"]["path"]
                plugin = load(root / ".codex-plugin/plugin.json")
                legacy = load(root / "plugin.json")
                for key in ("name", "version", "description", "repository"):
                    self.assertEqual(legacy[key], plugin[key])
                self.assertEqual(plugin["repository"], "https://github.com/sansheng986507087/courseforge-skills")
                self.assertEqual(plugin["name"], item["name"])
                self.assertEqual(plugin["interface"]["defaultPrompt"], legacy["suggestedPrompts"])
                skill = root / plugin["skills"] / item["name"] / "SKILL.md"
                self.assertIn("name: " + item["name"] + "\n", skill.read_text(encoding="utf-8"))

    @unittest.skipUnless(shutil.which("node"), "需要 Node.js")
    def test_absolute_time_and_legacy_cues(self):
        # Exercise the actual code the builder embeds, with no wall clock.
        script = CLOCK.read_text(encoding="utf-8") + r"""
const assert=require("node:assert/strict");
const Rig={prepare(scene,actions){scene.prepared=actions.map(c=>c.start)}};
const scene={id:"p",actions:[0,50,50,400,400,430].map((ms,i)=>({
  id:"clip"+i,action:i===4?"glint":"wave",ms,span:250
}))};
const time={scene,track:{duration:900}};
const score=compile({...time,version:2,history:[{ms:-200,span:75}]});
assert.deepEqual(scene.prepared,[-200,0,50,50,400,400,430]);
const seen=[];
const player=director(score,(t,clips)=>seen.push([t,clips.map(c=>c.id)]));
player.position(-10);
player.sample(70,true);
player.sample(430,true);
player.sample(12,true);
player.position(50);
player.sample(50,true);
player.finish();
player.finish();
assert.deepEqual(seen.map(([t,c])=>[t,c.length]),[[0,1],[70,3],[430,6],[12,1],[50,3],[900,6]]);
assert.deepEqual(seen[1][1],seen[4][1]);
assert.equal(player.snapshot().complete,true);
player.destroy();
player.sample(12);
assert.equal(seen.length,6);
const legacy=compile({...time,version:1});
assert.deepEqual(legacy.clips.map(c=>c.start),[0,0,0,280,250,400]);
const replay=director(legacy,(t,active)=>seen.push(active.map(c=>c.id)));
replay.position(260);
assert.deepEqual(seen.at(-1),["clip0","clip1","clip2","clip4"]);
replay.position(700);
replay.position(260);
assert.deepEqual(seen.at(-3),seen.at(-1));
assert.throws(()=>compile({scene:{actions:[{ms:100,span:5},{ms:80,span:10}]},track:time.track}));
"""
        subprocess.run(["node", "-"], input=script, encoding="utf-8", timeout=10, check=True)


if __name__ == "__main__":
    unittest.main()
