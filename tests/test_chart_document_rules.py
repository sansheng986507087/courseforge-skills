"""Pure data checks. This suite never loads a template or builds a reader/Word file."""
import json
import re
import runpy
import shutil
import subprocess
import unittest
from decimal import Decimal
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / "plugins"


def kit(name):
    slug = "courseforge-" + name
    return ROOT / slug / "skills" / slug


def guide(name):
    body = (kit(name) / "references" / "authoring.md").read_text(encoding="utf-8")
    return json.loads(re.search(r"\x60{3}json\n(.*?)\n\x60{3}", body, re.S)[1], parse_float=Decimal)


CHART = runpy.run_path(str(kit("data-chart") / "scripts" / "build.py"))
DOC = runpy.run_path(str(kit("document") / "scripts" / "build.py"))


class ChartRules(unittest.TestCase):
    def setUp(self):
        self.base = guide("data-chart")
        self.rows = [{"label": "a", "group": "x", "value": 1}, {"label": "b", "group": "y", "value": 2}]

    def test_comparison_and_reference(self):
        model = CHART["normalize"](self.base)
        self.assertEqual(model["mode"], "compare")
        rows = self.rows + [{"label": "c", "group": "x", "value": None}]
        self.assertEqual(CHART["normalize"](dict(self.base, rows=rows, baseline="b"))["baseline"], "b")
        for bad in ["unknown", "c", False]:
            with self.assertRaises(ValueError):
                CHART["normalize"](dict(self.base, rows=rows, baseline=bad))

    def test_quiz_is_optional_and_does_not_change_measurements(self):
        trends = [dict(r, group="g", at=i * 2) for i, r in enumerate(self.rows)]
        for config in (dict(rows=self.rows, baseline="a"),
                       dict(mode="trend", rows=trends, timeUnit="s"),
                       dict(mode="share", rows=self.rows, denominator="visible")):
            draft = dict(self.base, **config)
            default = CHART["normalize"](draft)
            self.assertIs(default["quiz"], True)
            self.assertEqual(default, CHART["normalize"](dict(draft, quiz=True)))
            read_only = CHART["normalize"](dict(draft, quiz=False))
            self.assertEqual(read_only, dict(default, quiz=False))
            self.assertIn("纯读数", CHART["summary"](read_only))
        for value in (0, 1, "false", None, [], {}):
            with self.subTest(value=value), self.assertRaisesRegex(ValueError, "quiz"):
                CHART["normalize"](dict(self.base, quiz=value))

    def test_trend_time_and_gaps(self):
        rows = [{"label": str(i), "at": at, "value": value}
                for i, (at, value) in enumerate([(0, Decimal("-0.05")), (2, 0), (3, None), (9, 1)])]
        data = dict(self.base, mode="trend", timeUnit="s", rows=rows, digits=1)
        model = CHART["normalize"](data)
        self.assertEqual([r["ticks"] for r in model["rows"]], [-1, 0, None, 10])
        self.assertIn("时段 1 个", CHART["summary"](model))
        for patch in ({"at": 0}, {"at": False}, {"at": -1}, {"group": "other"}, {"value": 10**12}):
            with self.subTest(patch=patch), self.assertRaises(ValueError):
                CHART["normalize"](dict(data, rows=[rows[0], dict(rows[1], **patch)]))
        with self.assertRaises(ValueError):
            CHART["normalize"](dict(data, rows=[rows[0], rows[2]]))

    def test_precision_diagnostics_preserve_older_inputs(self):
        def prepare(x, y):
            rows = [dict(row, value=Decimal(n)) for row, n in zip(self.rows, (x, y))]
            return CHART["normalize"](dict(self.base, rows=rows, digits=1))

        self.assertNotIn("precisionNote", prepare("0.05", "0.24"))
        self.assertNotIn("precisionNote", prepare("0.15", "0.150"))
        zero = prepare("0.04", "0")
        self.assertIn("非零", CHART["summary"](zero))
        self.assertIn("并列", CHART["summary"](zero))
        self.assertIn("并列", prepare("1.01", "1.04")["precisionNote"])

    def test_share_precision_completeness_and_scope(self):
        draft = dict(self.base, mode="share", digits=1, rows=self.rows)
        with self.assertRaises(ValueError):
            CHART["normalize"](draft)
        for scope in ["all", "visible"]:
            data = dict(draft, denominator=scope)
            self.assertEqual(CHART["normalize"](data)["denominator"], scope)
            for value in [None, -1, 0, False, Decimal("0.01")]:
                with self.subTest(value=value), self.assertRaises(ValueError):
                    CHART["normalize"](dict(data, rows=[dict(r, value=value) for r in self.rows]))

    @unittest.skipUnless(shutil.which("node"), "需要 Node.js")
    def test_actual_js_calculations_without_rendering(self):
        script = (kit("data-chart") / "assets" / "measurements.js").read_text(encoding="utf-8") + r"""
const assert = require('node:assert/strict');
const rows = [0, 1, 3].map(ticks => ({ticks}));
const shown = rows.slice(0, 2);
assert.equal(chartMath.share(rows, shown, 'visible').label(1), '100.0%');
assert.equal(chartMath.share(rows, shown, 'all').label(1), '25.0%');
assert.equal(chartMath.share(rows, [rows[0]], 'visible').label(0), '无分母');
const tiny = chartMath.share([{ticks: 1}, {ticks: 9999}], [], 'all');
assert.equal(tiny.label(1), '<0.1%');
assert.equal(tiny.label(9999), '>99.9%');
assert.equal(chartMath.share([{ticks: 16}], [], 'all').label(1), '6.3%');
const pts = [-1, 0, null, 4, 1].map((ticks,i)=>({ticks,at:[0, 2, 4, 8, 10][i]}));
const line = chartMath.series(pts);
assert.equal(line.count, 2);
assert.equal(line.zero, 0.8);
assert.equal(line.rise, 1);
assert.equal(line.fall, -3);
assert.deepEqual(line.points.map(p => p.delta), [null, 1, null, null, -3]);
assert.deepEqual(line.points.map(p => p.x), [0, 0.2, 0.4, 0.8, 1]);
assert.equal(chartMath.series([{at:0,ticks:0},{at:1,ticks:0}]).zero, 1);
"""
        subprocess.run(["node", "-"], input=script, encoding="utf-8", timeout=10, check=True)


    @unittest.skipUnless(shutil.which("node"), "需要 Node.js")
    def test_rounded_share_labels_never_determine_rank_or_ties(self):
        script = (kit("data-chart") / "assets" / "measurements.js").read_text(encoding="utf-8") + r"""
const assert = require('node:assert/strict');
const rows = [999, 1000].map((ticks, i) => ({label: String(i), ticks}));
const units = ticks => ticks + ' 人';
const scope = chartMath.share(rows, rows, 'all');
assert.equal(scope.denominator, 1999);
assert.equal(scope.label(999), '50.0%');
assert.equal(scope.label(1000), '50.0%');
assert.equal(scope.hasCollision, true);
assert.equal(scope.ambiguous(999), true);
assert.equal(scope.ambiguous(1000), true);
assert.equal(scope.read(999, units), '分子 999 人，分母 1999 人，占比显示 50.0%');
assert.match(scope.explain(999, units), /1000 人.*相差 1 人.*舍入.*比分子/);
assert.match(scope.explain(1000, units), /999 人.*相差 1 人.*舍入.*比分子/);
const rank = chartMath.comparison(rows);
assert.deepEqual(rank.extreme(true), {best:1000, ties:1});
assert.deepEqual(rank.extreme(false), {best:999, ties:1});
for (const source of ['all','visible']) {
  const one = chartMath.share(rows, rows.slice(0,1), source);
  assert.equal(one.denominator, source === 'all' ? 1999 : 999);
  assert.equal(one.hasCollision, false);
  assert.equal(one.explain(999, units), '');
}
const equal = [{ticks:1000}, {ticks:1000}];
assert.equal(chartMath.share(equal, equal, 'all').hasCollision, false);
assert.deepEqual(chartMath.comparison(equal).extreme(true), {best:1000, ties:2});
const mixed = [{ticks:999}, ...equal];
assert.equal(chartMath.share(mixed, mixed, 'visible').ambiguous(1000), true);
assert.deepEqual(chartMath.comparison(mixed).extreme(true), {best:1000, ties:2});
const small = [1, 2, 10000].map(ticks => ({ticks}));
const tiny = chartMath.share(small, small, 'all');
assert.equal(tiny.ambiguous(1), true);
assert.match(tiny.explain(1, units), /显示范围/);
assert.equal(tiny.ambiguous(10000), false);
const missing = [...rows, {label:'m',ticks:null}];
assert.equal(chartMath.share(missing, rows, 'all').denominator, null);
assert.equal(chartMath.share(missing, rows, 'visible').denominator, 1999);
assert.equal(chartMath.comparison(missing, 'm').baseline, undefined);
assert.equal(chartMath.comparison(missing, '0').baseline, rows[0]);
assert.equal(chartMath.comparison(missing.slice(0,1), '0').baseline, undefined);
assert.deepEqual(chartMath.comparison(missing.slice(2)).extreme(false), {best:null,ties:0});
"""
        subprocess.run(["node", "-"], input=script, encoding="utf-8", timeout=10, check=True)


