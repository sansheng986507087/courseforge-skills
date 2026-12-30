"""Exercise the Blender bridge on a synthetic skinned bar, with no external assets."""

import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

SCRIPTS = Path(__file__).resolve().parents[1] / "plugins/courseforge-picture-book/skills/courseforge-picture-book/scripts"
with patch.object(sys, "path", [str(SCRIPTS), *sys.path]):
    import export_blender as bridge
    from mesh_asset import parse, performance


class BlenderExport(unittest.TestCase):
    def test_explicit_binary_overrides_discovery(self):
        with patch.object(bridge.shutil, "which", return_value=None) as find:
            with self.assertRaisesRegex(ValueError, "指定"):
                bridge.executable("my-blender")
            find.assert_called_once_with("my-blender")
        with patch.object(bridge.shutil, "which", side_effect=[None, "/mac/blender"]):
            self.assertEqual(bridge.executable(), "/mac/blender")
        with patch.object(bridge.shutil, "which", return_value=None):
            with self.assertRaisesRegex(ValueError, "--blender"):
                bridge.executable()

    def test_does_not_overwrite_or_publish_an_invalid_file(self):
        with tempfile.TemporaryDirectory() as folder:
            src = Path(folder) / "a.blend"
            out = src.with_suffix(".glb")
            src.write_bytes(b"original")
            out.write_bytes(b"existing")
            with patch.object(bridge.subprocess, "run") as runner:
                with self.assertRaises(FileExistsError):
                    bridge.export(src, out)
                with self.assertRaises(ValueError):
                    bridge.export(src, src)
                runner.assert_not_called()
            self.assertEqual(out.read_bytes(), b"existing")
            out.unlink()

            def invalid(cmd, **kwargs):
                self.assertIn("--disable-autoexec", cmd)
                Path(cmd[-2]).write_bytes(b"invalid")
                return subprocess.CompletedProcess(cmd, 0, stdout="")

            with patch.object(bridge.subprocess, "run", side_effect=invalid):
                with self.assertRaisesRegex(ValueError, "GLB"):
                    bridge.export(src, out, blender=sys.executable)
            self.assertFalse(out.exists())
            self.assertEqual(src.read_bytes(), b"original")

    def test_both_modes_with_blender(self):
        try:
            blender = bridge.executable()
        except ValueError:
            self.skipTest("未安装 Blender")
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            src = root / "关节 演示.blend"
            subprocess.run([blender, "--background", "--factory-startup", "--disable-autoexec",
                            "--python-exit-code", "1", "--python-expr", FIXTURE, "--", str(src)],
                           stdout=subprocess.PIPE, check=True, timeout=60)
            before = src.read_bytes()
            for mode in ("scene", "actions"):
                with self.subTest(mode=mode):
                    out = root / "模型" / (mode + ".glb")
                    result = subprocess.run([sys.executable, str(SCRIPTS / "export_blender.py"),
                                             str(src), str(out), "--mode", mode, "--blender", blender],
                                            capture_output=True, encoding="utf-8", timeout=60)
                    self.assertEqual(result.returncode, 0, result.stderr)
                    report = json.loads(result.stdout)
                    raw = out.read_bytes()
                    names, nodes, clips = parse(raw)
                    self.assertEqual(report["nodes"], {str(i): names[i] for i in nodes})
                    self.assertEqual(report["clips"]["0"], clips[0])
                    self.assertIn("Tip", names)
                    if mode == "scene":
                        stats = performance(raw)
                        self.assertEqual(stats, report["performance"])
                        self.assertEqual(stats["moving_joints"], 1)
                        self.assertEqual((stats["start_ms"], stats["end_ms"]), (0, 12000))
                    else:
                        self.assertIn("Sway", clips)
            self.assertEqual(src.read_bytes(), before)


FIXTURE = """
import bpy
import sys

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = 24
scene.frame_start, scene.frame_end = 7, 295
bpy.ops.object.armature_add(enter_editmode=True)
rig = bpy.context.object
bones = rig.data.edit_bones
base = bones[0]
base.name = "Base"
tip = bones.new("Tip")
tip.head, tip.tail = (0, 0, 1), (0, 0, 2)
tip.parent = base
tip.use_connect = True
bpy.ops.object.mode_set(mode="OBJECT")
bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 1))
box = bpy.context.object
box.scale = (.45, .45, 2)
box.parent = rig
for name, side in (("Base", -1), ("Tip", 1)):
    g = box.vertex_groups.new(name=name)
    g.add([v.index for v in box.data.vertices if side*v.co.z > 0], 1, "REPLACE")
box.modifiers.new(name="Skin", type="ARMATURE").object = rig
swing = rig.pose.bones["Tip"]
swing.rotation_mode = "XYZ"
for i in range(25):
    swing.rotation_euler.z = (0, .75, 0, -.75)[i % 4]
    swing.keyframe_insert("rotation_euler", frame=7+i*12)
rig.animation_data.action.name = "Sway"
scene.frame_set(7)
bpy.ops.wm.save_as_mainfile(filepath=sys.argv[-1])
"""


if __name__ == "__main__":
    unittest.main()
