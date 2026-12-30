"""Check the authoring tools directly, without producing or opening lessons."""
import json
from pathlib import Path
import subprocess
import sys
import unittest

if __package__:
    from . import test_interactive_kits, test_reference_kits, test_spatial_kits
else:
    import test_interactive_kits, test_reference_kits, test_spatial_kits

ROOT = Path(__file__).resolve().parents[1]
KINDS = ("math-tutor", "courseware", "game", "animation", "scene-3d", "data-chart", "document")

# The actual CLI runs in a child process so its audit hook cannot affect other
# tests. Construct synthetic inputs in memory. Never write a draft.
RUNNER = r"""
import os
from pathlib import Path
import runpy
import sys

sys.argv = sys.argv[1:]
script = Path(sys.argv[0])
sys.path.insert(0, str(script.parent))
read_text = Path.read_text

def read_source(path, *args, **kwargs):
    if path == Path("work.json"):
        return sys.stdin.read()
    return read_text(path, *args, **kwargs)

def guard(event, args):
    if event in {"os.mkdir", "os.rename", "os.remove", "os.rmdir", "subprocess.Popen", "socket.connect"}:
        raise AssertionError(event)
    if event == "open":
        name, _, flags = args
        if flags & (os.O_WRONLY | os.O_RDWR | os.O_CREAT | os.O_TRUNC | os.O_APPEND):
            raise AssertionError(f"unexpected write: {name}")
        if isinstance(name, str) and ("assets" in Path(name).parts or Path(name).name == "word.py"):
            raise AssertionError(f"unexpected template or exporter: {name}")

def trace(frame, event, arg):
    if event == "call" and frame.f_code.co_filename == str(script):
        if frame.f_code.co_name in {"asset", "build", "render", "render_table"}:
            raise AssertionError("check mode entered the renderer")

Path.read_text = read_source
sys.addaudithook(guard)
sys.setprofile(trace)
runpy.run_path(str(script), run_name="__main__")
"""


def skill(kind):
    name = "courseforge-" + kind
    return ROOT / "plugins" / name / "skills" / name


def examples(kind):
    if kind == "math-tutor":
        # The public package describes a schema and ships no bound lessons.
        yield json.dumps(dict(id="check", title="T", lessons=[
            dict(id="item", kind="linear", a=-2, b=0, c=1)
        ]))
        return
    if kind in ("game", "courseware"):
        inputs = test_interactive_kits.examples(kind)
    elif kind in ("animation", "scene-3d"):
        inputs = test_spatial_kits.samples(kind)
    else:
        inputs = [test_reference_kits.example(kind)]
    yield from map(json.dumps, inputs)


class ReadOnlyPreflight(unittest.TestCase):
    def check(self, kind, raw, *extra, status=0):
        script = skill(kind) / "scripts/build.py"
        result = subprocess.run(
            [sys.executable, "-I", "-B", "-X", "utf8", "-c", RUNNER,
             str(script), "--check", "work.json", *extra],
            input=raw, encoding="utf-8", capture_output=True, timeout=15,
        )
        self.assertEqual(result.returncode, status, result.stderr or result.stdout)
        self.assertNotIn("Traceback", result.stderr)
        if status:
            self.assertTrue(result.stderr.strip())
            self.assertNotIn("校验通过", result.stdout)
        else:
            self.assertIn("校验通过", result.stdout)
            self.assertIn("未实测", result.stdout)

    def test_in_memory_inputs_are_checked_without_rendering(self):
        for kind in KINDS:
            works = list(examples(kind))
            self.assertTrue(works, kind)
            for n, raw in enumerate(works):
                with self.subTest(kind=kind, index=n):
                    self.check(kind, raw)

    def test_invalid_unicode_cannot_pass_for_valid_text(self):
        for kind in KINDS:
            with self.subTest(kind=kind):
                data = json.loads(next(examples(kind)))
                data["title"] = "\ud800"
                self.check(kind, json.dumps(data), status=2)

    def test_space_and_motion_labels_must_be_visibly_distinct(self):
        space = next(json.loads(raw) for raw in examples("scene-3d"))
        space["parts"][1]["name"] = space["parts"][0]["name"] + " "
        self.check("scene-3d", json.dumps(space), status=2)
        motion = next(json.loads(raw) for raw in examples("animation") if "question" in json.loads(raw))
        choices = motion["question"]["choices"]
        choices[1] = " " + choices[0]
        self.check("animation", json.dumps(motion), status=2)

    def test_rejects_output_path_duplicate_fields_and_another_kind(self):
        for i, kind in enumerate(KINDS):
            raw = next(examples(kind))
            with self.subTest(kind=kind, case="output path"):
                self.check(kind, raw, "forbidden.html", status=2)
            with self.subTest(kind=kind, case="duplicate title"):
                self.check(kind, '{"title":"x",' + raw[1:], status=2)
            with self.subTest(kind=kind, case="wrong tool"):
                self.check(kind, next(examples(KINDS[i - 1])), status=2)