class DocumentRules(unittest.TestCase):
    def setUp(self):
        self.base = guide("document")
        self.base.pop("answers", None)

    def test_legacy_draft_and_private_answer_removal(self):
        draft = guide("document")
        normal = DOC["normalize"](draft)
        student = DOC["normalize"](draft, student=True)
        self.assertTrue(normal["answers"])
        self.assertEqual(student["answers"], [])
        self.assertEqual(normal["blocks"], student["blocks"])

    def test_lesson_schedule_and_evidence(self):
        step = {"minutes": 3, "teacher": "T", "student": "S", "evidence": "E"}
        data = dict(self.base, recipe="lesson-plan", expectedMinutes=6,
                    blocks=[{"type": "schedule", "steps": [step, step]}])
        model = DOC["normalize"](data)
        self.assertEqual(model["blocks"][0]["rows"], [["3", "T", "S", "E"]] * 2)
        self.assertIn("6 分钟", DOC["summary"](model))
        for change in [{"minutes": 4}, {"minutes": True}, {"evidence": " "}, {"student": None}, {"teacher": 1}]:
            with self.assertRaises(ValueError):
                DOC["normalize"](dict(data, blocks=[{"type": "schedule", "steps": [dict(step, **change), step]}]))

    def test_structured_paths_are_not_interchangeable(self):
        blocks = {"lecture": {"type": "worked", "problem": "p", "reasoning": "r", "check": "c"},
                  "notes": {"type": "misconception", "error": "x", "cause": "y", "repair": "z"},
                  "lab-report": {"type": "table", "headers": ["a", "b"], "rows": [["a", None]]}}
        for recipe, block in blocks.items():
            result = DOC["normalize"](dict(self.base, recipe=recipe, blocks=[block]))
            self.assertIn(result["blocks"][0]["type"], ["list", "table"])
            for other in blocks.keys() - {recipe}:
                with self.subTest(recipe=recipe, other=other), self.assertRaises(ValueError):
                    DOC["normalize"](dict(self.base, recipe=other, blocks=[block]))
        for change in [{"rows": [["a", "b"]]}, {"headers": ["a", "a"]}]:
            with self.assertRaises(ValueError):
                DOC["normalize"](dict(self.base, recipe="lab-report", blocks=[dict(blocks["lab-report"], **change)]))

    def test_question_identity_order_and_no_answer_leak(self):
        questions = [{"type": "question", "id": key, "text": key} for key in "ab"]
        answers = [{"type": "solution", "for": key, "text": "private-" + key} for key in "ba"]
        data = dict(self.base, blocks=questions, answers=answers)
        model = DOC["normalize"](data)
        self.assertEqual([x["text"] for x in model["answers"]], ["private-a", "private-b"])
        self.assertEqual([x["rows"][0][-1]["field"] for x in model["blocks"]], [0, 1])
        self.assertNotIn("private-", str(DOC["normalize"](data, student=True)))
        for bad in ({"answers": answers[:1]}, {"answers": [answers[0]] * 2}, {"blocks": [questions[0]] * 2},
                    {"answers": [dict(answers[0], **{"for": "unknown"})]}, {"blocks": [dict(questions[0], answer="!")]},
                    {"answers": [{"type": "paragraph", "text": "bad"}]}):
            with self.assertRaises(ValueError):
                DOC["normalize"](dict(data, **bad), student=True)


if __name__ == "__main__":
    unittest.main()
