"""Read-only checks of lesson models, game rules and their authoring validators."""
from importlib.util import module_from_spec, spec_from_file_location
import json
from pathlib import Path
import re
import shutil
import subprocess
import unittest

BASE = Path(__file__).resolve().parents[1] / "plugins"


def kit(name):
    plugin = "courseforge-" + name
    return BASE / plugin / "skills" / plugin


def engine(name):
    spec = spec_from_file_location(name, kit(name) / "scripts/build.py")
    module = module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def manuscripts(name):
    source = (kit(name) / "references/authoring.md").read_text(encoding="utf-8")
    parts = [json.loads(text) for text in re.findall(r"```json\n(.*?)\n```", source, re.S)]
    if name == "courseware":
        return [dict(part, id=part["model"], title="T", lead="Q") for part in parts]
    return parts


def logic(name, file):
    return (kit(name) / "assets" / file).read_text(encoding="utf-8")


def node(script):
    subprocess.run(["node", "-"], check=True, input='const assert = require("node:assert/strict");\n' + script,
                   encoding="utf-8")


courseware = engine("courseware")
game = engine("game")


class AuthorChecks(unittest.TestCase):
    def test_investigation_actual_result_not_input_direction(self):
        walk, shape = manuscripts("courseware")[:2]
        for work, change, to, expect, pair in [
            (walk, "count", 8, "more", (12, 24)),
            (walk, "stride", 2, "less", (12, 8)),
            (shape, "shift", 0, "same", (18, 18)),
            (shape, "height", 5, "more", (18, 30)),
        ]:
            plan = dict(change=change, to=to, expect=expect, reflect=work["lead"])
            data = {**work, "investigation": plan}
            courseware.validate(data)
            self.assertEqual(courseware.comparison(data), pair)
            for patch in [dict(expect="bad"), dict(change=[]), dict(to=True), dict(to=999),
                          dict(to=work["ranges"][change][1]), dict(reflect=" "), dict(reflect="x" * 71)]:
                with self.assertRaises(ValueError):
                    courseware.validate({**data, "investigation": {**plan, **patch}})

    def test_distinct_assemblies_and_duplicate_lengths(self):
        work = manuscripts("game")[0]
        row = work["levels"][0]
        self.assertEqual(game.combinations_for(row["pieces"], row["target"]), {(2, 4), (2, 2, 2)})
        game.validate({**work, "levels": [{**row, "solutions": 2}]})
        for n in [0, -1, 3, True, 1.5, "2"]:
            with self.assertRaisesRegex(ValueError, "solutions"):
                game.validate({**work, "levels": [{**row, "solutions": n}]})

    def test_same_rules_used_when_rechecking_existing_manuscripts(self):
        for name, builder in [("game", game), ("courseware", courseware)]:
            for work in manuscripts(name):
                builder.validate(work)
                self.assertTrue(builder.summary(work))
            with self.assertRaisesRegex(ValueError, "重复"):
                builder.unique_fields([("a", 1), ("a", 2)])
            for token in ("NaN", "Infinity", "-Infinity"):
                with self.assertRaises(ValueError):
                    builder.reject_constant(token)


