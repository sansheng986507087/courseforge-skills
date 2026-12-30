"""Check teacher recordings, word marks and standalone availability in all three plugins."""
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
import wave


def narrator(name):
    plugin = "courseforge-" + name
    return Path(__file__).resolve().parents[1] / "plugins" / plugin / "skills" / plugin / "scripts/narrate.py"


class LessonNarration(unittest.TestCase):
    def test_standalone_plugins_ship_same_narrator(self):
        # Each plugin installs into a separate cache. Sync the sibling copies after editing.
        source = narrator("picture-book").read_bytes()
        for skill in ["math-tutor", "courseware"]:
            with self.subTest(skill=skill):
                self.assertEqual(narrator(skill).read_bytes(), source)

    def test_shared_voice_names_order_aliases_and_custom_references(self):
        import runpy

        with tempfile.TemporaryDirectory() as tmp:
            home = Path(tmp)
            folder = home / "voices"
            folder.mkdir()
            references = {"version": 1, "voices": [
                {"id": "Custom", "name": "温柔旁白", "aliases": ["温柔讲述"]},
                {"id": "EMPTY", "name": "未完成"},
            ]}
            (folder / "catalog.json").write_text(json.dumps(references), encoding="utf-8")
            for code in ("Custom", "EMPTY", "Guest"):
                (folder / (code + ".wav")).write_bytes(b"test")
                (folder / (code + ".txt")).write_text("试读" if code != "EMPTY" else " ", encoding="utf-8")
            for skill in ("picture-book", "math-tutor", "courseware"):
                api = runpy.run_path(str(narrator(skill)))
                voices = api["discover_local_voices"](home)
                self.assertEqual([(v["name"], v["installed"]) for v in voices[:2]],
                                 [("Custom", True), ("EMPTY", False)])
                names = api["voice_lookup"](voices)
                self.assertEqual([names[k] for k in ("温柔旁白", "温柔讲述", "custom", "guest")],
                                 ["Custom", "Custom", "Custom", "Guest"])
                with self.assertRaises(ValueError):
                    api["voice_lookup"](voices + [{"name": "conflict", "aliases": ["温柔旁白"]}])
            references["voices"][0]["id"] = "../Custom"
            (folder / "catalog.json").write_text(json.dumps(references), encoding="utf-8")
            with self.assertRaises(ValueError):
                api["discover_local_voices"](home)

    def test_track_existing_wav_without_synthesizing_or_modifying_input(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            source = root / "recordings"
            source.mkdir()
            folder = root / "voice"
            prose = "先看两边。再找支点。"
            script = root / "旁白.json"
            script.write_text(json.dumps({"pages": [{"id": "pivot", "text": prose}]}), encoding="utf8")
            wav = source / "pivot.wav"
            with wave.open(str(wav), "wb") as f:
                f.setparams((1, 2, 8000, 0, "NONE", "not compressed"))
                f.writeframes((b"\x00\x00" * 1600 + b"\x00\x18" * 6400) * 3)
            original = wav.read_bytes()
            cmd = [sys.executable, "-I", "-B", str(narrator("courseware")), str(script),
                   str(folder), "--recordings", str(source)]
            subprocess.run(cmd, check=True, capture_output=True, timeout=12)
            track = json.loads((folder / "pivot.json").read_text(encoding="utf8"))
            self.assertEqual(track["text"], prose)
            self.assertEqual(track["duration"], 3000)
            marks = track["words"]
            self.assertEqual("".join(w["text"] for w in marks), "先看两边再找支点")
            self.assertTrue(all(0 <= w["ms"] < w["stop"] <= 3000 for w in marks))
            self.assertTrue(all(a["ms"] <= b["ms"] for a, b in zip(marks, marks[1:])))
            self.assertEqual((folder / "pivot.wav").read_bytes(), original)
            for target in (folder, source):
                result = subprocess.run(cmd[:5] + [str(target)] + cmd[6:],
                                        capture_output=True, timeout=12)
                self.assertNotEqual(result.returncode, 0)
            self.assertEqual(wav.read_bytes(), original)
