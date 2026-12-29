// Pure calculations. Inputs are integer multiples of the selected display precision.
const chartMath = (() => {
  function comparison(rows, preferred) {
    const measured = rows.filter(r => r.ticks !== null);
    const baseline = measured.length > 1 ? measured.find(r => r.label === preferred) : undefined;
    function extreme(largest) {
      const best = measured.length
        ? (largest ? Math.max : Math.min)(...measured.map(r => r.ticks)) : null;
      return {best, ties: measured.filter(row => row.ticks === best).length};
    }
    return {measured, baseline, extreme};
  }
  function share(rows, visible, scope) {
    const source = scope === 'all' ? rows : visible;
    const denominator = source.some(row => row.ticks === null) ? null :
      source.reduce((sum, row) => sum + row.ticks, 0);
    function label(ticks) {
      if (ticks === null) return '缺测';
      if (denominator === null) return '分母缺测';
      if (!denominator) return '无分母';
      // Integer arithmetic keeps boundary cases deterministic even for a large sum.
      const tenths = (2000n * BigInt(ticks) + BigInt(denominator)) / (2n * BigInt(denominator));
      if (ticks && !tenths) return '<0.1%';
      if (ticks < denominator && tenths === 1000n) return '>99.9%';
      return (Number(tenths) / 10).toFixed(1) + '%';
    }
    // Distinguish equal numerators from different numerators sharing a rounded label.
    const groups = new Map();
    if (denominator) {
      for (const row of visible) {
        if (row.ticks === null) continue;
        const key = label(row.ticks);
        if (!groups.has(key)) groups.set(key, new Set());
        groups.get(key).add(row.ticks);
      }
    }
    const ambiguous = ticks => groups.get(label(ticks))?.size > 1;
    const hasCollision = Array.from(groups.values()).some(group => group.size > 1);
    function read(ticks, measure) {
      if (ticks === null) return '缺测';
      if (!denominator) return '本项 ' + measure(ticks) + '，合计' +
        (denominator === null ? '缺测' : '为零') + '，无法计算占比';
      return '分子 ' + measure(ticks) + '，分母 ' + measure(denominator) + '，占比显示 ' + label(ticks);
    }
    function explain(ticks, measure) {
      if (!ambiguous(ticks)) return '';
      const others = [...groups.get(label(ticks))].filter(n => n !== ticks);
      const peer = others.reduce((a, b) => Math.abs(a - ticks) <= Math.abs(b - ticks) ? a : b);
      const precision = label(ticks).startsWith('<') ? '落在同一显示范围内' : '舍入后显示相同';
      return '另一项的分子是 ' + measure(peer) + '，两项相差 ' + measure(Math.abs(peer - ticks)) +
        '。' + precision + '，分母相同时要比分子。';
    }
    return {denominator, label, ambiguous, hasCollision, read, explain};
  }
  function series(rows) {
    const valid = rows.filter(r => r.ticks !== null);
    const low = Math.min(0, ...valid.map(r => r.ticks));
    const high = Math.max(0, ...valid.map(r => r.ticks)) || (low < 0 ? 0 : 1);
    const start = rows[0].at, span = rows[rows.length - 1].at - start;
    const y = ticks => (high - ticks) / (high - low);
    const points = rows.map((row, i) => {
      const previous = rows[i - 1];
      const linked = !!previous && previous.ticks !== null && row.ticks !== null;
      return {
        row, x: (row.at - start) / span,
        y: row.ticks === null ? null : y(row.ticks),
        delta: linked ? row.ticks - previous.ticks : null,
        elapsed: linked ? row.at - previous.at : null
      };
    });
    const changes = points.map(p => p.delta).filter(d => d !== null);
    const rise = Math.max(0, ...changes), fall = Math.min(0, ...changes);
    return {low, high, zero: y(0), points, rise, fall, count: changes.length};
  }
  return {comparison, share, series};
})();
