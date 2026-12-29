(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const data = JSON.parse($('model').textContent);
  const scale = 10 ** data.digits;
  const format = ticks => (ticks / scale).toFixed(data.digits);
  const measure = ticks => ticks === null ? '缺测' : format(ticks) + ' ' + data.unit;
  const make = (tag, text, css) => {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (css) node.className = css;
    return node;
  };
  const valid = row => row.ticks !== null;
  const trend = data.mode === 'trend', share = data.mode === 'share';
  const series = trend ? chartMath.series(data.rows) : null;
  let comparison, baseline, shares;
  const audio = data.rows.every(r=>r.clips);
  const groups = Array.from(new Set(data.rows.map(r => r.group)));
  let visible, measured, selected, largest = true;

  const quiz = data.quiz !== false;
  const barHint = quiz ? '点选横条作答' : '点选横条读数';
  document.querySelector('.task').hidden = !quiz;
  document.querySelector('.workspace').classList.toggle('read-only', !quiz);
  $('audience').textContent = data.audience + (quiz ? '读图练习' : ' · 数据图表');
  $('hint').textContent = barHint;
  const unitName = data.itemName === '一项' ? '项' : data.itemName;
  const count = data.rows.length + ' ' + unitName;
  const cover = audio ? count + '，共 ' + data.rows.reduce((n,r)=>n+r.clips.length,0) + ' 段录音' : count;
  $('source').textContent = '数据来自' + data.source;
  $('scope').textContent = cover;
  $('period').textContent = data.period;
  $('method').textContent = data.method;
  $('note').textContent = '横轴从 0 开始，筛选时刻度保持不变。按表中显示的数值比较。缺测的项目不参与比较。';
  $('legend').textContent = $('column').textContent = data.measure + '（' + data.unit + '）';
  $('group').add(new Option('全部分组', ''));
  groups.forEach((name,i) => $('group').add(new Option(name, String(i))));
  $('group').parentElement.hidden = trend || groups.length === 1;
  $('sort').parentElement.hidden = trend;
  $('baseline').parentElement.hidden = trend || share;
  $('timeline').hidden = !trend;
  $('ticks').parentElement.hidden = trend;
  if (trend) {
    $('bars').className = 'timepoints';
    $('bars').setAttribute('aria-label', '逐时点读数');
    $('dimension').textContent = '相对时间（' + data.timeUnit + '）';
    $('hint').textContent = '在下方选时点';
    $('note').textContent = '横轴按实际间隔排布，深色横线为零。竖虚线表示缺测，前后断开。按表中精度比较相邻变化量。';
  } else if (share) {
    $('legend').textContent = data.measure + '占比（%）';
    $('note').textContent = '横轴从 0 到 100%。占比显示到一位小数，合计可能有舍入差异，按分子原值判断并列。';
  }
  if (data.precisionNote) $('note').textContent += ' ' + data.precisionNote;
  const max = Math.max(0, ...data.rows.filter(valid).map(r=>r.ticks));
  const power = 10 ** Math.floor(Math.log10(Math.max(1, max / 5)));
  const step = [1,2,2.5,5,10].map(s=>Math.ceil(s*power)).find(s=>s*5>=max);
  const upper = step * 5;
  for (let i=0; i<=5; i++) {
    const n = i * step / scale;
    const tick = make('span', share ? (20 * i) + '%' : String(n));
    tick.style.left = (i * 20) + '%';
    $('ticks').append(tick);
  }
  function sizeTicks() {
    if (trend) return;
    const ticks = Array.from($('ticks').children);
    for (const t of ticks) t.hidden = false;
    const occupied = Math.max(...ticks.map(t=>t.getBoundingClientRect().width));
    if (occupied * 5 + 16 > $('ticks').clientWidth) {
      for (const tick of ticks.slice(1,-1)) tick.hidden = true;
      ticks[0].style.transform = 'none';
      ticks[5].style.transform = 'translateX(-100%)';
    } else {
      for (const t of ticks) t.style.transform = '';
    }
  }
  function showClips(item) {
    $('clips').replaceChildren();
    if (!item?.clips) return;
    const details = make('details'), list = make('ol');
    details.append(make('summary', '逐段查看（' + item.clips.length + ' 段）'), list);
    item.clips.forEach((clip,i)=>{
      const line=make('li');
      line.append(make('span', '第 ' + (i+1) + ' 段　' + clip.frames + ' ÷ ' + clip.rate),
                  make('span', measure(clip.ticks)));
      list.append(line);
    });
    details.append(make('p', '帧数 ÷ 每秒帧数 = 秒数。先合计原始时长，再按表中精度显示。'));
    $('clips').append(details);
  }
  function drawTrend() {
    const chart = $('timeline');
    chart.replaceChildren();
    const svgNode = (tag, attributes) => {
      const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
      for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
      return node;
    };
    const plot = svgNode('svg', {viewBox: '0 0 600 240', 'aria-hidden': true});
    const px = x => 10 + x * 580, py = y => 10 + y * 220;
    for (const y of new Set([0, series.zero, 1])) {
      plot.append(svgNode('line', {x1: 10, x2: 590, y1: py(y), y2: py(y),
        stroke: y === series.zero ? '#525e84' : '#cdd6ed', 'stroke-width': 2}));
    }
    series.points.forEach((p, i) => {
      const prev = series.points[i - 1];
      if (p.delta !== null) {
        plot.append(svgNode('line', {x1: px(prev.x), x2: px(p.x), y1: py(prev.y), y2: py(p.y),
          stroke: '#5058c8', 'stroke-width': 4}));
      }
      if (p.y === null) {
        plot.append(svgNode('line', {x1: px(p.x), x2: px(p.x), y1: 10, y2: 230,
          stroke: '#825327', 'stroke-dasharray': '4 5', 'stroke-width': 2}));
      } else {
        plot.append(svgNode('circle', {cx: px(p.x), cy: py(p.y), r: 6, fill: '#2a348e', 'data-index': i}));
      }
    });
    const first = visible[0], last = visible[visible.length - 1];
    const bounds = make('div', undefined, 'bounds');
    for (const row of [first, last]) bounds.append(make('span', row.label + ' · ' + row.at + data.timeUnit));
    chart.append(make('p', '纵轴上限 ' + measure(series.high)), plot,
                 make('p', '纵轴下限 ' + measure(series.low)), bounds);
  }
  function change(p) {
    if (p.row.ticks === null) return '缺测';
    if (p.delta === null) return '没有相邻读数';
    const direction = p.delta === 0 ? '不变' :
      (p.delta > 0 ? '增加 ' : '减少 ') + measure(Math.abs(p.delta));
    return '经过 ' + p.elapsed + data.timeUnit + '，' + direction;
  }
  function readTrend(item) {
    $('readout').textContent = item ? item.label + '　' + measure(item.ticks) : '选择一个时点查看相邻变化。';
    const index = visible.indexOf(item);
    if (index >= 0 && series.points[index].delta !== null) {
      const prior = visible[index - 1];
      $('readout').textContent = prior.label + ' ' + measure(prior.ticks) + ' → ' +
        item.label + ' ' + measure(item.ticks) + '。' + change(series.points[index]) + '。';
    }
    if (item && !quiz && series.points[index].delta === null) {
      $('readout').textContent += index === 0 ? '。这是首个时点。' : '。上次缺测，不能比较相邻变化。';
    }
    for (const dot of $('timeline').querySelectorAll('circle')) {
      const active = item === visible[Number(dot.dataset.index)];
      dot.setAttribute('r', active ? 9 : 6);
      dot.setAttribute('stroke', active ? '#192657' : 'none');
      dot.setAttribute('stroke-width', '3');
      dot.setAttribute('fill', active ? '#ffde73' : '#2a348e');
    }
  }
  function checkTrend(item, message) {
    const best = largest ? series.rise : series.fall;
    const word = largest ? '增加' : '减少';
    $('switch').disabled = !(series.rise && series.fall);
    $('switch').textContent = largest ? '改找降幅' : '改找增幅';
    $('question').textContent = best ? '哪个时点比前一个时点' + word + '得最多？' : '哪些相邻时点可以比较？';
    const index = visible.indexOf(item);
    if (!series.count) {
      message.textContent = '没有连续的两次读数，缺测前后不能直接连线。';
    } else if (!best) {
      message.textContent = '每对可比较的相邻读数都相同。';
    } else if (!item) {
      message.textContent = '找变化量，选这一段的结束时点。时间间隔不同时，变化量和速度要分清。';
    } else {
      const point = series.points[index];
      const right = point.delta === best;
      const ties = series.points.filter(p => p.delta === best).length;
      message.dataset.state = right ? 'good' : 'try';
      const clue = point.delta === null ? '这里缺少连续两次的测量。' : '';
      message.textContent = clue + (right
        ? '答对了！' + (ties > 1 ? '共有 ' + ties + ' 段并列。' : '')
        : '只比较相邻且都有读数的两次测量，注意变化的方向。');
    }
  }
  function derived(row) {
    if (trend) return change(series.points[visible.indexOf(row)]);
    if (share) return shares.label(row.ticks);
    if (!baseline || !valid(row)) return '';
    const delta = row.ticks - baseline.ticks;
    return delta === 0 ? '相同' : (delta > 0 ? '多 ' : '少 ') + measure(Math.abs(delta));
  }
  function check(item) {
    selected = item;
    $('readout').textContent = item ? item.label+'　'+measure(item.ticks) :
       (measured.length ? '点一条横条，读出它的数值。' : '这个分组没有可读的数值。');
    if (item && share) {
      $('readout').textContent = item.label + '，' + shares.read(item.ticks, measure);
      if (!quiz) $('readout').textContent += '。' + shares.explain(item.ticks, measure);
    } else if (item && baseline) {
      $('readout').textContent += '，与“' + baseline.label + '”相比' + derived(item);
    }
    if (trend) readTrend(item);
    if (quiz) assess(item);
    Array.from($('bars').children).forEach((bar,i)=>{
      bar.setAttribute('aria-pressed',String(visible[i]===item));
      $('values').children[i].setAttribute('aria-current',String(visible[i]===item));
    });
    showClips(item);
  }
  function assess(item) {
    const {best, ties} = comparison.extreme(largest);
    const word = audio ? (largest ? '最长' : '最短') : (largest ? '最大' : '最小');
    const enough = measured.length > 1 && (!share || shares.denominator > 0);
    $('switch').disabled = !enough;
    $('question').textContent = enough ? '哪' + data.itemName + '的' + (audio ? '录音' : data.measure + (share ? '占比' : '')) + word + '？' : '看看这个分组的数据';
    $('switch').textContent = audio ? (largest ? '改找最短的' : '改找最长的') : (largest ? '改找最小值' : '改找最大值');
    const message = $('feedback');
    message.dataset.state = '';
    if (trend) {
      checkTrend(item, message);
    } else if (share && shares.denominator === null) {
      message.textContent = '合计中有缺测，不能计算占比。请先核对数据范围。';
    } else if (share && !shares.denominator) {
      message.textContent = '当前分组合计为零，无法计算占比。请选择其他分组或复位。';
    } else if (!enough) {
      message.textContent = measured.length ? '只有一个读数。换个分组再比较吧。' : '这个分组全部缺测。换个分组吧。';
    } else if (!item) {
      message.textContent = share
        ? (shares.hasCollision ? '有些百分比舍入后显示相同。' : '') +
          '分母都是 ' + measure(shares.denominator) + '，请选择分子' + word + '的一项。'
        : '比较横条的长短，再点选你的答案。';
    } else if (share) {
      const right = item.ticks === best;
      message.dataset.state = right ? 'good' : 'try';
      const verdict = right
        ? '答对了！' + (ties > 1 ? '有 ' + ties + ' 项分子相同，并列' + word + '。' : '它的分子' + word + '。')
        : '再找一项分子比 ' + measure(item.ticks) + ' 更' + (largest ? '大' : '小') + '的。';
      message.textContent = item.label + '，' + shares.read(item.ticks, measure) + '。' +
        shares.explain(item.ticks, measure) + verdict;
    } else {
      const right = item.ticks === best;
      message.dataset.state = right ? 'good' : 'try';
      const start = item.label + (audio ? '的录音有 ' : '是 ') + measure(item.ticks) + '。';
      message.textContent = right
        ? start + '答对了！' + (ties>1 ? '有 '+ties+' 项并列'+word+'。' : (audio ? '它的录音' : '它的数值')+word+'。')
        : start + '再找找看，还有比它更' + (largest?'长':'短') + '的横条。';
    }
  }
  function render(preferred = $('baseline').value) {
    const group = $('group').value;
    visible = data.rows.filter(row=>group==='' || row.group===groups[Number(group)]);
    const sort = $('sort').value;
    if (sort !== 'source') visible.sort((a,b)=> {
      if (!valid(a) || !valid(b)) return Number(valid(b))-Number(valid(a));
      return (a.ticks-b.ticks) * (sort==='asc'?1:-1);
    });
    comparison = chartMath.comparison(visible, preferred);
    measured = comparison.measured;
    if (share) shares = chartMath.share(data.rows, visible, data.denominator);
    if (quiz && trend && !(largest ? series.rise : series.fall)) largest = !!series.rise;
    if (!share && !trend) {
      baseline = comparison.baseline;
      $('baseline').replaceChildren(new Option('不指定', ''));
      measured.forEach(row => $('baseline').add(new Option(row.label, row.label)));
      $('baseline').value = baseline?.label || '';
      $('baseline').disabled = measured.length < 2;
    }
    $('derived').hidden = !trend && !share && !baseline;
    $('derived').textContent = trend ? '与上次之差' : share ? '占比' : baseline ? '比“' + baseline.label + '”' : '';
    const missing = visible.length - measured.length;
    const scope = group === '' ? '全部分组' : groups[Number(group)];
    $('caption').textContent = scope + '，' + $('sort').selectedOptions[0].textContent;
    $('table-count').textContent = visible.length + ' ' + unitName;
    const total = audio ? '共 ' + visible.reduce((n, r)=>n+r.clips.length,0) + ' 段录音，合计 ' +
      measure(visible.reduce((n,r)=>n+r.ticks,0)) + '。' :
      '当前共 ' + visible.length + ' 项，' + measured.length + ' 项有读数。' +
      (missing ? '缺测 '+missing+' 项。' : '');
    $('overview').textContent = total +
      (measured.length>1 ? (audio?'最长和最短的录音相差 ':'最大值与最小值相差 ') + measure(
        Math.max(...measured.map(r=>r.ticks))-Math.min(...measured.map(r=>r.ticks))) + '。' : '');
    if (trend) {
      $('overview').textContent = total + '可比较的相邻时段有 ' + series.count + ' 个。';
      $('caption').textContent = '按时间顺序，缺测处不计算变化量';
      drawTrend();
    } else if (share) {
      const label = data.denominator === 'all' ? '全部项目' : '当前筛选范围';
      const info = label + '合计 ' + measure(shares.denominator);
      $('overview').textContent = total + '分母取' + info + '。';
      $('caption').textContent += '，分母取' + info;
      $('hint').textContent = shares.hasCollision ? '百分比显示相同时看分子' : barHint;
      if (shares.hasCollision) {
        $('overview').textContent += '有些分子不同，百分比舍入后却显示相同。横条下方列出分子和分母。';
      }
    }
    if (preferred && !baseline && !share && !trend) {
      $('overview').textContent += measured.length < 2 ? '读数不足两项，已取消基准比较。' :
        '原有基准不在筛选范围内，请重新选择。';
    }
    $('bars').replaceChildren();
    $('values').replaceChildren();
    for (const row of visible) {
      const button=make('button',undefined,'bar');
      const track=make('span',undefined,'track');
      const length=make('span',undefined,'fill');
      button.disabled=!valid(row);
      const extra = derived(row);
      const hint = trend ? '' : extra;
      const reading = share ? shares.read(row.ticks, measure) :
        measure(row.ticks) + (hint ? '，' + (baseline ? '相比' + baseline.label : '') + hint : '');
      button.setAttribute('aria-label', row.label + '，' + reading);
      if (trend) {
        button.append(make('span', row.label + ' · ' + row.at + data.timeUnit),
                      make('span', measure(row.ticks)));
      } else {
        if (valid(row) && (!share || shares.denominator)) {
          length.style.width=(100 * row.ticks / (share ? shares.denominator : upper))+'%';
          track.append(length);
        }
        button.append(make('span',row.label,'name'), track,
                      make('span',share ? extra : valid(row)?format(row.ticks):'缺测','number'));
        if (share && shares.ambiguous(row.ticks)) {
          button.classList.add('show-fraction');
          button.append(make('span', measure(row.ticks) + ' ÷ ' + measure(shares.denominator), 'fraction'));
        }
      }
      button.addEventListener('click',()=>check(row));
      $('bars').append(button);
      const tr = make('tr'), head=make('th',row.label);
      head.scope = 'row';
      tr.append(head, make('td',trend ? row.at : row.group), make('td',valid(row)?format(row.ticks):'缺测'));
      if (!$('derived').hidden) tr.append(make('td', extra || '缺测'));
      $('values').append(tr);
    }
    check(visible.includes(selected)?selected:null);
    sizeTicks();
  }
  $('group').addEventListener('change',()=>{selected = null; render()});
  $('sort').addEventListener('change',()=>render());
  $('baseline').addEventListener('change',()=>render());
  if (quiz) $('switch').addEventListener('click',()=>{largest=!largest;check(null)});
  $('reset').addEventListener('click',()=>{
    $('group').value = '';
    $('sort').value = 'source';
    $('details').open = false;
    largest = true;
    selected = null;
    render(data.baseline || '');
  });
  window.addEventListener('resize',sizeTicks);
  render(data.baseline || '');
})();
