(() => {
  const deck = JSON.parse(document.getElementById('deck-data').textContent);
  const storageKey = 'courseforge-study-cards:v1:' + deck.id;
  const signatures = new Map(deck.cards.map(card => [
    card.id, JSON.stringify([card.type, card.prompt, card.answer, card.options, card.correctOption])
  ]));
  function warn() {
    document.getElementById('storage-status').textContent = '此浏览器无法保存进度，本次仍可练习。';
  }
  function getState() {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || '[]');
      if (!Array.isArray(saved)) return {};
      const studyProgress = saved.filter(entry =>
        Array.isArray(entry) && signatures.has(entry[0]) && signatures.get(entry[0]) === entry[2]
      ).map(([id, record]) => [id, record]);
      return {studyProgress};
    } catch { warn(); return {}; }
  }
  function saveState({studyProgress}) {
    try {
      const records = studyProgress.map(([id, record]) => [id, record, signatures.get(id)]);
      localStorage.setItem(storageKey, JSON.stringify(records));
    } catch { warn(); }
  }
  CourseForgeReact.createRoot(document.getElementById('root')).render(
    React.createElement(CoursePage, {content: {studyDeck: deck}, api: {getState, saveState, complete() {}}})
  );
})();
