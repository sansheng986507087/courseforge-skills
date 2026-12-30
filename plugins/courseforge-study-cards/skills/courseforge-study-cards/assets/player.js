const studyIntervals = [1, 2, 4, 7, 15, 30];
const dayMilliseconds = 864e5;
const roundSizes = [10, 20, 30];
const normalizeAnswer = (value) => value.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
// Local files may have independent storage. Restore a book's wrong-character
// list from an explicit learner export without replacing any unrelated progress.
function LiteracyImport({ id, cards, onReview }) {
  const [msg, setMsg] = React.useState("");
  const file = React.useRef(null);
  async function read(event) {
    const input = event.currentTarget;
    const item = input.files?.[0];
    input.value = "";
    if (!item) return;
    if (item.size > 65536) return setMsg("请选绘本导出的错字 JSON，小于 64 KB。");
    try {
      const data = JSON.parse(await item.text());
      if (data?.version !== 1 || data.id !== id)
        return setMsg("这份记录与本课不匹配，请从对应的绘本导出。");
      const known = new Set(cards.map(c => c.hanzi));
      if (!Array.isArray(data.review) || data.review.length > 20 ||
          data.review.some(c => typeof c !== "string" || !known.has(c)))
        return setMsg("错字列表无效或超出本课范围。");
      const review = new Set(data.review);
      if (!review.size) return setMsg("这次没有错字，可以直接练习全部卡片。");
      onReview(cards.filter(c => review.has(c.hanzi)));
    } catch {
      setMsg("无法读取记录，请选绘本导出的错字 JSON。");
    }
  }
  return React.createElement("div", {className:"study-import"},
    React.createElement("input",{ref:file, id:"study-wrong-data", type:"file", hidden:true,
      accept:".json,application/json", onChange:read}),
    React.createElement("button",{type:"button",id:"study-import", onClick:()=>file.current.click()},
      "导入绘本错字"),
    React.createElement("p",{role:"status"},msg || "选取绘本导出的错字文件，优先复习写错的字。"));
}
function CoursePage({ content, api }) {
  const { title, cards } = content.studyDeck;
  const [progress, setProgress] = React.useState(() => {
    const saved = api.getState();
    const entries = Array.isArray(saved.studyProgress) ? saved.studyProgress : [];
    return new Map(entries.filter(
      (entry) => Array.isArray(entry) && cards.some((card) => card.id === entry[0]) && Number.isInteger(entry[1]?.level) && entry[1].level >= 0 && entry[1].level <= studyIntervals.length && Number.isFinite(entry[1]?.due)
    ));
  });
  const [roundSize, setRoundSize] = React.useState(10);
  const [round, setRound] = React.useState(null);
  const [flipped, setFlipped] = React.useState(false);
  const [answerResult, setAnswerResult] = React.useState(null);
  const [draftAnswer, setDraftAnswer] = React.useState("");
  const [dragOffset, setDragOffset] = React.useState(0);
  const gesture = React.useRef(null);
  const suppressClick = React.useRef(false);
  const flipButton = React.useRef(null);
  const active = round?.cards[round.index];
  const finished = !!round && !active;
  const now = Date.now();
  const due = cards.filter((card) => progress.get(card.id)?.due <= now).sort((a, b) => progress.get(a.id).due - progress.get(b.id).due);
  const fresh = cards.filter((card) => !progress.has(card.id));
  const next = [...due, ...fresh];
  const learned = cards.length - due.length - fresh.length;
  const nextDue = Math.min(...[...progress.values()].map((record) => record.due).filter((date) => date > now));
  React.useEffect(() => {
    if (active) flipButton.current?.focus({ preventScroll: true });
  }, [active?.id, flipped]);
  function save(nextProgress) {
    setProgress(nextProgress);
    api.saveState({ studyProgress: [...nextProgress] });
  }
  function importReview(selected) {
    const updated = new Map(progress);
    for (const card of selected) updated.set(card.id, {level:0, due:0});
    save(updated);
    showFront();
    setRound({cards:selected.slice(0,roundSize),index:0,results:new Map(),baseline:updated,practice:false});
  }
  function showFront() {
    setFlipped(false);
    setAnswerResult(null);
    setDraftAnswer("");
  }
  function checkAnswer(correct) {
    if (!correct) {
      save(new Map(progress).set(active.id, { level: 0, due: Date.now() }));
    }
    setAnswerResult(correct);
    setFlipped(true);
  }
  function checkFill() {
    const value = normalizeAnswer(draftAnswer);
    if (value) checkAnswer(value === normalizeAnswer(active.answer));
  }
  function start(queue, practice = false) {
    showFront();
    setRound({ cards: queue.slice(0, roundSize), index: 0, results: /* @__PURE__ */ new Map(), baseline: progress, practice });
  }
  function move(index) {
    showFront();
    setRound({ ...round, index });
  }
  function mark(known) {
    if (!active) return;
    const result = known && answerResult !== false;
    const results = new Map(round.results).set(active.id, result);
    const prior = round.baseline.get(active.id);
    if (!round.practice || !result) {
      const level = result ? Math.min((prior?.level ?? 0) + 1, studyIntervals.length) : 0;
      const due2 = Date.now() + (level ? studyIntervals[level - 1] * dayMilliseconds : 0);
      save(new Map(progress).set(active.id, { level, due: due2 }));
    } else if (round.results.get(active.id) === false) {
      const restored = new Map(progress);
      if (prior) restored.set(active.id, prior);
      else restored.delete(active.id);
      save(restored);
    }
    const pending = round.cards.slice(round.index + 1).concat(round.cards.slice(0, round.index));
    const nextCard = pending.find((card) => !results.has(card.id));
    const index = nextCard ? round.cards.indexOf(nextCard) : round.cards.length;
    showFront();
    setRound({ ...round, index, results });
    if (!nextCard) api.complete();
  }
  function clearGesture(event) {
    const start2 = gesture.current;
    if (!start2 || start2.id !== event.pointerId) return;
    if (event.type === "lostpointercapture" && event.target !== event.currentTarget) return;
    gesture.current = null;
    setDragOffset(0);
    if (event.type !== "pointerup") return;
    const distance = event.clientX - start2.x;
    if (!start2.dragging) {
      if (event.pointerType === "touch" && Math.hypot(distance, event.clientY - start2.y) < 12) {
        // A quick tap after a swipe may produce no compatibility click.
        suppressClick.current = true;
        setFlipped(!flipped);
      }
      return;
    }
    suppressClick.current = true;
    if (Math.abs(distance) > Math.min(110, event.currentTarget.offsetWidth / 4)) {
      mark(distance > 0);
    }
  }
  function isAnswerControl(target) {
    return target.closest("button:not(.study-hint), input, label");
  }
  function reset() {
    setRound(null);
    setRoundSize(10);
    showFront();
    save(/* @__PURE__ */ new Map());
  }
  const stats = /* @__PURE__ */ React.createElement("dl", { className: "study-stats", id: "study-progress" }, /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("dt", null, "待复习"), /* @__PURE__ */ React.createElement("dd", { id: "study-due-count" }, due.length, " 张")), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("dt", null, "新卡"), /* @__PURE__ */ React.createElement("dd", { id: "study-fresh-count" }, fresh.length, " 张")), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("dt", null, "已掌握"), /* @__PURE__ */ React.createElement("dd", null, learned, " 张")));
  if (!round || finished) {
    const reviewCards = finished ? round.cards.filter((card) => round.results.get(card.id) === false) : [];
    const remaining = finished ? next.filter((card) => !round.results.has(card.id)) : next;
    const preview = !finished && (remaining[0] ?? cards[0]);
    return /* @__PURE__ */ React.createElement("main", { className: "study-shell study-overview" }, /* @__PURE__ */ React.createElement("div", { className: "study-overview-details" }, /* @__PURE__ */ React.createElement("div", { className: "study-header" }, /* @__PURE__ */ React.createElement("p", { className: "study-tag" }, cards.length, " 张记忆卡"), /* @__PURE__ */ React.createElement("h1", { id: "study-home-title" }, finished ? "本轮结束" : title), finished && /* @__PURE__ */ React.createElement("p", { id: "study-summary" }, "标为已掌握 ", round.cards.length - reviewCards.length, " 张，需复习 ", reviewCards.length, " 张")), stats,
      !finished && content.studyDeck.literacyId && React.createElement(LiteracyImport,
        {id:content.studyDeck.literacyId, cards, onReview:importReview}),
      !finished && !next.length && Number.isFinite(nextDue) && /* @__PURE__ */ React.createElement("p", null, "下次复习：", new Date(nextDue).toLocaleDateString("zh-CN")), !finished && cards.length > 10 && /* @__PURE__ */ React.createElement("fieldset", { className: "study-size" }, /* @__PURE__ */ React.createElement("legend", null, "每轮张数"), roundSizes.filter((size) => size < cards.length || size === roundSizes.find((candidate) => candidate >= cards.length)).map((size) => /* @__PURE__ */ React.createElement("button", { key: size, type: "button", "aria-pressed": roundSize === size, onClick: () => setRoundSize(size) }, size, " 张")))), /* @__PURE__ */ React.createElement("div", { className: "study-preview-area" }, preview && /* @__PURE__ */ React.createElement("div", { className: "study-preview-stack" }, /* @__PURE__ */ React.createElement(
      "button",
      {
        id: "study-preview",
        type: "button",
        onClick: () => start(remaining.length ? remaining : cards, !remaining.length),
        "aria-label": "从第一张开始",
        "aria-describedby": "study-preview-prompt"
      },
      /* @__PURE__ */ React.createElement("span", { className: "study-label" }, preview.type === "flip" ? "翻面卡" : preview.type === "cloze" ? "填空卡" : "选择卡"),
      /* @__PURE__ */ React.createElement("strong", { id: "study-preview-prompt" }, preview.prompt),
      /* @__PURE__ */ React.createElement("span", { className: "study-hint" }, "点卡片开始 ", /* @__PURE__ */ React.createElement("span", { "aria-hidden": "true" }, "↗"))
    ))), /* @__PURE__ */ React.createElement("div", { className: "study-actions" }, reviewCards.length > 0 && /* @__PURE__ */ React.createElement("button", { id: "study-review", type: "button", className: "study-primary", onClick: () => start(reviewCards) }, "只复习本轮 · ", reviewCards.length, " 张"), remaining.length > 0 && /* @__PURE__ */ React.createElement("button", { id: "study-start", type: "button", className: reviewCards.length ? "" : "study-primary", onClick: () => start(remaining) }, finished ? "继续学习" : "开始复习", " · ", Math.min(remaining.length, roundSize), " 张"), remaining.length === 0 && !finished && /* @__PURE__ */ React.createElement("button", { type: "button", className: "study-primary", onClick: () => start(cards, true) }, "自由练习"), finished && /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => setRound(null) }, "返回卡组"), progress.size > 0 && /* @__PURE__ */ React.createElement("button", { id: "study-reset", type: "button", onClick: reset }, "清空进度并重练")));
  }
  const flipHint = (front) => /* @__PURE__ */ React.createElement(
    "button",
    {
      id: "study-flip",
      type: "button",
      className: "study-hint",
      ref: flipButton,
      "aria-pressed": flipped,
      "aria-label": front ? "翻开答案" : "翻回题面",
      "aria-describedby": `${front ? "study-prompt" : "study-answer"} study-swipe-help`
    },
    front ? "点卡片翻看答案" : "点卡片回到题面",
    " ",
    /* @__PURE__ */ React.createElement("span", { "aria-hidden": "true" }, "↻")
  );
  return /* @__PURE__ */ React.createElement("main", { className: "study-shell study-session" }, /* @__PURE__ */ React.createElement("header", { className: "study-toolbar" }, /* @__PURE__ */ React.createElement("button", { className: "study-back-button", type: "button", onClick: () => setRound(null) }, "返回卡组"), /* @__PURE__ */ React.createElement("progress", { className: "study-track", max: round.cards.length, value: round.index + 1, "aria-label": "本轮进度" }), /* @__PURE__ */ React.createElement("p", { id: "study-position" }, "第 ", round.index + 1, " / ", round.cards.length, " 张")), /* @__PURE__ */ React.createElement("div", { className: "study-stage" }, round.index + 1 < round.cards.length && /* @__PURE__ */ React.createElement("div", { className: "study-stack", "aria-hidden": "true" }), /* @__PURE__ */ React.createElement(
    "article",
    {
      className: "study-card",
      key: active.id,
      "data-dragging": dragOffset !== 0,
      style: { "--study-drag": `${dragOffset}px`, "--study-tilt": `${Math.max(-14, Math.min(14, dragOffset / 11))}deg` },
      onPointerDown: (event) => {
        if (!event.isPrimary || event.button !== 0 || isAnswerControl(event.target)) return;
        suppressClick.current = false;
        gesture.current = {
          id: event.pointerId,
          x: event.clientX,
          y: event.clientY,
          dragging: false
        };
      },
      onPointerMove: (event) => {
        const start2 = gesture.current;
        if (!start2 || start2.id !== event.pointerId) return;
        const dx = event.clientX - start2.x;
        if (!start2.dragging && Math.abs(dx) > Math.max(12, Math.abs(event.clientY - start2.y))) {
          start2.dragging = true;
          event.currentTarget.setPointerCapture(event.pointerId);
        }
        if (start2.dragging) setDragOffset(dx);
      },
      onPointerUp: clearGesture,
      onPointerCancel: clearGesture,
      onLostPointerCapture: clearGesture,
      onClick: (event) => {
        if (isAnswerControl(event.target)) return;
        if (event.detail === 0 || !suppressClick.current) setFlipped(!flipped);
        suppressClick.current = false;
      }
    },
    /* @__PURE__ */ React.createElement("div", { className: "study-turn", "data-flipped": flipped }, /* @__PURE__ */ React.createElement("div", { className: "study-face study-face-front", "aria-hidden": flipped, inert: flipped }, /* @__PURE__ */ React.createElement("span", { className: "study-label" }, active.type === "flip" ? "翻面卡" : active.type === "cloze" ? "填空卡" : "选择卡"), /* @__PURE__ */ React.createElement("div", { className: "study-content", tabIndex: 0, role: "region", "aria-label": "题面" }, /* @__PURE__ */ React.createElement("strong", { id: "study-prompt", className: "study-prompt" }, active.prompt)), !flipped && active.options?.length > 0 && /* @__PURE__ */ React.createElement("div", { className: "study-options" }, active.options.map((option, index) => /* @__PURE__ */ React.createElement("button", { id: `study-option-${index}`, key: index, type: "button", onClick: () => checkAnswer(index === active.correctOption) }, option))), !flipped && active.type === "cloze" && !active.options?.length && /* @__PURE__ */ React.createElement("div", { className: "study-fill" }, /* @__PURE__ */ React.createElement("label", { htmlFor: "study-fill" }, "填写答案"), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement(
      "input",
      {
        id: "study-fill",
        type: "text",
        value: draftAnswer,
        autoComplete: "off",
        onKeyDown: (event) => {
          if (event.key === "Enter" && !event.nativeEvent.isComposing) {
            event.preventDefault();
            checkFill();
          }
        },
        onChange: (event) => setDraftAnswer(event.currentTarget.value)
      }
    ), /* @__PURE__ */ React.createElement("button", { id: "study-submit", type: "button", disabled: !draftAnswer.trim(), onClick: checkFill }, "核对答案"))), !flipped && flipHint(true)), /* @__PURE__ */ React.createElement("div", { className: "study-face study-face-back", "aria-hidden": !flipped, inert: !flipped }, /* @__PURE__ */ React.createElement("div", { className: "study-face-heading" }, /* @__PURE__ */ React.createElement("span", { className: "study-label" }, "答案"), flipped && answerResult !== null && /* @__PURE__ */ React.createElement("span", { className: "study-feedback", role: "status", "data-correct": answerResult }, answerResult ? "答对了" : "答错了，已加入待复习")), /* @__PURE__ */ React.createElement("div", { className: "study-content", tabIndex: 0, role: "region", "aria-label": "答案和解析" }, /* @__PURE__ */ React.createElement("span", { className: "study-reveal" }, /* @__PURE__ */ React.createElement("strong", { id: flipped ? "study-answer" : void 0, className: "study-answer" }, /* @__PURE__ */ React.createElement("span", { className: "study-sr-only" }, "答案："), active.answer), active.explanation && /* @__PURE__ */ React.createElement("span", { className: "study-explanation" }, active.explanation))), /* @__PURE__ */ React.createElement("div", { className: "study-mark-space", "aria-hidden": "true" }), flipped && flipHint(false))),
    flipped && /* @__PURE__ */ React.createElement("div", { className: "study-mark" }, answerResult !== false ? /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("button", { id: "study-again", type: "button", onClick: () => mark(false) }, "需复习"), /* @__PURE__ */ React.createElement("button", { id: "study-known", type: "button", className: "study-primary", onClick: () => mark(true) }, "已掌握")) : /* @__PURE__ */ React.createElement("button", { type: "button", className: "study-primary", onClick: () => mark(false) }, "继续")),
    Math.abs(dragOffset) > 24 && /* @__PURE__ */ React.createElement("span", { className: "study-swipe-label", "aria-hidden": "true", "data-known": dragOffset > 0 && answerResult !== false }, dragOffset > 0 && answerResult !== false ? "已掌握" : "需复习")
  )), /* @__PURE__ */ React.createElement("footer", { className: "study-controls" }, /* @__PURE__ */ React.createElement("nav", { className: "study-toolbar study-navigation", "aria-label": "卡片导航" }, /* @__PURE__ */ React.createElement("button", { type: "button", disabled: round.index === 0, onClick: () => move(round.index - 1) }, "上一张"), /* @__PURE__ */ React.createElement("p", null, "待复习 ", /* @__PURE__ */ React.createElement("span", { id: "study-due-count" }, due.length, " 张")), /* @__PURE__ */ React.createElement("button", { type: "button", disabled: round.index + 1 >= round.cards.length, onClick: () => move(round.index + 1) }, "下一张")), /* @__PURE__ */ React.createElement("p", { className: "study-swipe-help", id: "study-swipe-help" }, answerResult === false ? "左右滑动继续 · 已加入待复习" : "左滑需复习 · 右滑已掌握")));
}
