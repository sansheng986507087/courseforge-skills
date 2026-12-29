"use strict";
// Track physical pieces by index during play, but record each combination by its
// lengths. At most six pieces means every reachable choice can be checked here.
function combinationKey(pieces, indices) {
  return indices.map(i => pieces[i]).sort((a,b) => a - b).join("+");
}

function completions({pieces, target}, taken, found) {
  const selected = taken.reduce((bits, i) => bits | (1 << i), 0);
  const seen = new Set(found.map(item => item.key));
  const choices = new Set();
  for (let bits = 1; bits < (1 << pieces.length); bits++) {
    if ((bits & selected) !== selected) continue;
    const indices = pieces.map((_, i) => i).filter(i => bits & (1 << i));
    if (indices.reduce((sum, i) => sum + pieces[i], 0) === target) {
      choices.add(combinationKey(pieces, indices));
    }
  }
  return {possible: choices.size, fresh: Array.from(choices).filter(key => !seen.has(key)).length};
}

const $ = id => document.getElementById(id);
const spec = JSON.parse($("work").textContent);
const river = spec.theme === "river";
const noun = river ? "木板" : "花砖";
const goal = $("goal");
const rack = $("rack");
const answers = [];
let level = 0;
let used = [];
let found = [];
let drag = null;
let ignorePointerClick = false;
// A completed touch can relayout the controls before WebKit emits its
// compatibility click. Consume it even if it lands on a newly exposed action.
document.addEventListener("pointerdown", () => { ignorePointerClick = false; }, true);
document.addEventListener("click", event => {
  if (ignorePointerClick && event.detail) {
    event.preventDefault();
    event.stopImmediatePropagation();
    ignorePointerClick = false;
  }
}, true);
const round = () => spec.levels[level];
const total = () => used.reduce((sum, i) => sum + round().pieces[i], 0);
const remaining = () => round().target - total();
const required = () => round().solutions || 1;
const won = () => remaining() === 0 && canFinish();
const last = () => level === spec.levels.length - 1;
const available = i => !used.includes(i);
document.body.dataset.theme = spec.theme;
$("objective").textContent = river ? "搭一座桥，长" : "拼一条花边，长";

function message(text, error = false) {
  $("feedback").textContent = text;
  $("feedback").classList.toggle("error", error);
}

function equation() {
  if (!used.length) return "已放 0 格";
  const parts = used.map(i => round().pieces[i]);
  return parts.length === 1 ? "已放 " + parts[0] + " 格" : parts.join(" + ") + " = " + total();
}

function canFinish() {
  return completions(round(), used, found).fresh > 0;
}

function tile(n) {
  const piece = document.createElement("div");
  piece.className = "tile";
  piece.dataset.length = n;
  piece.setAttribute("aria-hidden", "true");
  for (let j = 1; j < n; j++) {
    const line = document.createElement("i");
    line.style.left = j / n * 100 + "%";
    piece.append(line);
  }
  const number = document.createElement("span");
  number.textContent = n;
  piece.append(number);
  return piece;
}

function resize() {
  cancelDrag();
  const cell = goal.getBoundingClientRect().width / round().target;
  const height = Math.max(39, goal.getBoundingClientRect().height);
  // Increase hit area for short pieces without changing their displayed length.
  for (const button of rack.children) {
    const bar = button.firstElementChild;
    button.style.width = bar.style.width = Number(bar.dataset.length) * cell + "px";
    bar.style.height = height + "px";
  }
}

function paint() {
  const success = won();
  const complete = success && found.length + 1 >= required();
  const finished = complete && last();
  const {pieces, target} = round();
  document.body.classList.toggle("won", success);
  goal.classList.toggle("win", success);
  $("progress").replaceChildren(...spec.levels.map((_, i) => {
    const dot = document.createElement("i");
    if (i < level || (i === level && complete)) dot.className = "done";
    else if (i === level) dot.className = "active";
    return dot;
  }));
  $("joined").replaceChildren(...used.map(i => {
    const bar = tile(pieces[i]);
    bar.style.width = pieces[i] / target * 100 + "%";
    return bar;
  }));
  for (const [i, button] of Array.from(rack.children).entries()) {
    button.disabled = remaining() === 0 || !available(i);
    button.classList.toggle("used", !available(i));
  }
  $("undo").disabled = used.length === 0;
  $("reset").disabled = used.length === 0 && found.length === 0;
  $("sum").textContent = equation();
  $("remaining").textContent = remaining() === 0 ? "正好 " + target + " 格！" : "还差 " + remaining() + " 格";
  $("next").hidden = !success;
  $("next").textContent = !complete ? "再拼一种" : last() ? "再玩一次" : "下一关";
  $("record").hidden = !finished && !found.length;
  $("record").replaceChildren();
  if (!finished) found.forEach(({text}) => {
    const entry = document.createElement("span");
    entry.textContent = "已找到 · " + text;
    $("record").append(entry);
  });
  if (complete) {
    answers[level] = [...found.map(item => item.text), equation()].join("，");
    if (finished) answers.forEach((answer, i) => {
      const entry = document.createElement("span");
      entry.textContent = "第 " + (i + 1) + " 关 · " + answer;
      $("record").append(entry);
    });
    message(finished ? spec.win : river ? "桥面刚刚好，小水獭可以过河啦！" : "每一格都填满啦！");
  } else if (success) {
    message("已经找到 " + (found.length + 1) + " 种。再换一组长度，换顺序算同一种哦。");
  } else if (!used.length) {
    const invite = found.length ? "保留刚才的拼法，再试一组不同的长度。" : spec.lead;
    message(invite + (required() > 1 ? " 本关要找 " + required() + " 种拼法。" : ""));
  } else if (remaining() === 0) {
    message("长度正好！这组长度已经拼过，调换顺序也一样。撤回再换一组吧。");
  } else if (!canFinish() && completions(round(), used, found).possible) {
    message("从这里能拼满，但只能拼出找过的组合。撤回换块试试。");
  } else if (!canFinish()) {
    message("还差 " + remaining() + " 格，余下的" + noun + "凑不齐。撤回再试试。", true);
  } else {
    message("还差 " + remaining() + " 格，接下来选哪一块？");
  }
}

