const spec = JSON.parse(document.getElementById("work").textContent);
const $ = id => document.getElementById(id);
const stage = $("diagram");
const reduce = matchMedia("(prefers-reduced-motion: reduce)");
const entries = Object.entries(model.inputs);
const initial = Object.fromEntries(entries.map(([key]) => [key, spec.ranges[key][1]]));
const current = { ...initial };
let saved = null;
let progress = 0;
let target = 0;
let frame = 0;
let drag = null;
const controls = {};
$("grade").textContent = spec.grade;
$("lead").textContent = spec.lead;
stage.setAttribute("viewBox", model.viewBox);
$("resultLabel").textContent = model.label;
$("units").textContent = model.unit;

for (const [key, input] of entries) {
  const control = document.createElement("div");
  control.className = "control";
  if (input.warm) control.style.setProperty("--accent", "var(--clay)");
  control.innerHTML = '<div class="setting"><label></label><output></output></div>' +
    '<div class="range-row"><button>−</button><input type="range" step="1"><button>+</button></div>';
  const slider = control.querySelector("input");
  const label = control.querySelector("label");
  const reading = control.querySelector("output");
  const [minus, plus] = control.querySelectorAll("button");
  slider.id = label.htmlFor = key;
  label.textContent = input.label;
  reading.setAttribute("for", key);
  const [lo, , hi] = spec.ranges[key];
  slider.min = lo;
  slider.max = hi;
  minus.setAttribute("aria-label", "减小" + input.label);
  plus.setAttribute("aria-label", "增大" + input.label);
  minus.onclick = () => change(key, current[key] - 1);
  plus.onclick = () => change(key, current[key] + 1);
  slider.oninput = () => change(key, Number(slider.value));
  $("controls").append(control);
  controls[key] = { slider, minus, plus, reading };
}

function draw(announce = false) {
  // Every number, including the saved comparison, uses the same model.
  const result = model.evaluate(current);
  const scene = model.draw(current, progress, saved, spec.ranges);
  stage.innerHTML = scene;
  stage.setAttribute("aria-label", result.description);
  $("value").textContent = result.value;
  $("formula").textContent = result.formula;
  $("explanation").textContent = model.explain(current, progress, saved);
  $("run").querySelector("span").textContent = result.fixed ? result.fixed : model.actions[target];
  $("run").disabled = Boolean(result.fixed);
  $("run").setAttribute("aria-pressed", target ? "true" : "false");
  $("save").querySelector("span").textContent = saved ? "更新对照" : "保存对照";
  document.querySelector(".compare").hidden = !saved;
  if (saved) {
    const previous = model.evaluate(saved);
    const delta = result.value - previous.value;
    $("previous").textContent = previous.summary;
    $("diff").textContent = model.label + (delta === 0 ? "不变" :
      (delta > 0 ? "增加 " : "减少 ") + Math.abs(delta) + " " + model.unit);
  }
  if (announce) {
    $("spoken").textContent = [result.description, saved && $("diff").textContent,
      $("explanation").textContent].filter(Boolean).join("。");
  }
}

function sync() {
  for (const [key, input] of entries) {
    const { slider, minus, plus, reading } = controls[key];
    const n = current[key];
    slider.value = n;
    reading.textContent = n + " " + input.unit;
    slider.setAttribute("aria-valuetext", reading.textContent);
    minus.disabled = n <= Number(slider.min);
    plus.disabled = n >= Number(slider.max);
  }
  draw(true);
}

function rewind() {
  cancelAnimationFrame(frame);
  progress = target = 0;
}

function change(key, value) {
  const [lo, , hi] = spec.ranges[key];
  const next = Math.min(hi, Math.max(lo, Math.round(value)));
  if (next === current[key]) return;
  rewind();
  current[key] = next;
  sync();
}

$("run").onclick = () => {
  cancelAnimationFrame(frame);
  target = 1 - target;
  const from = progress;
  const start = performance.now();
  const duration = reduce.matches ? 0 : Math.abs(target - from) * model.duration;
  function animate(time) {
    const t = duration ? Math.min(1, Math.max(0, (time - start) / duration)) : 1;
    progress = t === 1 ? target : from + (target - from) * t * t * (3 - 2 * t);
    draw(t === 1);
    if (t < 1) frame = requestAnimationFrame(animate);
  }
  animate(start);
};
$("save").onclick = () => {
  saved = { ...current };
  draw(true);
};
$("clear").onclick = () => {
  saved = null;
  draw(true);
  $("save").focus();
};
$("reset").onclick = () => {
  rewind();
  saved = null;
  Object.assign(current, initial);
  sync();
};

// Transform screen movement into viewBox coordinates even in a letterboxed SVG.
function point(event) {
  const pt = stage.createSVGPoint();
  pt.x = event.clientX;
  pt.y = event.clientY;
  return pt.matrixTransform(stage.getScreenCTM().inverse());
}
stage.onpointerdown = event => {
  const handle = event.target.closest("[data-handle]");
  if (!handle || drag || event.button !== 0 || !event.isPrimary) return;
  const key = handle.dataset.handle;
  drag = { key, start: point(event), origin: current[key], id: event.pointerId,
           step: Number(handle.dataset.step), axis: handle.dataset.axis };
  stage.setPointerCapture(event.pointerId);
  stage.classList.add("dragging");
};
stage.onpointermove = event => {
  if (!drag || event.pointerId !== drag.id) return;
  const movement = point(event)[drag.axis] - drag.start[drag.axis];
  change(drag.key, drag.origin + movement / drag.step);
};
stage.onlostpointercapture = () => {
  drag = null;
  stage.classList.remove("dragging");
};
sync();