@unittest.skipUnless(shutil.which("node"), "需要 Node.js")
class LearnerRules(unittest.TestCase):
    """Only evaluate pure JS functions. Never invoke a page, renderer or drawing method."""

    def test_controlled_change_requires_the_original_reference(self):
        prefix = logic("courseware", "runtime.js").split("const spec =", 1)[0]
        node(logic("courseware", "shear.js") + "\n" + prefix + """
const initial = {base:6,height:3,shift:2};
const goal = {...initial,shift:0};
const plan = {change:"shift",to:0,reflect:"REACHED"};
const compare = (state, anchor=initial) => compareConditions(model.inputs, initial, anchor, state, plan);
assert.match(compare(goal), /REACHED/);
assert.doesNotMatch(compare(initial), /REACHED/);
assert.match(compare({...goal,height:5}), /都变了/);
assert.doesNotMatch(compare(goal, {...goal,shift:1}), /REACHED/);
assert.match(compare({...initial,height:5}), /回到对照/);
assert.equal(model.evaluate(goal).value, model.evaluate(initial).value);
assert.equal(model.evaluate({...goal,height:5}).value, 30);
""")

    def test_drag_cancellation_ignores_late_moves(self):
        source = logic("courseware", "runtime.js")
        handlers = source[source.index("stage.onpointermove ="):source.rindex("sync();")]
        reset = source[source.index('$("reset").onclick'):source.index("// Transform")]
        node("""
const events={}, edits=[], released=[], stage={
  classList:{remove(){}}, hasPointerCapture:()=>true,
  releasePointerCapture:id=>released.push(id)
};
const window={addEventListener:(name,fn)=>events[name]=fn}, document=window;
const point=event=>event, change=(key,value)=>edits.push(value);
const reset={}, $=id=>reset, rewind=()=>{}, sync=()=>{};
const initial={}, current={}, spec={};
let drag, saved;
""" + handlers + reset + """
for (const stop of [
  () => stage.onpointercancel({pointerId:1}),
  () => stage.onlostpointercapture({pointerId:1}),
  () => events.blur({}),
  () => events.keydown({key:"Escape"}),
  () => reset.onclick()
]) {
  drag = {id:1,axis:"x",start:{x:0},origin:0,step:1};
  stage.onpointercancel({pointerId:2});
  stage.onpointermove({pointerId:1,x:2});
  stop();
  stage.onpointermove({pointerId:1,x:9});
  assert.equal(drag,null);
}
assert.deepEqual(edits,[2,2,2,2,2]);
assert.deepEqual(released,[1,1,1,1,1]);
""")

    def test_replayed_order_duplicate_and_unreachable_are_different(self):
        prefix = logic("game", "runtime.js").split("const $ =", 1)[0]
        node(prefix + "const row=" + json.dumps(manuscripts("game")[0]["levels"][0]) + ";\n" + """
const found = [{key:combinationKey(row.pieces,[1,0])}];
assert.deepEqual(completions(row, [], []), {possible:2,fresh:2});
assert.deepEqual(completions(row, [1], found), {possible:1,fresh:0});
assert.deepEqual(completions(row, [2,1], found), {possible:1,fresh:0});
assert.deepEqual(completions(row, [2,3,0], found), {possible:1,fresh:1});
assert.deepEqual(completions(row, [0,1,3], found), {possible:0,fresh:0});
""")

    def test_reset_can_clear_a_discovery_without_a_piece_on_the_board(self):
        source = logic("game", "runtime.js")
        flags = source[source.index('$("undo").disabled'):source.index('$("sum").textContent')]
        node("""
const buttons = {undo:{}, reset:{}};
const $ = key => buttons[key];
function state(used, found) {
""" + flags + """
  return [buttons.undo.disabled, buttons.reset.disabled];
}
assert.deepEqual(state([], []), [true, true]);
assert.deepEqual(state([], [{key:"a"}]), [true, false]);
assert.deepEqual(state([0], []), [false, false]);
""")

    def test_one_advance_per_double_tap_with_no_global_keyboard_delay(self):
        source = logic("game", "calculation.js")
        action = source[source.index("let lastPointerAdvance"):source.index("byId('hint').onclick")]
        node("""
let n = 0;
const next = {}, byId = () => next;
const nextRound = () => n++;
const focusCard = () => {};
""" + action + """
next.onclick({detail:1, timeStamp:10});
next.onclick({detail:2, timeStamp:240});
assert.equal(n,1);
next.onclick({pointerType:"touch", detail:1, timeStamp:1000});
next.onclick({pointerType:"touch", detail:1, timeStamp:1160});
assert.equal(n,2);
next.onclick({detail:0, timeStamp:1170});
next.onclick({detail:1, timeStamp:1600});
assert.equal(n,4);
""")

    def test_four_card_solver_each_hint_can_be_played(self):
        source = logic("game", "calculation.js")
        rules = source[source.index("function evaluate("):source.index("function nextRound(")]
        authored = manuscripts("game")[1]
        node("const {levels,target,practice}=" + json.dumps(authored) + ";\n" +
             source[source.index("const signs ="):source.index("let deck,")] + rules + """
assert.equal(evaluate(1,"−",2), null);
assert.equal(evaluate(1,"÷",2), null);
assert.equal(evaluate(1,"÷",0), null);
assert.equal(evaluate(0,"÷",2), 0);
assert.equal(solve([1,1,1,1]), null);
for (const hand of levels) {
  let deck = hand.slice();
  const solution = solve(deck);
  assert.equal(solution.length, hand.length - 1);
  for (const {a,sign,b} of solution) {
    const i = deck.indexOf(a), j = deck.findIndex((n,k) => n === b && k !== i);
    assert.ok(i >= 0 && j >= 0);
    const n = evaluate(a,sign,b);
    assert.notEqual(n, null);
    deck = merge(deck,i,j,n);
  }
  assert.deepEqual(deck,[target]);
}
const used = new Set();
const round = levels.length + 1;
Math.random = () => 0;
assert.deepEqual(newNumbers(), levels[0]);
""")
        for hand in authored["levels"]:
            self.assertTrue(game.calculable(hand, authored["target"]))
        self.assertFalse(game.calculable([1, 1, 1, 1], authored["target"]))


if __name__ == "__main__":
    unittest.main()