function focusAvailable() {
  const button = rack.querySelector("button:enabled");
  if (button) button.focus({preventScroll: true});
}

function place(i, keyboard = false) {
  if (remaining() === 0 || !available(i)) return;
  const excess = round().pieces[i] - remaining();
  if (excess > 0) {
    message("这块长了 " + excess + " 格，空位只有 " + remaining() + " 格。换一块或撤回。", true);
    return;
  }
  used.push(i);
  paint();
  if (keyboard) {
    if (won()) $("next").focus();
    else if (!canFinish()) $("undo").focus();
    else focusAvailable();
  }
}

function inside(x, y) {
  const r = goal.getBoundingClientRect();
  const pad = Math.max(6, (44 - r.height) / 2);
  return x >= r.left - 6 && x <= r.right + 6 && y >= r.top - pad && y <= r.bottom + pad;
}

function cancelDrag() {
  if (!drag) return;
  const previous = drag;
  drag = null;
  previous.floating?.remove();
  previous.button.classList.remove("held");
  goal.classList.remove("over", "invalid");
  if (previous.button.hasPointerCapture(previous.id)) previous.button.releasePointerCapture(previous.id);
}

function startDrag(event, button, i) {
  if (drag || event.button !== 0 || !event.isPrimary || won() || !available(i)) return;
  ignorePointerClick = true;
  drag = { id: event.pointerId, button, i, x: event.clientX, y: event.clientY,
           rect: button.firstElementChild.getBoundingClientRect(), floating: null };
  button.setPointerCapture(event.pointerId);
}

function moveDrag(event) {
  if (!drag || event.pointerId !== drag.id) return;
  const {button, i, x, y, rect} = drag;
  const dx = event.clientX - x, dy = event.clientY - y;
  if (!drag.floating) {
    if (Math.hypot(dx, dy) < 6) return;
    drag.floating = button.firstElementChild.cloneNode(true);
    drag.floating.classList.add("float");
    button.classList.add("held");
    document.body.append(drag.floating);
  }
  drag.floating.style.left = rect.left + dx + "px";
  drag.floating.style.top = rect.top + dy + "px";
  goal.classList.toggle("over", inside(event.clientX, event.clientY));
  goal.classList.toggle("invalid", round().pieces[i] > remaining());
}

function endDrag(event) {
  if (!drag || event.pointerId !== drag.id) return;
  const {i, x, y, floating} = drag;
  const tap = !floating && Math.hypot(event.clientX - x, event.clientY - y) < 6;
  const drop = inside(event.clientX, event.clientY);
  cancelDrag();
  if (tap || drop) place(i);
  else message("松手时要对准虚线框。也可以直接点" + noun + "。");
}

function openLevel(focus = false) {
  cancelDrag();
  used = [];
  const {target, pieces} = round();
  $("number").textContent = "第 " + (level + 1) + " / " + spec.levels.length + " 关";
  $("target").textContent = target;
  $("slots").replaceChildren(...Array.from({length: target}, (_, i) => {
    const segment = document.createElement("i");
    segment.textContent = i + 1;
    return segment;
  }));
  rack.replaceChildren(...pieces.map((length, i) => {
    const button = document.createElement("button");
    button.className = "piece";
    button.setAttribute("aria-label", "放入 " + length + " 格" + noun + "，第 " + (i + 1) + " 块");
    button.append(tile(length));
    button.onpointerdown = event => startDrag(event, button, i);
    button.onpointermove = moveDrag;
    button.onpointerup = endDrag;
    button.onlostpointercapture = button.onpointercancel = event => {
      if (drag && drag.id === event.pointerId) cancelDrag();
    };
    // Pointer taps already went through endDrag. Keep semantic click for AT and keys.
    button.onclick = () => place(i, true);
    return button;
  }));
  document.body.classList.add("instant");
  paint();
  resize();
  document.body.classList.remove("instant");
  if (focus) focusAvailable();
}

$("undo").onclick = () => {
  if (!used.length) return;
  cancelDrag();
  const i = used.pop();
  answers.length = level;
  paint();
  rack.children[i].focus({preventScroll: true});
};
$("reset").onclick = () => {
  answers.length = level;
  found = [];
  openLevel(true);
};
$("next").onclick = () => {
  if (!won()) return;
  if (found.length + 1 < required()) {
    found.push({key: combinationKey(round().pieces, used), text: equation()});
    openLevel(true);
    return;
  }
  found = [];
  if (last()) {
    answers.length = 0;
    level = 0;
  } else level++;
  openLevel(true);
};
document.addEventListener("keydown", event => {
  if (event.key === "Escape") cancelDrag();
  if (event.repeat && (event.key === "Enter" || event.key === " ")) event.preventDefault();
});
window.addEventListener("blur", cancelDrag);
openLevel();
new ResizeObserver(resize).observe(goal);
